<template>
  <p v-if="error && !dialogOpen && !conflict" class="requirement-edit-error" role="alert">{{ error }} <button type="button" :disabled="busy" @click="open(lastField)">重试</button></p>
  <HallMaterialPicker ref="picker" dialog-only :model-value="materials" :enabled="enabled" :disabled="blocked"
    :identity-scope="identityScope" :identity-epoch="identityEpoch" @update:model-value="saveMaterials" />
  <Teleport to="body">
    <dialog v-if="dialogOpen" ref="dialog" class="requirement-edit-dialog" :aria-label="dialogTitle" @cancel.prevent="close">
      <header><h3>{{ dialogTitle }}</h3><button type="button" class="requirement-edit-close" aria-label="关闭编辑" title="关闭编辑" :disabled="busy" @click="close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button></header>
      <p v-if="newerVersion && !conflict" class="requirement-edit-hint" role="status">需求已更新，请核对最新内容。</p>
      <label v-if="lastField === 'title' || lastField === 'description'">{{ lastField === 'title' ? '事项标题' : '需求描述' }}
        <input v-if="lastField === 'title'" ref="field" v-model="title" maxlength="200" :readonly="conflict" :disabled="blocked" />
        <textarea v-else ref="field" v-model="description" rows="4" maxlength="20000" :readonly="conflict" :disabled="blocked" />
      </label>
      <p v-else-if="lastField === 'files' && !conflict">所选资料修改尚待保存，请核对原保存结果。</p>
      <component :is="direct ? 'section' : 'details'" v-if="direct || lastField === 'description'" :class="{ 'requirement-scope-details': !direct }">
        <summary v-if="!direct">交付范围（选填）</summary>
        <HallRequirementScopeFields
          v-model="scopeModel"
          :issue="scopeIssue"
          :options="snapshot?.scopeOptions"
          :attachments="scopeMaterials"
          :read-only="conflict"
          :disabled="blocked"
        />
      </component>
      <template v-if="!conflict">
        <p v-if="direct && snapshot?.scopeOptions?.length" class="requirement-edit-hint">交付范围变化后重新报价，不会开始办理。</p>
        <p v-else-if="!direct && snapshot?.confirmedScope" class="requirement-edit-hint">此事项已有确认范围。正文或资料变化时，未重新确认的范围将失效。</p>
        <p v-else-if="!direct" class="requirement-edit-hint">内容变化后重新推荐承办，不会自动开始办理。</p>
      </template>
      <p v-if="error" class="requirement-edit-error" role="alert" tabindex="-1">{{ error }}</p>
      <footer v-if="conflict"><button type="button" @click="close">返回事项</button></footer>
      <footer v-else>
        <button type="button" :disabled="busy" @click="close">{{ pending ? '关闭' : '取消' }}</button>
        <button v-if="pending" type="button" :disabled="busy" @click="checkSave">查询保存结果</button>
        <button type="button" class="requirement-edit-save" :disabled="busy || (direct && !pending && !scopeModel.confirmed)" @click="saveText">{{ busy ? '正在保存…' : pending ? '继续原保存' : direct ? '确认并保存' : '保存' }}</button>
      </footer>
    </dialog>
  </Teleport>
</template>
<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { agentApi } from '@/composables/useHttp'
import { requirementPickerMaterials, useHallRequirementEdit } from '@/composables/juyiting/useHallRequirementEdit.js'
import HallMaterialPicker from './HallMaterialPicker.vue'
import HallRequirementScopeFields from './HallRequirementScopeFields.vue'
import { scopeDraft, buildScopeConfirmation } from '@/composables/juyiting/requirementScope.js'
const props = defineProps({ task: { type: Object, required: true }, resourceNames: { type: Array, default: () => [] }, enabled: Boolean, identityScope: { type: String, default: '' }, identityEpoch: { type: [Number, String], default: 0 } })
const emit = defineEmits(['saved', 'busy', 'scope-notice', 'newer-version', 'conflict'])
const newerVersion = ref(false), conflict = ref(false)
const picker = ref(null), dialog = ref(null), field = ref(null), dialogOpen = ref(false), lastField = ref('title')
const title = ref(''), description = ref(''), materials = ref([])
const scopeModel = ref(scopeDraft()), scopeIssue = ref(null)
watch(scopeModel, () => { scopeIssue.value = null })
const direct = computed(() => lastField.value === 'scope')
// Names are presentation only. The edit snapshot controls which file versions may be selected.
const scopeMaterials = computed(() => {
  const names = new Map(props.resourceNames.map(file => [`${file.fileId}@${file.version}`, file.displayName]))
  return materials.value.map(file => ({ ...file, displayName: names.get(`${file.fileId}@${file.version}`) || file.displayName }))
})
watch([title, description, materials], () => { scopeModel.value.confirmed = false }, { flush: 'sync' })
let returnFocus = () => null
const { snapshot, busy, error, pending, blocked, load, save, check } = useHallRequirementEdit({
  agentApi, task: () => props.task, identity: () => `${props.identityScope}\u0000${props.identityEpoch}`,
  enabled: () => props.enabled, onSaved: value => emit('saved', value),
  onConflict: version => {
    conflict.value = true
    emit('conflict', version)
  },
  onNewerVersion: version => {
    newerVersion.value = true
    emit('newer-version', version)
  }
})
watch(blocked, value => emit('busy', value), { flush: 'sync' })
watch([() => props.identityScope, () => props.identityEpoch, () => props.task.id, () => props.enabled], () => {
  dialog.value?.close(); dialogOpen.value = false; returnFocus = () => null
})
const dialogTitle = computed(() => direct.value ? '确认交付范围' : lastField.value === 'files' ? '保存资料' : `修改${lastField.value === 'title' ? '事项标题' : '需求描述'}`)
const focusFeedback = () => {
  const target = dialog.value?.querySelector('[aria-invalid="true"], .requirement-edit-error')
  if (!target) return
  target.focus({ preventScroll: true })
  target.scrollIntoView?.({ block: 'center' })
}
watch([scopeIssue, error], focusFeedback, { flush: 'post' })
const showDialog = async () => {
  dialogOpen.value = true
  await nextTick()
  dialog.value?.showModal()
  if (error.value) focusFeedback()
  else if (direct.value) dialog.value?.querySelector('.scope-only button, .requirement-scope select, .requirement-scope [role="status"]')?.focus()
  else field.value?.focus()
}
const open = async (name, resolveTrigger) => {
  if (!props.enabled || busy.value) return
  const trigger = document.activeElement
  returnFocus = typeof resolveTrigger === 'function' ? resolveTrigger : () => trigger
  if (pending.value) { await showDialog(); return }
  emit('scope-notice', '')
  conflict.value = false
  newerVersion.value = false
  lastField.value = name
  if (!await load(direct.value || name === 'description')) return
  if (direct.value) {
    const options = snapshot.value.scopeOptions
    if (!Array.isArray(options) || !options.length) {
      emit('scope-notice', Array.isArray(options) ? '暂无可选的交付内容。' : '交付内容暂时无法读取，请重试。')
      await nextTick()
      if (document.activeElement === document.body) returnFocus()?.focus()
      return
    }
  }
  title.value = snapshot.value.title; description.value = snapshot.value.description || ''
  materials.value = requirementPickerMaterials(snapshot.value.attachments)
  scopeModel.value = scopeDraft(snapshot.value.confirmedScope)
  // Seed once on open. Editing or clearing the draft must never restore it or imply consent.
  if (direct.value && !snapshot.value.confirmedScope) {
    const text = description.value.trim()
    if (text.length <= 20000) scopeModel.value.acceptanceText = text
  }
  if (name === 'files') { await nextTick(); picker.value?.open(returnFocus()) } else await showDialog()
}
const close = () => { if (busy.value) return; dialog.value?.close(); dialogOpen.value = false; const target = returnFocus(); if (target?.isConnected) target.focus() }
const saveText = async () => {
  if (direct.value && !pending.value && !scopeModel.value.confirmed) return
  try {
    const scopeConfirmation = pending.value ? undefined : buildScopeConfirmation(scopeModel.value, snapshot.value?.scopeOptions, materials.value)
    if (await save({ title: title.value, description: description.value, attachments: materials.value, scopeConfirmation })) close()
  } catch (cause) {
    if (cause.path) scopeIssue.value = cause
    else error.value = cause.message || '请核对交付范围。'
  }
}
const checkSave = async () => { if (await check()) close() }
const saveMaterials = async selected => {
  materials.value = selected
  if (await save({ title: title.value, description: description.value, attachments: selected })) {
    await nextTick()
    close()
  } else await showDialog()
}
defineExpose({ open })
</script>
<style scoped>
/* Teleport renders outside the hall: keep the prototype's theme at this boundary. */
.requirement-edit-dialog {
  box-sizing: border-box;
  width: min(680px, calc(100vw - 48px));
  max-height: calc(100dvh - 48px);
  overflow: auto;
  scroll-padding-block: 76px;
  padding: 20px;
  border: 1px solid var(--hall-border, #e3e5dc);
  border-radius: 12px;
  background: var(--hall-surface, #fffefa);
  color: var(--hall-text, #242e2b);
  font: 14px/1.65 -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
}
.requirement-edit-dialog::backdrop { background: rgba(29, 28, 24, .45); }
.requirement-edit-dialog header {
  position: sticky;
  top: -20px;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: -8px 0 12px;
  padding: 12px 0;
  background: var(--hall-surface, #fffefa);
  border-bottom: 1px solid var(--hall-border, #e3e5dc);
}
.requirement-edit-dialog h3 { margin: 0; font-size: 1.17em; overflow-wrap: anywhere; }
.requirement-edit-dialog label { display: grid; gap: 8px; min-width: 0; margin: 16px 0; }
.requirement-edit-dialog input, .requirement-edit-dialog textarea {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  padding: 10px;
  border: 1px solid var(--hall-border, #e3e5dc);
  border-radius: 8px;
  background: #fff;
  color: var(--hall-text, #242e2b);
  font: inherit;
}
.requirement-edit-dialog textarea { resize: vertical; }
.requirement-scope-details { margin-top: 16px; border-top: 1px solid var(--hall-border, #e3e5dc); padding-top: 12px; }
.requirement-scope-details summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; color: var(--hall-brand, #923f30); }
.requirement-edit-dialog .requirement-edit-hint { margin: 8px 0; color: var(--hall-text-muted, #68716b); font-size: 12px; line-height: 1.7; }
.requirement-edit-dialog footer { position: sticky; bottom: -20px; z-index: 1; background: var(--hall-surface, #fffefa); padding-bottom: 12px; margin-bottom: -10px; display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--hall-border, #e3e5dc); }
.requirement-edit-dialog button { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-height: 44px; padding: 6px 8px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--hall-text-muted, #68716b); box-shadow: none; font: inherit; font-size: 13px; line-height: 1.5; cursor: pointer; }
.requirement-edit-dialog button:hover:not(:disabled) { background: var(--hall-surface-brand, #f6eee8); }
.requirement-edit-dialog .requirement-edit-close { flex: none; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 8px; }
.requirement-edit-dialog .requirement-edit-save { padding: 7px 11px; border-color: var(--hall-brand, #923f30); border-radius: 8px; background: var(--hall-brand, #923f30); color: var(--hall-surface, #fffefa); font-size: 14px; line-height: 1.65; }
.requirement-edit-dialog .requirement-edit-save:hover:not(:disabled) { background: var(--hall-brand-hover, #793326); border-color: var(--hall-brand-hover, #793326); }
.requirement-edit-dialog :is(button, input, textarea):focus-visible { outline: 2px solid var(--hall-brand, #923f30); outline-offset: 2px; }
.requirement-edit-dialog button:disabled { opacity: .55; cursor: default; }
.requirement-edit-error { color: var(--hall-danger, #a3342b); overflow-wrap: anywhere; }
@media (max-height: 420px) {
  .requirement-edit-dialog header, .requirement-edit-dialog footer { position: static; }
  .requirement-edit-dialog { scroll-padding-block: 8px; }
}
</style>
