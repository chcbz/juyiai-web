<template>
  <section v-if="visible" class="team" aria-label="分工办理">
    <button
      ref="trigger"
      type="button"
      :disabled="disabled"
      @click="open"
    >
      <span v-if="needsTeamAnswer(team)">待答复 · </span>
      {{ snapshot ? `分工进展 · ${label(snapshot.status)} · ${snapshot.totalWen} 文` : team.pending ? '核对原操作' : waiting || expired ? '查看招募授权' : '比较分工办理' }}
    </button>
    <small v-if="!snapshot && !waiting && !expired && !team.pending"> 可继续单人办理，预览不收费</small>
    <p v-if="team.pending || team.stale || team.versionLag || team.disconnected || expired" role="status">{{ feedback }}</p>
    <dialog
      ref="dialog"
      aria-label="分工与交付"
      @keydown.stop
      @close="close"
    >
      <header>
        <button type="button" @click="dialog.close()">{{ choosing ? '返回事项' : '返回' }}</button>
        <b>分工与交付</b>
        <button type="button" :disabled="team.busy || team.reading" @click="check">
          {{ team.pending ? '查询原操作' : waiting ? '刷新招募进展' : choosing ? '刷新人选' : '刷新' }}
        </button>
      </header>
      <div v-if="opened" class="body">
        <p v-if="feedback" role="status">{{ feedback }}</p>
        <button
          v-if="team.pendingPreview"
          type="button"
          :disabled="disabled || team.busy || team.reading || team.stale"
          @click="team.discardPreview"
        >放弃本次预览</button>
        <fieldset :disabled="team.locked || disabled" class="content">
          <HallTeamProgress
            v-if="snapshot"
            :key="JSON.stringify([snapshot.planId,snapshot.generation,snapshot.controlVersion,snapshot.question?.basisDigest])"
            :team="team"
            :thread="thread"
            :discussion="discussion"
            @review="forward('review', $event)"
            @discuss="forward('discuss', task)"
          />
          <template v-else-if="waiting">
            <h3>招募授权</h3>
            <p v-if="deadlineReached">已到授权截止时间，请刷新核对签约和资金状态。</p>
            <template v-else-if="team.mandate && !team.pending && !team.stale">
              <p>截至上次查询，招募已授权，尚未签约，尚未预占。签约后按实际名单预占。请刷新核对最新进展。</p>
              <p v-if="team.mandate.expiresAtMs">授权至 {{ timeText(team.mandate.expiresAtMs) }}</p>
              <button type="button" @click="team.submit('REVOKE', { mandateVersion: team.mandate.mandateVersion })">撤回未使用授权</button>
            </template>
          </template>
          <HallTeamOrder
            v-else-if="assignable && team.options && !team.options.activePlan"
            :key="JSON.stringify([task.taskVersion, team.options.taskVersion, team.options.requirementRevision])"
            :team="team"
          >
            <template #materials>
              <button v-if="canEditMaterials" type="button" class="primary" @click="dialog.close('materials')">选择资料</button>
            </template>
            <template #single>
              <button v-if="singleQuoteAvailable" type="button" class="single-quote" @click="dialog.close('single')">查看单人报价</button>
            </template>
          </HallTeamOrder>
        </fieldset>
      </div>
    </dialog>
  </section>
</template>
<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useHallTeamDelivery } from '../../composables/juyiting/useHallTeamDelivery.js'
import { label, needsTeamAnswer, timeText } from '../../composables/juyiting/hallTeamDelivery.js'
import { reviewVersion } from '../../composables/juyiting/hallDeliveryReviewIntent.js'
import HallTeamOrder from './HallTeamOrder.vue'
import HallTeamProgress from './HallTeamProgress.vue'
const props = defineProps({ task: { type: Object, required: true }, active: Boolean, identityScope: String, epoch: Number,
  discussion: Boolean, thread: String, disabled: Boolean, assignable: Boolean, canEditMaterials: Boolean, singleQuoteAvailable: Boolean })
const emit = defineEmits(['changed', 'review', 'discuss', 'exclusive', 'choose-materials', 'view-single-quote', 'candidates-read', 'newer-version'])
const team = reactive(useHallTeamDelivery(props, {
  changed: s => emit('changed', s),
  candidatesRead: page => emit('candidates-read', page)
}))
const snapshot = computed(() => team.snapshot)
const waiting = computed(() => !snapshot.value && (team.mandate?.status === 'ACTIVE' ||
  (!team.mandate && (team.options?.activeMandateId || team.knownMandateId))))
const expired = computed(() => team.mandate?.status === 'EXPIRED')
const deadlineReached = ref(false)
// Only retire the last unsigned display at the server deadline. A new read must confirm the outcome.
watch(() => team.mandate, (auth, _, onCleanup) => {
  deadlineReached.value = false
  if (auth?.status !== 'ACTIVE' || !auth.expiresAtMs) return
  const deadline = Date.now() + (Number(auth.expiresAtMs) - Number(auth.serverTimeMs))
  let timer
  const checkDeadline = () => {
    const remaining = deadline - Date.now()
    deadlineReached.value = remaining <= 0
    // A timeout accepts at most a signed 32-bit delay. Recheck elapsed time after each slice.
    if (remaining > 0) timer = setTimeout(checkDeadline, Math.min(remaining, 2147483647))
  }
  checkDeadline()
  onCleanup(() => clearTimeout(timer))
}, { immediate: true, flush: 'sync' })
const visible = computed(() => props.active && (team.pending || snapshot.value || waiting.value || expired.value || team.options?.activePlan ||
  (props.assignable && (team.versionLag || team.options?.templates.length))))
const feedback = computed(() => {
  if (team.busy || team.reading) return '正在核对分工…'
  if (team.pending && team.stale && (team.pendingPreview || !team.notice)) return '暂时无法核对当前分工，请稍后查询原操作。'
  if (team.pending) return team.notice || '结果待核对，请查询原操作。'
  if (team.versionLag) return '需求已更新，请刷新分工。'
  if (team.stale) return '进展暂时无法核对，请刷新。'
  if (expired.value) return `招募授权已过期。${team.notice || ''}`
  if (team.notice) return team.notice
  return team.disconnected ? '实时更新已中断，请刷新核对。' : ''
})
const dialog = ref(null), trigger = ref(null), opened = ref(false)
const exclusive = computed(() => Boolean(team.pending || waiting.value || snapshot.value || team.options?.activePlan))
watch(exclusive, value => emit('exclusive', value), { immediate: true, flush: 'sync' })
// Reconnection can advance unsigned options before the detail and its single quote.
watch(() => props.assignable && !props.disabled && !exclusive.value && team.options?.taskVersion, version => {
  if (version && reviewVersion(props.task.taskVersion) && BigInt(version) > BigInt(props.task.taskVersion)) {
    emit('newer-version', { id: props.task.id, taskVersion: version })
  }
})
// A signed action may be submitted far below the status line. Passive reads must not move the view.
watch(() => team.busy, busy => {
  if (!busy && dialog.value?.open && snapshot.value && team.notice) dialog.value.scrollTop = 0
}, { flush: 'post' })
// Keep the dialog available for refresh when a version change retires the order.
watch([() => props.identityScope, () => props.epoch, () => props.active, () => props.task.id, () => props.thread], () => {
  opened.value = false
  if (dialog.value?.open) dialog.value.close()
}, { flush: 'sync' })
async function open () {
  opened.value = true
  await nextTick()
  if (opened.value && dialog.value) {
    dialog.value.returnValue = ''
    dialog.value.showModal()
  }
}
const choosing = computed(() => opened.value && props.assignable && team.options && !team.options.activePlan &&
  !snapshot.value && !waiting.value && !team.pending)
// Only a fresh order or an explicit reset needs page one. Ordinary progress reads keep the cursor.
watch(() => choosing.value && !team.busy && !team.reading && !team.stale && !team.loadingPeople &&
  !team.candidates.length && team.more && !team.peopleError, ready => {
  if (ready) void team.loadCandidates()
})
function check () {
  if (choosing.value) team.resetCandidates()
  void team.check()
}
function close () {
  const action = choosing.value && !team.locked && !props.disabled ? dialog.value?.returnValue : ''
  opened.value = false
  team.resetCandidates()
  if (action === 'materials' && props.canEditMaterials) emit('choose-materials', trigger.value)
  else if (action === 'single' && props.singleQuoteAvailable) emit('view-single-quote')
  else trigger.value?.focus()
}
function forward (event, payload) { dialog.value.close(); emit(event, payload) }
</script>
<style scoped>
.team { min-width: 0; max-width: 100%; overflow-wrap: anywhere; font-size: 15px; line-height: 1.6; color: var(--hall-text,#242e2b); }
dialog { position: fixed; inset: 0; margin: auto; box-sizing: border-box; width: min(640px,96vw); max-height: 92dvh; padding: 0; border: 1px solid var(--hall-border,#e3e5dc); border-radius: 12px; background: var(--hall-surface,#fffefa); color: inherit; overscroll-behavior: contain; }
dialog::backdrop { background: #17262266; }
header { display: flex; position: sticky; top: 0; background: inherit; align-items: center; justify-content: space-between; gap: 4px; padding: 8px; border-bottom: 1px solid var(--hall-border,#e3e5dc); z-index: 1; }
.body { padding: 0 16px max(16px,env(safe-area-inset-bottom)); }
.team :deep(fieldset) { min-width: 0; padding: 8px; margin: 8px 0; border: 1px solid var(--hall-border,#e3e5dc); border-radius: 8px; }
.team .content { border: 0; padding: 0; }
.team :deep(.row) { display: flex; flex-wrap: wrap; gap: 4px; margin: 12px 0; }
.team :deep(label),.team :deep(summary) { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; min-height: 44px; cursor: pointer; }
.team :deep(summary) { display: list-item; color: var(--hall-brand,#923f30); padding: 10px 0; box-sizing: border-box; }
.team :deep(:is(button,select,input:not([type=checkbox],[type=radio]),textarea)) { min-width: 0; min-height: 44px; font: inherit; font-size: 14px; color: inherit; background: var(--hall-surface,#fffefa); max-width: 100%; box-sizing: border-box; padding: 8px; border: 1px solid var(--hall-border-strong,#ccd2c5); border-radius: 8px; margin: 4px 2px; white-space: normal; }
.team :deep(:is(select,textarea,input:not([type=checkbox],[type=radio]))) { width: 100%; }
.team :deep(button) { cursor: pointer; }
.team :deep(button:hover),.team :deep(button[aria-pressed=true]) { background: var(--hall-surface-brand,#f6eee8); color: var(--hall-brand,#923f30); border-color: currentColor; }
.team :deep(form .row button) { flex: 1 0 auto; margin: 0; padding-inline: 4px; }
.team :deep(button.preference-toggle) { display: block; width: 100%; margin: 0 0 12px; padding-inline: 0; border: 0; border-block: 1px solid var(--hall-border,#e3e5dc); border-radius: 0; text-align: left; color: var(--hall-brand,#923f30); }
.team :deep(.preference-toggle)::before { content: ''; display: inline-block; border: 5px solid transparent; border-left-color: currentColor; margin-inline-end: 4px; }
.team :deep(.preference-toggle[aria-expanded=true])::before { transform: rotate(90deg); transform-origin: 25% center; }
.team .single-quote, .team :deep(form .primary) { width: 100%; margin-inline: 0; }
.team :deep(button.primary) { background: var(--hall-brand,#923f30); color: white; }
.team :deep(button.danger),.team :deep([role=alert]) { color: var(--hall-danger,#a13f35); }
.team :deep(button:disabled) { opacity: .55; cursor: not-allowed; }
.team :deep(:focus-visible) { outline: 3px solid var(--hall-brand,#923f30); outline-offset: 1px; }
</style>
