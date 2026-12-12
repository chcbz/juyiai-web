<template>
  <div v-if="agentId" v-show="tools.length || error" class="schedule-tools">
    <button v-for="tool in tools" :key="tool.code" type="button" :disabled="disabled || busy" @click="launch(tool)"><var-icon name="clock-outline" /> {{ tool.title }}</button>
    <small v-if="error" role="alert">{{ error }}</small>
    <button v-if="error" type="button" :disabled="busy" @click="load">重新加载定时工具</button>
    <small v-if="notice" role="status">{{ notice }}</small>
  </div>
  <section v-else class="schedules" aria-label="定时任务">
    <header><h2>定时任务</h2><button :disabled="busy" @click="load">刷新</button></header>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="busy" role="status">正在处理…</p>
    <p v-else-if="notice" role="status">{{ notice }}</p>
    <template v-if="page">
      <p v-if="!page.items.length && !page.reminders.length">还没有定时任务。可以在好汉密议中通过定时工具创建。</p>
      <p v-if="!page.deliveryConfigured && page.items.length" class="warning">部分接收渠道尚未接通，请核对订阅的接收类型。</p>
      <article v-for="item in page.items" :key="item.id">
        <header><small>{{ item.title }}</small><strong>{{ states[item.state] }}</strong></header>
        <h3>{{ item.input }}</h3>
        <p>{{ periods[item.period] }} 09:00 · 至 {{ item.endDate }}（含）</p>
        <p>{{ channels[item.channel] }} · {{ masked(item.account) }}</p>
        <p v-if="item.nextAt">下次执行：{{ time(item.nextAt) }}（北京时间）</p>
        <p v-if="item.lastAt">最近执行：{{ time(item.lastAt) }} · {{ outcomes[item.outcome] || '结果待确认' }}</p>
        <button v-if="item.taskId" :disabled="busy" @click="$emit('open-task', { id: item.taskId })">查看本期事项</button>
        <footer>
          <button :disabled="busy" @click="openEditor(item)">编辑</button>
          <button v-if="item.state !== 'ENDED'" :disabled="busy" @click="change(item, item.state === 'ACTIVE' ? 'pause' : 'resume')">{{ item.state === 'ACTIVE' ? '暂停' : '恢复' }}</button>
          <button :disabled="busy" @click="change(item, 'delete')">删除</button>
        </footer>
      </article>
      <article v-for="item in page.reminders" :key="'reminder:' + item.id">
        <header><small>定时提醒 · {{ reminderPeriods[item.period] }}</small><strong>{{ item.status === 1 ? '已启用' : '已取消' }}</strong></header>
        <h3>{{ item.title }}</h3>
        <p v-if="item.endTime">结束：{{ time(item.endTime) }}</p>
        <button v-if="item.status === 1" :disabled="busy" @click="change(item, 'cancel')">取消提醒</button>
      </article>
    </template>
  </section>
  <dialog v-if="agentId" ref="launcher" class="schedule-editor" @close="published=null">
    <template v-if="published">
      <header><h2>{{ published.title }}</h2><button type="button" @click="launcher.close()">关闭</button></header>
      <ScheduleTool :key="published.publicationSha" :code="selected.code" :page="published" :agent-id="agentId" />
    </template>
  </dialog>
  <dialog v-else ref="dialog" class="schedule-editor" :aria-label="selected?.title" @cancel="busy && $event.preventDefault()" @close="draft = null">
    <form v-if="draft" @submit.prevent="save">
      <header><h2>{{ selected.title }}</h2><button type="button" :disabled="busy" @click="dialog.close()">取消</button></header>
      <p v-if="selected.delivery">{{ selected.delivery }}</p>
      <label>{{ selected.inputLabel }}
        <textarea v-model.trim="draft.input" @input="draft.input = $event.target.value.replace(/[\r\n]+/g, ' ')" rows="3" maxlength="200" required />
      </label>
      <label>周期（北京时间 09:00）
        <select v-model="draft.period"><option v-for="(label, key) in periods" :key="key" :value="key">{{ label }}</option></select>
      </label>
      <label>结束日期（含当天）<input v-model="draft.endDate" type="date" :min="firstDate" required /></label>
      <small>下次执行：{{ firstDate }} 09:00</small>
      <label>接收类型
        <select v-model="draft.channel" @change="draft.account = ''"><option v-for="(label, key) in channels" :key="key" :value="key">{{ label }}</option></select>
      </label>
      <p v-if="draft.channel === 'WECHAT'" class="warning">请先添加微信号 <b>{{ wechatContact }}</b> 为好友，再填写你自己的微信号。</p>
      <label>接收账号
        <input v-model.trim="draft.account" :type="account.type" :pattern="account.pattern" :placeholder="account.placeholder" :maxlength="account.max" required />
      </label>
      <small v-if="editing?.state === 'PAUSED'">保存后仍为暂停状态。</small>
      <small v-else-if="editing?.state === 'ENDED'">保存后将重新启用订阅。</small>
      <label class="consent"><input v-model="consent" type="checkbox" required />同意每期自动创建事项，交由「{{ selected.title }}」执行，自动验收（0 文）后由消息发送技能投递至已授权账号。接收账号不会写入事项。</label>
      <p v-if="formError" role="alert">{{ formError }}</p>
      <button class="save" :disabled="busy || !consent || !draft.input || !draft.account">{{ busy ? '正在保存…' : '保存修改' }}</button>
    </form>
  </dialog>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import ScheduleTool from '../tools/ScheduleTool.vue'
import { agentApi } from '../../composables/useHttp.js'

defineEmits(['open-task'])
const consent = ref(false)
const tools = ref([]), selected = ref(null), wechatContact = ref('')
const props = defineProps({ agentId: { type: String, default: '' }, disabled: Boolean })
const periods = { DAILY: '每天', WEEKLY: '每周一', MONTHLY: '每月 1 日' }
const reminderPeriods = { 1: '每年', 2: '每月', 3: '每周', 5: '每天', 6: '指定日期', 11: '每小时', 12: '每分钟', 13: '每秒' }
const channels = { EMAIL: '邮箱', SMS: '短信', WECHAT: '微信' }
const states = { ACTIVE: '执行中', PAUSED: '已暂停', ENDED: '已结束' }
const outcomes = { ACCEPTED: '投递服务已受理', REJECTED: '投递被拒绝', UNKNOWN: '投递结果未知', PENDING: '事项执行或自动验收中', SENDING: '已验收，投递待确认', FAILED: '事项执行失败', REVIEW_FAILED: '自动验收失败', INVALID_OUTPUT: '验收成果无法读取', TIMEOUT: '等待成果超时', STOPPED: '本期停止投递', UNAVAILABLE: '无法派单，请检查工具状态', UNBOUND: '好汉已解绑', EXPIRED: '已超过结束日期', UNCONFIGURED: '接收渠道尚未配置', SKILL_REQUIRED: '消息发送技能未安装或不可用', NO_GRANT: '接收账号尚未获得发送授权', RATE_LIMIT: '发送频率已达上限' }
const accounts = {
  EMAIL: { type: 'email', placeholder: '你的邮箱地址', max: 254 },
  SMS: { type: 'tel', placeholder: '你的手机号码', pattern: '\\+?[1-9][0-9]{6,14}', max: 16 },
  WECHAT: { type: 'text', placeholder: '你的微信号', pattern: '[A-Za-z0-9_\\-]{1,64}', max: 64 }
}
const page = ref(null), dialog = ref(null), draft = ref(null), editing = ref(null)
const error = ref(''), formError = ref(''), notice = ref(''), busy = ref(false)
const account = computed(() => accounts[draft.value.channel])
const openedAt = ref(0)
const firstDate = computed(() => {
  const day = new Date(openedAt.value + 8 * 3600000)
  if (day.getUTCHours() >= 9) day.setUTCDate(day.getUTCDate() + 1)
  if (draft.value.period === 'WEEKLY') day.setUTCDate(day.getUTCDate() + (8 - day.getUTCDay()) % 7)
  if (draft.value.period === 'MONTHLY' && day.getUTCDate() !== 1) day.setUTCMonth(day.getUTCMonth() + 1, 1)
  return day.toISOString().slice(0, 10)
})
const time = ms => new Date(ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short' })
const masked = value => value.length <= 4 ? '••••' : `${value.slice(0, 2)}•••${value.slice(-2)}`
const ctrl = new AbortController()
const options = { needAuth: true, autoLoading: false, signal: ctrl.signal }
const base = '/my-schedules'
onBeforeUnmount(() => ctrl.abort())
onMounted(load)

async function run (action, target = error) {
  if (busy.value) return
  busy.value = true
  target.value = notice.value = ''
  try { await action() } catch (e) {
    if (ctrl.signal.aborted) return
    target.value = ({
      TOOL_UNAVAILABLE: '工具不可用或已改版，请重新选择。', INVALID_ACCOUNT: '请核对接收账号与类型。', NO_REMAINING_RUN: '结束日期前没有可执行的时间，请延后结束日期。',
      AGENT_REQUIRED: '请确认好汉仍由你绑定。', SUBSCRIPTION_CONFLICT: '任务已变更，请关闭表单并刷新定时任务。'
    })[e.code] || '操作未确认，请刷新定时任务核对或稍后重试。'
  } finally { busy.value = false }
}
async function refresh () {
  const catalog = !!props.agentId
  const data = catalog
    ? await agentApi.get(`${base}/tools`, { agentId: props.agentId }, options)
    : await agentApi.get(base, {}, options)
  if (ctrl.signal.aborted) return
  wechatContact.value = data.wechatContact
  if (catalog) tools.value = data.items
  else page.value = data
}
function load () { return run(refresh) }
const launcher = ref(null), published = ref(null)
function launch (tool) {
  return run(async () => {
    const doc = await agentApi.get(`/public-tools/${encodeURIComponent(tool.code)}`, {}, { ...options, needAuth: false })
    if (ctrl.signal.aborted) return
    if (doc.operation !== 'task' || !doc.schedulePersona || !doc.files || doc.publicationSha !== tool.publicationSha) {
      throw Object.assign(new Error(), { code: 'TOOL_UNAVAILABLE' })
    }
    selected.value = tool
    published.value = doc
    await nextTick()
    launcher.value?.showModal()
  })
}
async function openEditor (item) {
  selected.value = item
  error.value = ''
  consent.value = false
  editing.value = item
  openedAt.value = Date.now()
  formError.value = notice.value = ''
  const { input, period, endDate, channel, account } = item
  draft.value = { input, period, endDate, channel, account }
  await nextTick()
  dialog.value?.showModal()
}
function save () {
  if (!consent.value) return
  return run(async () => {
    const item = editing.value
    const fields = { ...draft.value }
    const result = await agentApi.post(`${base}/subscriptions/${item.id}/edit`, { revision: item.revision, fields, autoConsent: true }, options)
    if (ctrl.signal.aborted) return
    if (result.id !== item.id) throw new Error('订阅回执不匹配')
    dialog.value.close()
    notice.value = '修改已保存。'
    try { await refresh() } catch { error.value = '修改已保存，列表刷新失败，请重新刷新。' }
  }, formError)
}
function change (item, action) {
  if (['delete', 'cancel'].includes(action) && !window.confirm(action === 'delete' ? '删除这项订阅？已开始的投递不会中断。' : '取消这项定时提醒？')) return
  return run(async () => {
    if (action === 'cancel') await agentApi.post(`${base}/reminders/cancel`, { id: item.id }, options)
    else await agentApi.post(`${base}/subscriptions/${item.id}/${action}`, { revision: item.revision }, options)
    await refresh()
  })
}
</script>

<style scoped>
.schedules,.schedule-editor,.schedule-tools{color:#283630;background:#f5f4f0;font-size:14px;line-height:1.6;box-sizing:border-box}
.schedules{flex:1;min-height:0;overflow:auto;padding:20px 16px 90px}.schedules>*{max-width:680px;margin:0 auto 14px}
.schedule-tools{display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:6px 14px;background:#fffaf0}.schedule-tools button{display:flex;align-items:center;gap:6px}
article,.schedule-editor{padding:18px;border:1px solid #e1e0d9;border-radius:14px;background:#fffefa;overflow-wrap:anywhere}
header,footer{display:flex;align-items:center;justify-content:space-between;gap:8px}footer{justify-content:flex-start;margin-top:14px}
h2,h3,p{margin:0}h2{font:500 22px/1.5 "Noto Serif CJK SC",serif}h3{margin:5px 0}small,p{color:#5b6861}strong,.warning,[role=alert]{color:#923f30}
button,input,textarea,select{box-sizing:border-box;border:1px solid #d9dbd2;border-radius:9px;background:#fff;color:inherit;font:inherit;padding:8px 12px;min-width:0}
button{cursor:pointer;color:#923f30}button:disabled{opacity:.55;cursor:default}.save{background:#923f30;color:white;border:0;min-height:44px}
.schedule-editor{width:min(440px,calc(100vw - 28px));max-height:88dvh;margin:auto;overflow:auto}.schedule-editor::backdrop{background:#17232166}
form,label{display:grid;gap:6px;min-width:0;grid-template-columns:minmax(0,1fr)}form{gap:14px}input,textarea,select{width:100%;font-size:16px}
.consent{grid-template-columns:auto 1fr;align-items:start;font-size:13px}.consent input{margin-top:4px;width:16px;height:16px}
</style>
