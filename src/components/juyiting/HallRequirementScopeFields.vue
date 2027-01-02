<template>
  <section class="requirement-scope" aria-label="交付范围">
    <p v-if="!Array.isArray(options)" role="status" tabindex="-1">交付内容暂时无法读取，请稍后重试。仍可修改需求描述。</p>
    <p v-else-if="!options.length" role="status" tabindex="-1">暂无可选的交付内容。仍可修改需求描述。</p>
    <template v-else>
      <fieldset v-for="(item, index) in items" :key="item.itemId" :disabled="disabled">
        <legend v-if="items.length > 1">交付项 {{ index + 1 }}</legend>
        <div v-if="options.length === 1 && (!item.optionKey || selected(item))" class="scope-only">
          要交付什么？
          <button
            type="button"
            :aria-pressed="!!item.optionKey"
            :disabled="disabled || readOnly"
            @click="choose(index, item.optionKey ? '' : scopeOptionKey(options[0]))"
          >{{ options[0].capabilityId }} · 版本 {{ options[0].capabilityVersion }}</button>
        </div>
        <label v-else>要交付什么？
          <select :disabled="readOnly" :value="item.optionKey" @change="choose(index, $event.target.value)">
            <option value="">请选择交付内容</option>
            <option v-if="item.optionKey && !selected(item)" :value="item.optionKey" disabled>原内容已不可用，请重新选择</option>
            <option v-for="option in options" :key="scopeOptionKey(option)" :value="scopeOptionKey(option)">{{ option.capabilityId }} · 版本 {{ option.capabilityVersion }}</option>
          </select>
        </label>
        <template v-if="selected(item)">
          <template v-for="group in fieldGroups(item)" :key="group.kind">
            <button v-if="group.more" type="button" class="scope-more" :aria-expanded="expanded.has(item.itemId)"
              @click="toggleOptional(item.itemId)">{{ expanded.has(item.itemId) ? '收起未填项' : '更多要求（选填）' }}</button>
            <label v-for="[path, definition] in group.fields" :key="path">
              {{ path.startsWith('deliverables.') ? '交付' : '要求' }} · {{ path.slice(path.indexOf('.') + 1) }}{{ definition.required ? '（必填）' : '（可选）' }} · {{ definition.unit }}
              <select v-if="definition.type === 'ENUM' || definition.type === 'BOOLEAN'" :disabled="readOnly" :aria-invalid="fieldError(item, path) ? true : undefined" :value="item.values[path] || ''" @change="changeValue(index, path, $event.target.value)">
                <option value="">请选择</option>
                <template v-if="definition.type === 'BOOLEAN'"><option value="true">是</option><option value="false">否</option></template>
                <template v-else><option v-for="value in definition.values" :key="value" :value="value">{{ value }}</option></template>
              </select>
              <textarea
                v-else-if="definition.type === 'TEXT'"
                :value="item.values[path] || ''"
                :aria-invalid="fieldError(item, path) ? true : undefined"
                :readonly="readOnly"
                rows="2"
                @input="changeValue(index, path, $event.target.value)"
              ></textarea>
              <input
                v-else
                :value="item.values[path] || ''"
                :aria-invalid="fieldError(item, path) ? true : undefined"
                :readonly="readOnly"
                :inputmode="definition.type === 'INTEGER' ? 'numeric' : 'decimal'"
                @input="changeValue(index, path, $event.target.value)"
              />
              <span v-if="fieldError(item, path)" role="alert">{{ issue.message }}</span>
              <small v-else-if="definition.min != null">允许范围：{{ definition.min }} — {{ definition.max }}</small>
              <small v-if="definition.maxLength != null">最多 {{ definition.maxLength }} 字符</small>
            </label>
          </template>
          <div v-if="attachments.length" class="scope-choices"><span>使用哪些资料？</span>
            <label v-for="file in attachments" :key="`${file.fileId}@${file.version}`" class="scope-check">
              <input type="checkbox" :disabled="readOnly" :checked="item.inputRefs.includes(`${file.fileId}@${file.version}`)" @change="toggle(index, 'inputRefs', `${file.fileId}@${file.version}`, $event.target.checked)" />
              {{ file.displayName || file.fileId }} · 版本 {{ file.version }}
            </label>
          </div>
          <div v-if="index" class="scope-choices"><span>依赖先前交付项（按需选择）</span>
            <label v-for="(prior, before) in modelValue.items.slice(0, index)" :key="prior.itemId" class="scope-check">
              <input type="checkbox" :disabled="readOnly" :checked="item.dependsOn.includes(prior.itemId)" @change="toggle(index, 'dependsOn', prior.itemId, $event.target.checked)" />交付项 {{ before + 1 }}
            </label>
          </div>
        </template>
        <button v-if="!readOnly && items.length > 1" type="button" @click="remove(index)">移除此项</button>
      </fieldset>
      <template v-if="items.every(selected)">
        <button v-if="!readOnly" type="button" :disabled="disabled" @click="add">添加交付项</button>
        <label>验收要求<textarea
          :aria-invalid="issue?.path === 'acceptanceText' ? true : undefined"
          :value="modelValue.acceptanceText"
          :disabled="disabled"
          :readonly="readOnly"
          maxlength="20000"
          rows="2" placeholder="怎样算完成？"
          @input="patch({ acceptanceText: $event.target.value })"
        ></textarea><span v-if="issue?.path === 'acceptanceText'" role="alert">{{ issue.message }}</span></label>
        <label class="scope-check"><input
          type="checkbox"
          :checked="modelValue.confirmed"
          :disabled="disabled || readOnly"
          @change="emit('update:modelValue', { ...modelValue, confirmed: $event.target.checked })"
        /><span>我已核对，按此范围估价</span></label>
      </template>
    </template>
  </section>
</template>
<script setup>
import { computed, reactive } from 'vue'
import { scopeOptionKey } from '@/composables/juyiting/requirementScope.js'
const props = defineProps({ issue: { type: Object, default: null }, modelValue: { type: Object, required: true }, options: { type: Array, default: null }, attachments: { type: Array, default: () => [] }, disabled: Boolean, readOnly: Boolean })
const emit = defineEmits(['update:modelValue'])
const blank = () => ({ itemId: crypto.randomUUID(), optionKey: '', values: {}, inputRefs: [], dependsOn: [] })
// The empty first row is local UI, never a default capability or a submitted work item.
const items = computed(() => props.modelValue.items.length ? props.modelValue.items : [blank()])
const selected = item => props.options?.find(option => scopeOptionKey(option) === item.optionKey)
const fieldError = (item, path) => props.issue?.itemId === item.itemId && props.issue?.path === path
// Disclosure is local to one work item, not part of the confirmed scope or its identity.
const expanded = reactive(new Set())
const toggleOptional = id => expanded.has(id) ? expanded.delete(id) : expanded.add(id)
const fieldGroups = item => {
  const required = [], optional = []
  let more = false
  for (const entry of Object.entries(selected(item).fields || {}).sort(([a], [b]) => a.localeCompare(b))) {
    const [path, field] = entry
    if (field.required !== false) required.push(entry)
    else {
      // An explicit empty TEXT value is distinct from an omitted field. Never hide either an edit or its error.
      const present = Object.hasOwn(item.values, path) || fieldError(item, path)
      if (!present) more = true
      if (present || expanded.has(item.itemId)) optional.push(entry)
    }
  }
  return [{ kind: 'required', fields: required }, { kind: 'optional', fields: optional, more }]
}
const patch = value => emit('update:modelValue', { ...props.modelValue, ...value, confirmed: false })
const changeItem = (index, value) => patch({ items: items.value.map((item, i) => i === index ? { ...item, ...value } : item) })
const choose = (index, optionKey) => {
  expanded.delete(items.value[index].itemId)
  changeItem(index, { optionKey, values: {} })
}
const changeValue = (index, path, value) => changeItem(index, { values: { ...props.modelValue.items[index].values, [path]: value } })
const toggle = (index, field, value, checked) => changeItem(index, { [field]: checked ? [...props.modelValue.items[index][field], value] : props.modelValue.items[index][field].filter(v => v !== value) })
const add = () => patch({ items: [...props.modelValue.items, blank()] })
const remove = index => {
  const id = props.modelValue.items[index].itemId
  expanded.delete(id)
  patch({ items: props.modelValue.items.filter((_, i) => i !== index).map(item => ({ ...item, dependsOn: item.dependsOn.filter(ref => ref !== id) })) })
}
</script>
<style scoped>
.requirement-scope { min-width: 0; overflow-wrap: anywhere; }
fieldset { min-inline-size: 0; min-width: 0; margin: 12px 0; border: 1px solid var(--hall-border, #e3e5dc); border-radius: 8px; padding: 12px; }
fieldset:only-of-type { padding: 0; border: none; }
label, .scope-only { min-width: 0; display: grid; gap: 6px; margin: 12px 0; }
input, select, textarea { box-sizing: border-box; width: 100%; min-height: 44px; min-width: 0; max-width: 100%; font: inherit; color: inherit; padding: 9px; border: 1px solid var(--hall-border, #e3e5dc); border-radius: 7px; background: #fff; }
textarea { resize: vertical; }
.scope-check { display: flex; align-items: center; gap: 10px; min-height: 44px; margin: 0; cursor: pointer; }
.scope-check input { width: 18px; height: 18px; min-height: 0; flex: none; margin: 0; accent-color: var(--hall-brand, #923f30); }
.requirement-scope > .scope-check { padding: 4px 10px; background: #f6f4ee; border-radius: 8px; }
[role=alert] { color: var(--hall-danger, #a3342b); }
[aria-invalid=true] { border-color: var(--hall-danger, #a3342b); }
small { color: var(--hall-text-muted, #68716b); font-size: 12px; }
button { min-height: 44px; padding: 7px 10px; font: inherit; color: var(--hall-brand, #923f30); background: transparent; border: 1px solid var(--hall-border, #e3e5dc); border-radius: 7px; cursor: pointer; }
.scope-only button { display: flex; align-items: center; gap: 10px; width: 100%; min-width: 0; padding: 9px 12px; text-align: left; white-space: normal; overflow-wrap: anywhere; background: #fff; color: inherit; border-radius: 8px; }
.scope-only button::before { content: ''; display: grid; place-items: center; flex: none; width: 18px; height: 18px; border-radius: 5px; border: 1px solid #9fa99e; box-sizing: border-box; }
.scope-only button[aria-pressed=true] { background: #fcf4ef; border-color: var(--hall-brand, #923f30); }
.scope-only button[aria-pressed=true]::before { content: '✓'; font: 600 14px/1 sans-serif; background: var(--hall-brand, #923f30); color: white; border-color: transparent; }
button:disabled { opacity: .55; cursor: default; }
:is(button, input, textarea, select):focus-visible { outline: 2px solid var(--hall-brand, #923f30); outline-offset: 2px; }
</style>
