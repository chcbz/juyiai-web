<template>
  <section class="commission" aria-label="定时委托">
    <header><h2>{{ plan ? '修改以后各期' : '新建定时任务' }}</h2><button type="button" :disabled="busy" @click="emit('close')">取消</button></header>
    <p v-if="plan">已创建的事项保持不变。{{ plan.state === 'PAUSED' ? '保存后仍暂停，需单独恢复。' : '' }}</p>
    <p v-if="detail">原授权：{{ status }} · 本月已用 {{ detail.usedWen }} 文，剩余 {{ detail.remainingWen }} 文。修改不重置本月用量。</p>
    <form v-if="!review" @submit.prevent="preview">
      <fieldset :disabled="busy">
        <label>交给谁<select v-model="agentId" required :disabled="!!plan"><option value="" disabled>选择已绑定的好汉</option><option v-for="a in agents" :key="a.agentId" :value="a.agentId">{{ agentLabel(a) }}</option></select></label>
        <label>事项标题<input v-model="title" required maxlength="200" placeholder="例如：每日行业简报"></label>
        <label>每次要做什么<textarea v-model="instruction" required rows="3" maxlength="20000" placeholder="写明范围、交付内容和要求" /></label>
        <button v-if="!materials && !fileId" class="materials" type="button" @click="loadMaterials">＋ 选择资料（可选）</button>
        <label v-else>每次读取最新版本<select class="materials" v-model="fileId">
          <option value="">不使用资料</option>
          <option v-if="fileId && !material" disabled :value="fileId">资料不可用，请重新选择</option>
          <option v-for="m in materials" :key="m.fileId" :value="m.fileId">{{ m.name }} · v{{ m.version }} · {{ m.fileId.slice(-6) }}</option>
        </select></label>
        <small v-if="materials">仅列出本人上传的文字资料（最多 200 份）。每期只使用所选文件，失效时暂停。</small>
        <div class="pair"><label>从哪天开始<input v-model="date" type="date" required></label><label>北京时间<input v-model="time" type="time" required></label></div>
        <div class="pair"><label>重复<select v-model="unit"><option value="ONCE">仅一次</option><option value="DAYS">每天</option><option value="WEEKS">每周</option><option value="MONTHS">每月</option></select></label>
          <label v-if="unit === 'WEEKS'">星期<select v-model="weekday"><option v-for="(day, i) in '一二三四五六日'" :key="day" :value="i+1">周{{ day }}</option></select></label>
          <label v-if="unit === 'MONTHS'">日期<select v-model="monthDay"><option v-for="n in 31" :key="n" :value="n">{{ n }} 日</option><option value="LAST">最后一天</option></select></label>
        </div>
        <p>每期新建一个事项，由你验收。{{ unit === 'ONCE' ? '仅在所选日期当天有效。' : '错过的期次不补办，上一期仍在执行时跳过。' }}</p>
        <h3>费用授权</h3><p>{{ bounded ? '派单时按实际报价预留，可能每次不同。' : '仅接受每次 1 文的固定报价。' }}超限暂停，验收后结算。</p>
        <label class="agree"><input type="checkbox" v-model="bounded">允许在限额内按实际报价办理（固定价或已发布组均价）</label><p>不会自动提高上限。</p>
        <div class="pair"><label>每次最多（文）<input v-model="perRun" inputmode="numeric" pattern="[1-9][0-9]{0,18}" required></label><label>每月最多（文）<input v-model="monthly" inputmode="numeric" pattern="[1-9][0-9]{0,18}" required></label></div>
        <label>授权至（含当日，北京时间）<input type="date" v-model="through" required></label>
        <button class="primary" :disabled="!agentId || !title.trim() || !instruction.trim()">预览并核对</button>
      </fieldset>
    </form>
    <template v-else>
      <h3>{{ title }} · {{ agentName }}</h3><p class="text">{{ instruction }}</p>
      <p>{{ describeSchedule({ruleJson: JSON.stringify(review.body.rule)}) }}</p>
      <h3>预计执行时间（北京）</h3><ol><li v-for="ms in review.points" :key="ms">{{ display(ms) }}</li></ol>
      <p v-if="material">资料：{{ material.name }}（{{ material.fileId.slice(-6) }}），每期读取最新版本，当前 v{{ material.version }}。</p>
      <p>每期独立派单，人工验收。{{ bounded ? '以每次派单时的实际报价为准。' : '仅接受每次 1 文固定价。' }}每次上限 {{ perRun }} 文，每月上限 {{ monthly }} 文，至 {{ through }}（含）。到期后不再派单。</p>
      <p v-if="detail">原上限：每次 {{ detail.spendingAuthorization.perRunWen }} 文，每月 {{ detail.spendingAuthorization.monthlyWen }} 文，至 {{ detail.spendingAuthorization.throughDate }}。</p>
      <label class="agree"><input type="checkbox" v-model="consent" :disabled="busy || uncertain">我同意仅为本计划按上述限额从我的余额预留费用，不授权自动验收或对外发送。</label>
      <footer><button :disabled="busy || uncertain" @click="back">返回修改</button><button class="primary" :disabled="busy || !consent" @click="save">{{ uncertain ? '重试原请求' : plan ? '确认授权并保存' : '确认授权并创建' }}</button></footer>
    </template>
    <p role="status" v-if="busy">正在核对…</p><p role="alert" v-if="error">{{ error }}</p>
  </section>
</template>
<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { agentApi } from '../../composables/useHttp.js'
import { describeSchedule } from '../tools/scheduleRule.js'
const props = defineProps({ agents: { type: Array, required: true }, detail: Object, seed: Object, proposal: Function })
const emit = defineEmits(['close', 'saved'])
const plan = props.detail?.plan, initial = plan?.template || props.seed, rule = plan?.rule, terms = props.detail?.spendingAuthorization
const status = ({ ACTIVE: '有效', REVOKED: '已撤销', EXPIRED: '已到期' })[props.detail?.status]
const agentId = ref(initial?.agentId || ''), title = ref(initial?.title || ''), instruction = ref(initial?.instruction || '')
const agentLabel = agent => agent?.name || agent?.displayName || agent?.agentId
const agentName = computed(() => agentLabel(props.agents.find(a => a.agentId === agentId.value)) || agentId.value)
const beijing = new Date(Date.now() + 8 * 3600000)
const hint = props.seed?.suggestion
if (hint?.unit === 'ONCE' || beijing.toISOString().slice(11, 16) >= (hint?.time || '09:00')) beijing.setUTCDate(beijing.getUTCDate() + 1)
const date = ref(rule?.start.slice(0, 10) || beijing.toISOString().slice(0, 10))
const time = ref(hint?.time || rule?.times?.[0] || rule?.start.slice(11) || '09:00'), unit = ref(hint?.unit || rule?.unit || 'ONCE')
const weekday = ref(unit.value === 'WEEKS' ? hint?.day || rule?.days?.[0] : 1), monthDay = ref(unit.value === 'MONTHS' ? hint?.day || rule?.days?.[0] : 1)
const perRun = ref(terms?.perRunWen || ''), monthly = ref(terms?.monthlyWen || ''), through = ref(terms?.throughDate || '')
const review = ref(null), consent = ref(false), error = ref(''), busy = ref(false), uncertain = ref(false)
const ctrl = new AbortController(), zone = 'Asia/Shanghai'
onBeforeUnmount(() => ctrl.abort())
const bounded = ref(initial?.capability?.priceMode === 'BOUNDED_QUOTE_V1')
const materials = ref(null), fileId = ref(initial?.capability?.fileId || '')
const material = computed(() => materials.value?.find(m => m.fileId === fileId.value))
async function loadMaterials () {
  busy.value = true; error.value = ''
  try {
    const data = await agentApi.get('/my-schedules/plans/materials', { features: 'spend.v1' }, { needAuth: true, autoLoading: false, signal: ctrl.signal })
    materials.value = data.items
  } catch { error.value = '资料读取失败，请稍后再试。' }
  finally { busy.value = false }
}
if (fileId.value) void loadMaterials()
const display = ms => new Date(Number(ms)).toLocaleString('zh-CN', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' })
function back () { consent.value = false; review.value = null; error.value = '' }
const post = (path, data, headers = {}) => agentApi.post('/my-schedules/plans' + path + '?features=spend.v1', data, { needAuth: true, autoLoading: false, signal: ctrl.signal, headers })
async function preview () {
  if (busy.value || review.value) return
  error.value = ''
  if (!props.agents.some(a => a.agentId === agentId.value)) { error.value = '请选择仍由你绑定的好汉。'; return }
  if (BigInt(monthly.value) < BigInt(perRun.value)) { error.value = '每月上限不能低于每次上限。'; return }
  if (fileId.value && !material.value) { error.value = '请重新选择资料。'; return }
  const once = unit.value === 'ONCE'
  const schedule = { zone, misfire: 'SKIP', start: `${date.value}T${time.value}`, mode: once ? 'ONCE' : 'CALENDAR' }
  if (once) schedule.endDate = date.value
  if (!once) Object.assign(schedule, { unit: unit.value, times: [time.value] })
  if (unit.value === 'WEEKS') schedule.days = [weekday.value]
  if (unit.value === 'MONTHS') schedule.days = [monthDay.value]
  const body = { schemaVersion: 1, template: { title: title.value.trim(), instruction: instruction.value, agentId: agentId.value, capability: { kind: 'REQUEST',
      ...(fileId.value ? { inputMode: 'LATEST_TEXT', fileId: fileId.value } : {}), ...(bounded.value ? { priceMode: 'BOUNDED_QUOTE_V1' } : {}) }, acceptance: 'MANUAL' }, rule: schedule,
    spendingAuthorization: { perRunWen: perRun.value, monthlyWen: monthly.value, zone, throughDate: through.value },
    ...(plan ? { planId: plan.planId, revision: plan.revision, expectedSpendVersion: plan.spendVersion } : {}) }
  busy.value = true
  try {
    const data = props.proposal ? await props.proposal('revise', body) : await post('/preview', body)
    if (!data.eligible || data.acceptance !== 'MANUAL' || (bounded.value
      ? data.pricing?.basisRef !== 'BOUNDED_QUOTE_V1' || data.pricing.kind !== 'AT_DISPATCH' || data.pricing.currency !== 'WEN'
      : data.pricing?.basisRef !== 'FIXED_FALLBACK_V1' || data.pricing.amountWen !== '1') || !data.previewSha256) throw Error()
    const points = data.points.filter(ms => new Date(Number(ms) + 28800000).toISOString().slice(0, 10) <= through.value)
    if (!points.length) throw Error()
    review.value = { body, points, price: data.pricing.amountWen, sha: data.previewSha256, key: crypto.randomUUID() }
  } catch (e) { error.value = ({ MATERIAL_UNAVAILABLE: '资料已失效，请重新选择。', INVALID_LIMIT: '授权截止日期须覆盖首次执行。', NO_REMAINING_RUN: '请设置将来的执行时间。', REVISION_CONFLICT: '计划已变更，请关闭后刷新。' })[e.code] || '无法预览，请核对好汉、执行时间和授权范围。' }
  finally { busy.value = false }
}
async function save () {
  if (busy.value || !review.value || !consent.value) return
  busy.value = true; error.value = ''
  const { body, sha, key } = review.value
  try {
    const command = { ...body, previewSha256: sha, consent: { confirmed: true, autoAcceptance: false } }
    const ack = props.proposal ? await props.proposal('confirm', command, key) : await post(plan ? `/${plan.planId}/edit` : '', command, { 'Idempotency-Key': key })
    if (!ack?.planId || (plan && plan.planId !== ack.planId)) throw Error()
    if (!ctrl.signal.aborted) emit('saved', ack)
  } catch (e) {
    if (['MATERIAL_UNAVAILABLE', 'PREVIEW_CHANGED', 'MONTH_LIMIT', 'REVISION_CONFLICT', 'AGENT_REQUIRED'].includes(e.code)) {
      back(); uncertain.value = false; error.value = '时间、用量或计划已变化，请刷新后重新核对。'
    } else { uncertain.value = true; error.value = '未收到确认。请重试原请求，或关闭后刷新核对，不要重复创建。' }
  } finally { busy.value = false }
}
defineExpose({ busy })
</script>
<style scoped>
.commission{color:#283630;font:14px/1.6 system-ui;overflow-wrap:anywhere}fieldset{border:0;padding:0;margin:0;min-width:0}header,footer,.pair,.agree{display:flex;align-items:center;justify-content:space-between;gap:12px}label{display:block;margin:10px 0;flex:1;min-width:0}input:not([type=checkbox]),textarea,select,button{font:inherit;color:inherit;box-sizing:border-box;padding:9px;border-radius:9px;background:white;border:1px solid #d9dbd2;min-width:0}input:not([type=checkbox]),textarea,select{display:block;width:100%}button{cursor:pointer;padding:8px 14px}.primary{background:#8c392a;color:white}button:disabled{opacity:.55}h2,h3,p,ol{margin:6px 0}h2{font:500 21px/1.5 serif}h3{font-size:16px}p{color:#58665f}.text{white-space:pre-wrap}.agree{align-items:flex-start}input[type=checkbox]{flex:none;margin-top:5px}[role=alert]{color:#923f30}@media(max-width:400px){.pair{gap:6px}input:not([type=checkbox]){padding:6px}}
</style>
