<template>
  <section class="schedules" aria-label="定时任务">
    <header><h2>定时任务</h2><div><button :disabled="busy" @click="load">刷新</button>
      <button v-if="enabled" type="button" aria-label="新建定时任务" title="新建定时任务" :disabled="busy" @click="editPlan(null)">＋</button></div></header>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="busy" role="status">正在处理…</p>
    <p v-else-if="notice" role="status">{{ notice }}</p>
    <template v-if="schedules">
      <p v-if="enabled && !plans.length && !schedules.length">还没有定时任务。点右上角「＋」，让好汉按时为你办事。</p>
      <p v-if="!enabled && !schedules.length">还没有定时任务。请在支持定时执行的工具页面创建。</p>
      <article v-for="p in plans" :key="p.planId">
        <header><small>{{ agentName(p) }} · 人工验收</small><strong>{{ states[p.state] }}</strong></header>
        <h3>{{ p.template.title }}</h3>
        <p>{{ describeSchedule({ ruleJson: JSON.stringify(p.rule), completed: p.completed }) }}</p>
        <p v-if="p.nextAt">下次执行：{{ time(p.nextAt) }}（北京时间）</p>
        <p v-if="p.pauseReason">{{ outcomes[p.pauseReason] || '请核对授权与执行条件' }}</p>
        <footer>
          <button :disabled="busy" @click="showHistory({ planId: p.planId, title: p.template.title })">执行记录</button>
          <button :disabled="busy" @click="inspect(p)">费用授权</button>
          <button v-if="p.state !== 'ENDED'" :disabled="busy" @click="editPlan(p)">修改以后</button>
          <button v-if="p.state !== 'ENDED' && p.pauseReason !== 'SPEND_REVOKED'" :disabled="busy" @click="inspect(p, p.state === 'ACTIVE' ? 'pause' : 'resume')">{{ p.state === 'ACTIVE' ? '暂停' : '恢复' }}</button>
          <button :disabled="busy" @click="inspect(p, 'delete')">删除</button>
        </footer>
      </article>
      <article v-for="item in schedules" :key="item.id">
        <header><small>{{ item.title }}</small><strong>{{ states[item.state] }}</strong></header>
        <h3>{{ item.input }}</h3>
        <p>{{ describeSchedule(item) }}</p>
        <p v-if="item.nextAt">下次执行：{{ time(item.nextAt) }}（北京时间）</p>
        <p v-if="item.lastAt">最近执行：{{ time(item.lastAt) }} · {{ outcomes[item.outcome] || '结果待确认' }}</p>
        <button v-if="item.taskId" :disabled="busy" @click="$emit('open-task', { id: item.taskId })">查看本期事项</button>
        <button class="history-link" type="button" :disabled="busy" @click="showHistory({ planId: 't_' + item.id, title: item.title })">执行记录</button>
        <footer>
          <button :disabled="busy" @click="launch(item)">编辑</button>
          <button v-if="item.state !== 'ENDED'" :disabled="busy" @click="change(item, item.state === 'ACTIVE' ? 'pause' : 'resume')">{{ item.state === 'ACTIVE' ? '暂停' : '恢复' }}</button>
          <button :disabled="busy" @click="askDelete(item)">删除</button>
        </footer>
      </article>
    </template>
  </section>
  <dialog ref="launcher" class="schedule-editor" :aria-label="published?.title" @close="published=null; selected=null">
    <template v-if="published">
      <header><h2>编辑定时任务</h2><button type="button" @click="launcher.close()">关闭</button></header>
      <ScheduleTool :key="selected.id || published.publicationSha" :code="selected.code" :page="published" :editing="selected" @saved="saved" />
    </template>
  </dialog>
  <dialog ref="removal" @keydown.stop class="schedule-editor removal" aria-labelledby="schedule-delete-title" aria-describedby="schedule-delete-detail" @cancel="pendingDelete=null">
    <h2 id="schedule-delete-title">删除定时任务？</h2>
    <div id="schedule-delete-detail"><h3>{{ pendingDelete?.input }}</h3><p>已创建的事项不受影响。</p></div>
    <footer>
      <button type="button" autofocus @click="finishDelete(false)">取消</button>
      <button type="button" class="danger" @click="finishDelete(true)">删除</button>
    </footer>
  </dialog>
  <dialog ref="historyDialog" class="schedule-editor run-history" aria-labelledby="history-title" @keydown.stop @close="clearHistory">
    <header><h2 id="history-title">执行记录</h2><button type="button" autofocus @click="historyDialog.close()">关闭</button></header>
    <p>{{ origin?.title }}{{ origin?.deleted ? ' · 已删除' : '' }}</p>
    <label>筛选记录 <select v-model="runFilter" @change="filterRuns">
      <option value="">全部</option><option value="DONE">已完成</option><option value="TODO">待处理</option>
      <option value="FAILED">未办成</option><option value="SKIPPED">已跳过</option>
    </select></label>
    <ol v-if="runs.length">
      <li v-for="run in runs" :key="run.id" :aria-current="origin?.runId === run.id ? 'true' : undefined">
        <small>{{ run.triggerKind === 'MANUAL' ? '手动加跑 · ' : run.triggerKind === 'REDO' ? '重新办理 · ' : '' }}{{ time(run.scheduledAt || run.decidedAt) }} · {{ origin?.runId === run.id ? '当前事项' : '北京时间' }}</small>
        <h3>{{ run.input }}</h3>
        <p>{{ outcomes[run.acceptanceStatus] || outcomes[run.reason] || outcomes[run.decision] || '结果待核对' }}</p>
        <button v-if="run.canRedo && enabled" type="button" :disabled="busy" @click="redo(run)">重新办理</button>
        <button v-if="run.taskId && origin?.runId !== run.id" type="button" @click="openRun(run)">查看事项</button>
      </li>
    </ol>
    <p v-if="historyBusy" role="status">正在读取执行记录…</p>
    <div v-else-if="historyError" role="alert">暂时无法读取执行记录。<button @click="readRuns">重试</button></div>
    <button v-else-if="cursor" @click="readRuns">查看更早记录</button>
    <p v-else-if="!runs.length">{{ runFilter ? '暂无符合条件的记录。' : '暂无逐次记录。' }}<template v-if="origin?.planId?.startsWith('t_')">启用记录前的执行情况只保留最近一次摘要。</template></p>
  </dialog>
  <dialog ref="editor" class="schedule-editor" aria-label="定时委托" @keydown.stop @cancel="cancelEditor" @close="editing=false; detail=null">
    <CommissionEditor v-if="editing" ref="form" :agents="agents" :detail="detail" @close="editor.close()" @saved="commissionSaved" />
    <template v-else-if="detail">
      <h2>{{ actions[operation] || '费用授权' }}</h2><h3>{{ detail.plan.template.title }}</h3>
      <p>{{ agentName(detail.plan) }} · {{ describeSchedule({ruleJson: JSON.stringify(detail.plan.rule)}) }}</p>
      <p>{{ detail.plan.template.instruction }}</p>
      <p v-if="detail.plan.template.capability?.fileId">资料：{{ fileLabel || '不可用，请修改计划' }} · 每次读取最新版本</p>
      <p>{{ bounded ? '限额内按派单时实际报价预留' : '仅接受 1 文固定报价' }}</p>
      <p>授权{{ {ACTIVE: '有效', EXPIRED:'已过期', REVOKED:'已撤销'}[detail.status] }} · 至 {{ detail.spendingAuthorization.throughDate }}（含）</p>
      <p>每次最多 {{ detail.spendingAuthorization.perRunWen }} 文，每月最多 {{ detail.spendingAuthorization.monthlyWen }} 文。</p>
      <p>本月已用（含预留）{{ detail.usedWen }} 文，额度剩余 {{ detail.remainingWen }} 文。</p>
      <template v-if="operation === 'run-now'">
        <p>{{ parentRunId ? '按当前要求另建事项，原记录保持不变。' : '立即新建一个独立事项。' }}不改变周期、暂停状态或已完成次数。</p>
        <label v-if="bounded">本次最多（文）<input v-model="onceLimit" inputmode="numeric" :disabled="busy || unknown" @input="onceConfirmed=false"></label>
        <label><input v-model="onceConfirmed" type="checkbox" :disabled="busy || unknown">同意另行预留最多 {{ onceLimit || '—' }} 文，由我验收。不使用周期授权，不占上述月度额度。</label>
      </template>
      <p v-else-if="operation === 'resume'">从下个可用时间起按原授权预留费用，不补办错过的期次。</p>
      <p v-else>暂停、撤销或删除只影响以后各期，已创建事项和已预留费用不变。</p>
      <p v-if="controlError" role="alert">{{ controlError }}</p>
      <footer><button type="button" autofocus :disabled="busy" @click="editor.close()">{{ operation ? '取消' : '关闭' }}</button>
        <button v-if="operation" class="danger" :disabled="busy || (operation === 'run-now' && (!onceConfirmed || !validLimit))" @click="confirmControl">{{ unknown ? '重试原请求' : '确认' + actions[operation] }}</button>
        <template v-else>
          <button v-if="detail.plan.state !== 'ENDED'" @click="operation='run-now'">手动加跑</button>
          <button v-if="detail.status === 'ACTIVE'" @click="operation='revoke'">撤销授权</button>
        </template>
      </footer>
    </template>
  </dialog>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { describeSchedule } from '../tools/scheduleRule.js'
import CommissionEditor from './CommissionEditor.vue'
import ScheduleTool from '../tools/ScheduleTool.vue'
import { agentApi } from '../../composables/useHttp.js'

const props = defineProps({ agents: { type: Array, default: () => [] }, initialSource: { type: Object, default: null } })
const emit = defineEmits(['open-task', 'source-opened'])
const selected = ref(null)

const states = { ACTIVE: '执行中', PAUSED: '已暂停', ENDED: '已结束' }
const outcomes = { MATERIAL_UNAVAILABLE: '资料已失效，请修改计划', PRIOR_OPEN: '上一期尚未结束，已跳过', SPEND_REVOKED: '费用授权已撤销', SPEND_EXPIRED: '费用授权已过期', PRICE_CHANGED: '报价发生变化', PRICE_UNKNOWN: '暂时无法确认报价', MONTH_LIMIT: '本月额度不足', PER_RUN_LIMIT: '超过单次上限', INSUFFICIENT_BALANCE: '余额不足', CAPABILITY_CHANGED: '好汉暂时无法接单', ACCESS_REVOKED: '无权指派', REVIEWING: '待验收', ASSIGNED: '已指派', RUNNING: '执行中', COMPLETED: '已完成', CANCELLED: '已取消', REJECTED: '未派单', SKIPPED: '错过多期，已跳过', CREATED: '事项已创建', PENDING: '事项执行或自动验收中', ACCEPTED: '事项已验收', FAILED: '事项未完成，请查看本期事项', UNAVAILABLE: '无法派单，请检查工具状态', UNBOUND: '好汉已解绑', EXPIRED: '已超过结束日期' }
const schedules = ref(null)
const error = ref(''), notice = ref(''), busy = ref(false)
const time = ms => new Date(/^\d+$/.test(ms) ? Number(ms) : ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short' })
const ctrl = new AbortController()
const options = { needAuth: true, autoLoading: false, signal: ctrl.signal }
const base = '/my-schedules'
onBeforeUnmount(() => ctrl.abort())
const historyDialog = ref(null), origin = ref(null), runs = ref([]), cursor = ref(null)
const runFilter = ref('')
function filterRuns () {
  sequence++; cursor.value = null; runs.value = []; historyBusy.value = false
  void readRuns()
}
const historyBusy = ref(false), historyError = ref(false)
let sequence = 0
function clearHistory () {
  sequence++
  runFilter.value = ''
  origin.value = cursor.value = null
  historyBusy.value = historyError.value = false
  runs.value = []
}
async function readRuns () {
  if (!origin.value || historyBusy.value) return
  const token = ++sequence
  historyBusy.value = true
  historyError.value = false
  try {
    const page = await agentApi.get(`${base}/plans/${encodeURIComponent(origin.value.planId)}/runs`, { ...(cursor.value ? { cursor: cursor.value } : {}), ...(runFilter.value ? { filter: runFilter.value } : {}) }, options)
    if (token !== sequence || ctrl.signal.aborted) return
    const known = new Set(runs.value.map(row => row.id))
    runs.value.push(...page.items.filter(row => !known.has(row.id)))
    cursor.value = page.hasMore ? page.nextCursor : null
  } catch {
    if (token === sequence && !ctrl.signal.aborted) historyError.value = true
  } finally {
    if (token === sequence) historyBusy.value = false
  }
}
function showHistory (source) {
  clearHistory()
  origin.value = source
  historyDialog.value.showModal()
  void readRuns()
}
function openRun (run) {
  historyDialog.value.close()
  emit('open-task', { id: run.taskId })
}
onMounted(() => {
  void load()
  if (props.initialSource) {
    showHistory(props.initialSource)
    emit('source-opened')
  }
})

async function run (action) {
  if (busy.value) return
  busy.value = true
  error.value = notice.value = ''
  try { await action() } catch (e) {
    if (ctrl.signal.aborted) return
    error.value = ({
      VIDEO_ACCOUNT_UNAVAILABLE: '暂时无法确认 B 站账号，请检查发布端是否在线，稍后重试。',
      VIDEO_SKILL_REQUIRED: '请先启用视频制作和 B 站投稿技能。',
      VIDEO_ACCOUNT_CHANGED: 'B 站账号已变更，请恢复原账号或重新订阅。',
      TOOL_UNAVAILABLE: '工具不可用或已改版，请重新选择。', NO_REMAINING_RUN: '结束日期前没有可执行的时间，请延后结束日期。',
      AGENT_REQUIRED: '请确认好汉仍由你绑定。', SUBSCRIPTION_CONFLICT: '任务已变更，请关闭表单并刷新定时任务。'
    })[e.code] || '操作未确认，请刷新定时任务核对或稍后重试。'
  } finally { busy.value = false }
}
async function refresh () {
  const data = await agentApi.get(base, {}, options)
  if (ctrl.signal.aborted) return
  schedules.value = data.items
  enabled.value = data.commissionFeature === 'spend.v1'
  if (!enabled.value) { plans.value = []; return }
  const page = await readPlans('')
  if (!ctrl.signal.aborted) plans.value = page.items
}
const plans = ref([]), enabled = ref(false), detail = ref(null), editor = ref(null), editing = ref(false), form = ref(null)
const operation = ref(''), controlError = ref('')
const parentRunId = ref(null), onceConfirmed = ref(false), unknown = ref(false)
const fileLabel = ref(''), onceLimit = ref('')
const bounded = computed(() => detail.value?.plan.template.capability?.priceMode === 'BOUNDED_QUOTE_V1')
const validLimit = computed(() => /^[1-9][0-9]{0,18}$/.test(onceLimit.value) && BigInt(onceLimit.value) <= 9223372036854775807n && !!fileLabel.value)
const actions = { 'run-now': '单次办理', revoke: '撤销授权', delete: '删除定时任务', pause: '暂停', resume: '恢复' }
const agentName = p => props.agents.find(a => a.agentId === p.template.agentId)?.name || '原好汉'
const readPlans = path => agentApi.get(base + '/plans' + path, { features: 'spend.v1' }, options)
let commandKey
function cancelEditor (event) { if (busy.value || form.value?.busy) event.preventDefault() }
function inspect (p, action = '', edit = false, parent = null) {
  return run(async () => {
    const value = p ? await readPlans('/' + p.planId) : null
    if (ctrl.signal.aborted) return
    if (p && (p.planId !== value.plan.planId || p.revision !== value.plan.revision)) throw Error()
    fileLabel.value = '无'
    const fileId = value?.plan.template.capability?.fileId
    if (fileId && !edit) {
      fileLabel.value = ''
      try {
        const file = (await readPlans('/materials')).items.find(m => m.fileId === fileId)
        if (file) fileLabel.value = `${file.name} · v${file.version} · ${fileId.slice(-6)}`
      } catch { /* Keep pause and revocation available. */ }
      if (ctrl.signal.aborted) return
    }
    commandKey = crypto.randomUUID()
    parentRunId.value = parent; onceConfirmed.value = unknown.value = false
    detail.value = value; operation.value = action; controlError.value = ''; editing.value = edit
    onceLimit.value = bounded.value ? '' : '1'
    await nextTick(); editor.value?.showModal()
  })
}
function redo (row) {
  const p = plans.value.find(p => p.planId === origin.value?.planId)
  if (!p) return
  historyDialog.value.close(); return inspect(p, 'run-now', false, row.id)
}
function editPlan (p) { return inspect(p, '', true) }
async function commissionSaved () {
  editor.value.close(); await load()
  if (!error.value) notice.value = '定时任务已保存。'
}
function confirmControl () {
  return run(async () => {
    const p = detail.value.plan, revoke = operation.value === 'revoke'
    if (operation.value === 'run-now') {
      if (!onceConfirmed.value || !validLimit.value) return
      const body = { revision: p.revision, parentRunId: parentRunId.value, priceWen: onceLimit.value, confirmed: true, autoAcceptance: false }
      try {
        const ack = await agentApi.post(`${base}/plans/${p.planId}/run-now?features=spend.v1`, body, { ...options, headers: { 'Idempotency-Key': commandKey } })
        if (ctrl.signal.aborted) return
        if (!ack.taskId || ack.planId !== p.planId) throw Error()
        editor.value.close(); emit('open-task', { id: ack.taskId })
      } catch (e) {
        controlError.value = ({ PER_RUN_LIMIT: '报价超过本次上限，未派单。', MATERIAL_UNAVAILABLE: '资料已失效，未派单。', PRICE_CHANGED: '报价已变化，未派单。', PRICE_UNKNOWN: '暂无报价，未派单。', PRIOR_OPEN: '还有事项正在办理中，请先查看执行记录。', RUN_NOT_REDOABLE: '这次委托已处理，请刷新执行记录。', REVISION_CONFLICT: '计划已变化，请刷新后核对。', INSUFFICIENT_BALANCE: '余额不足，未派单。' })[e.code]
        if (!controlError.value) { unknown.value = true; controlError.value = '未收到确认，请重试原请求或核对执行记录，不要重复加跑。' }
      }
      return
    }
    const body = revoke ? { id: p.spendId, version: p.spendVersion } : { revision: p.revision }
    try {
      const ack = await agentApi.post(`${base}/plans/${p.planId}/${revoke ? 'spending/revoke' : operation.value}?features=spend.v1`, body, { ...options, headers: { 'Idempotency-Key': commandKey } })
      if (ctrl.signal.aborted) return
      if (ack.planId !== p.planId) throw Error()
    } catch { controlError.value = '操作未确认，请关闭后刷新，核对计划和授权状态。'; return }
    editor.value.close(); await refresh()
  })
}
function load () { return run(refresh) }
const launcher = ref(null), published = ref(null)
function launch (tool) {
  return run(async () => {
    if (!/^t_[A-Za-z0-9_-]{22}$/.test(tool.code) || !/^[a-f0-9]{64}$/.test(tool.publicationSha)) {
      throw Object.assign(new Error(), { code: 'TOOL_UNAVAILABLE' })
    }
    const doc = await agentApi.get(`/public-tools/${encodeURIComponent(tool.code)}`, {}, { ...options, needAuth: false })
    if (ctrl.signal.aborted) return
    if (doc.operation !== 'task' || !doc.schedulePersona || !doc.files || doc.publicationSha !== tool.publicationSha ||
        (doc.resultSkill ?? null) !== (tool.resultSkill ?? null)) {
      throw Object.assign(new Error(), { code: 'TOOL_UNAVAILABLE' })
    }
    selected.value = tool
    published.value = doc
    await nextTick()
    launcher.value?.showModal()
  })
}
async function saved () {
  launcher.value?.close()
  await load()
  if (!error.value) notice.value = '修改已保存。'
}
const removal = ref(null), pendingDelete = ref(null)
function askDelete (item) {
  if (busy.value || removal.value.open) return
  pendingDelete.value = item
  removal.value.showModal()
}
function finishDelete (confirmed) {
  const item = pendingDelete.value
  pendingDelete.value = null
  removal.value.close()
  if (confirmed && item) return change(item, 'delete')
}
function change (item, action) {
  return run(async () => {
    await agentApi.post(`${base}/subscriptions/${item.id}/${action}`, { revision: item.revision }, options)
    await refresh()
  })
}
</script>

<style scoped>
.schedules,.schedule-editor{color:#283630;background:#f5f4f0;font-size:14px;line-height:1.6;box-sizing:border-box}
.schedules{flex:1;min-height:0;overflow:auto;padding:20px 16px 90px}.schedules>*{max-width:680px;margin:0 auto 14px}
article,.schedule-editor{padding:18px;border:1px solid #e1e0d9;border-radius:14px;background:#fffefa;overflow-wrap:anywhere}
header,footer{display:flex;align-items:center;justify-content:space-between;gap:8px}footer{flex-wrap:wrap;justify-content:flex-start;margin-top:14px}
h2,h3,p{margin:0}h2{font:500 22px/1.5 "Noto Serif CJK SC",serif}h3{margin:5px 0}small,p{color:#5b6861}strong,.warning,[role=alert]{color:#923f30}
button{box-sizing:border-box;border:1px solid #d9dbd2;border-radius:9px;background:#fff;color:inherit;font:inherit;padding:8px 12px;min-width:0}
button{cursor:pointer;color:#923f30}button:disabled{opacity:.55;cursor:default}
.schedule-editor{width:min(440px,calc(100vw - 28px));max-height:88dvh;margin:auto;overflow:auto}.schedule-editor::backdrop{background:#17232166}
.removal{width:min(360px,calc(100vw - 32px))}.removal footer{justify-content:flex-end;margin-top:22px}.removal button{min-width:80px;min-height:44px}.danger{background:#923f30;color:white;border-color:#923f30}
.run-history select{font:inherit;color:inherit;background:white;border:1px solid #c8cec6;border-radius:8px;padding:8px}.history-link{margin-left:4px}.run-history{width:min(480px,calc(100vw - 28px))}.run-history ol{list-style:none;margin:12px 0;padding:0}.run-history li{padding:14px 4px;border-top:1px solid #e1e0d9}.run-history li[aria-current]{background:#f4f1e9;padding-inline:10px}.run-history h3{font-size:15px}.run-history button{min-height:44px}.run-history li button{margin-top:8px}
</style>
