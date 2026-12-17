<template>
  <section class="schedules" aria-label="定时任务">
    <header><h2>定时任务</h2><button :disabled="busy" @click="load">刷新</button></header>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="busy" role="status">正在处理…</p>
    <p v-else-if="notice" role="status">{{ notice }}</p>
    <template v-if="schedules">
      <p v-if="!schedules.length">还没有定时任务。请在支持定时执行的工具页面创建。</p>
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
    <ol v-if="runs.length">
      <li v-for="run in runs" :key="run.id" :aria-current="origin?.runId === run.id ? 'true' : undefined">
        <small>{{ time(run.scheduledAt) }} · {{ origin?.runId === run.id ? '当前事项' : '北京时间' }}</small>
        <h3>{{ run.input }}</h3>
        <p>{{ outcomes[run.acceptanceStatus] || outcomes[run.reason] || outcomes[run.decision] || '结果待核对' }}</p>
        <button v-if="run.taskId && origin?.runId !== run.id" type="button" @click="openRun(run)">查看事项</button>
      </li>
    </ol>
    <p v-if="historyBusy" role="status">正在读取执行记录…</p>
    <div v-else-if="historyError" role="alert">暂时无法读取执行记录。<button @click="readRuns">重试</button></div>
    <button v-else-if="cursor" @click="readRuns">查看更早记录</button>
    <p v-else-if="!runs.length">暂无逐次记录。启用记录前的执行情况只保留最近一次摘要。</p>
  </dialog>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { describeSchedule } from '../tools/scheduleRule.js'
import ScheduleTool from '../tools/ScheduleTool.vue'
import { agentApi } from '../../composables/useHttp.js'

const props = defineProps({ initialSource: { type: Object, default: null } })
const emit = defineEmits(['open-task', 'source-opened'])
const selected = ref(null)

const states = { ACTIVE: '执行中', PAUSED: '已暂停', ENDED: '已结束' }
const outcomes = { SKIPPED: '错过多期，已跳过', CREATED: '事项已创建', PENDING: '事项执行或自动验收中', ACCEPTED: '事项已验收', FAILED: '事项未完成，请查看本期事项', UNAVAILABLE: '无法派单，请检查工具状态', UNBOUND: '好汉已解绑', EXPIRED: '已超过结束日期' }
const schedules = ref(null)
const error = ref(''), notice = ref(''), busy = ref(false)
const time = ms => new Date(/^\d+$/.test(ms) ? Number(ms) : ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short' })
const ctrl = new AbortController()
const options = { needAuth: true, autoLoading: false, signal: ctrl.signal }
const base = '/my-schedules'
onBeforeUnmount(() => ctrl.abort())
const historyDialog = ref(null), origin = ref(null), runs = ref([]), cursor = ref(null)
const historyBusy = ref(false), historyError = ref(false)
let sequence = 0
function clearHistory () {
  sequence++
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
    const page = await agentApi.get(`${base}/plans/${encodeURIComponent(origin.value.planId)}/runs`, cursor.value ? { cursor: cursor.value } : {}, options)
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
  if (!ctrl.signal.aborted) schedules.value = data.items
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
header,footer{display:flex;align-items:center;justify-content:space-between;gap:8px}footer{justify-content:flex-start;margin-top:14px}
h2,h3,p{margin:0}h2{font:500 22px/1.5 "Noto Serif CJK SC",serif}h3{margin:5px 0}small,p{color:#5b6861}strong,.warning,[role=alert]{color:#923f30}
button{box-sizing:border-box;border:1px solid #d9dbd2;border-radius:9px;background:#fff;color:inherit;font:inherit;padding:8px 12px;min-width:0}
button{cursor:pointer;color:#923f30}button:disabled{opacity:.55;cursor:default}
.schedule-editor{width:min(440px,calc(100vw - 28px));max-height:88dvh;margin:auto;overflow:auto}.schedule-editor::backdrop{background:#17232166}
.removal{width:min(360px,calc(100vw - 32px))}.removal footer{justify-content:flex-end;margin-top:22px}.removal button{min-width:80px;min-height:44px}.danger{background:#923f30;color:white;border-color:#923f30}
.history-link{margin-left:4px}.run-history{width:min(480px,calc(100vw - 28px))}.run-history ol{list-style:none;margin:12px 0;padding:0}.run-history li{padding:14px 4px;border-top:1px solid #e1e0d9}.run-history li[aria-current]{background:#f4f1e9;padding-inline:10px}.run-history h3{font-size:15px}.run-history button{min-height:44px}.run-history li button{margin-top:8px}
</style>
