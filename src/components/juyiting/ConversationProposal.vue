<template>
  <aside class="private-proposal" aria-label="仅自己可见的定时委托">
    <template v-if="!active">
      <button v-if="available.length" type="button" class="proposal-trigger" :disabled="busy"
        :title="triggerLabel" :aria-label="triggerLabel" :aria-expanded="kinds.length > 1 ? choosing : undefined"
        @click="kinds.length > 1 ? choosing = !choosing : open(kinds[0])">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>
      </button>
      <template v-for="kind in kinds" :key="kind">
        <small v-if="labels[cards[kind]?.state]">{{ names[kind] }} · {{ labels[cards[kind].state] }}</small>
        <button v-else-if="choosing" type="button" :disabled="busy" @click="open(kind)">{{ names[kind] }}</button>
      </template>
    </template>
    <div v-else class="proposal-body">
      <small>仅自己可见 · 只使用文字，不携带附件或本次执行权限。{{ active.detail ? '' : context.reschedule ? '另建不会停止原计划。' : '不改变本次对话或事项。' }}</small>
      <CommissionEditor :agents="agents" :detail="active.detail" :seed="active.seed" :proposal="submit" @saved="finish" @close="cancel" />
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
  </aside>
</template>
<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import CommissionEditor from './CommissionEditor.vue'
import { agentApi } from '../../composables/useHttp.js'
const props = defineProps({ context: Object, messageId: String, agents: Array, path: String })
const kinds = props.context.reschedule ? ['COMMISSION_RESCHEDULE', 'COMMISSION_CREATE'] : ['COMMISSION_CREATE']
const names = { COMMISSION_CREATE: props.context.reschedule ? '另建计划' : '设为定时', COMMISSION_RESCHEDULE: '修改以后' }
const labels = { CONFIRMED: '已确认，可在定时任务查看', CANCELLED: '已取消', EXPIRED: '已过期' }
const cards = ref(Object.fromEntries(props.context.items.filter(c => c.messageId === props.messageId).map(c => [c.kind, c])))
const choosing = ref(false)
const available = computed(() => kinds.filter(kind => !labels[cards.value[kind]?.state]))
const triggerLabel = computed(() => kinds.length > 1 ? '定时安排' : cards.value[kinds[0]] ? '重新核对定时安排' : '设为定时')
const active = ref(null), busy = ref(false), error = ref('')
const ctrl = new AbortController()
onBeforeUnmount(() => ctrl.abort())
function send (action, kind, draft, key) {
  const card = cards.value[kind]
  const data = { generation: props.context.generation, messageId: props.messageId, kind,
    ...(card && action !== 'open' ? { id: card.id, version: card.version } : {}), ...(draft ? { draft } : {}) }
  return agentApi.post(`${props.path}/${action}?features=spend.v1`, data, { headers: { 'Idempotency-Key': key || crypto.randomUUID() }, autoLoading: false, needAuth: true, signal: ctrl.signal })
}
async function open (kind) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try {
    const value = await send('open', kind)
    if (ctrl.signal.aborted) return
    choosing.value = false
    cards.value[kind] = value.card
    if (labels[value.card.state]) return
    if (kind === 'COMMISSION_RESCHEDULE' && !value.detail) throw Error()
    const text = value.instruction || ''
    active.value = { kind, detail: value.detail, seed: { title: Array.from(text.trim().split('\n')[0]).slice(0, 40).join(''), instruction: text, agentId: props.agents.length === 1 ? props.agents[0].agentId : '' } }
  } catch { error.value = '无法核对消息或计划，请刷新议事记录后重试。' }
  finally { busy.value = false }
}
async function submit (action, draft, key) {
  const kind = active.value.kind
  const value = await send(action, kind, draft, key)
  if (action === 'revise') { cards.value[kind] = value.card; return value.preview }
  return value
}
function finish (ack) {
  const kind = active.value.kind
  cards.value[kind] = { ...cards.value[kind], result: ack.planId, state: 'CONFIRMED' }
  active.value = null; error.value = ''
}
async function cancel () {
  if (busy.value) return
  busy.value = true
  const kind = active.value.kind
  try {
    cards.value[kind] = await send('cancel', kind)
    error.value = ''; active.value = null
  } catch { error.value = '取消结果待核对，请刷新议事记录。' }
  finally { busy.value = false }
}
</script>
<style scoped>
.private-proposal{text-align:left;white-space:normal;max-width:100%;margin:0;line-height:1.55}.private-proposal button{display:inline-flex;align-items:center;gap:5px;color:inherit;font:inherit;font-size:13px;background:transparent;border:1px solid currentColor;border-radius:16px;margin-right:6px;padding:5px 10px;cursor:pointer}.proposal-body{background:#fffefa;border:1px solid #d9dbd2;border-radius:14px;padding:12px;color:#526358;width:420px;max-width:100%;box-sizing:border-box}.private-proposal small{display:block}
.private-proposal .proposal-trigger{position:absolute;top:3px;right:5px;display:grid;place-items:center;width:32px;height:32px;padding:0;margin:0;border:0;color:#47675d}
.private-proposal .proposal-trigger:is(:hover,:focus-visible,[aria-expanded=true]){background:#d2e4db;color:#234b3d}
.proposal-body{margin-top:6px}
</style>
