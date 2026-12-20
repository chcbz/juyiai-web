<template>
  <fieldset class="rule">
    <legend>执行时间</legend>
    <label>方式<select v-model="mode"><option value="ONCE">仅一次</option><option value="INTERVAL">固定间隔</option><option value="CALENDAR">按日历重复</option></select></label>
    <label>{{ mode === 'ONCE' ? '执行于' : '开始于' }}<input type="datetime-local" v-model="start" required></label>
    <label>时区<input v-model.trim="zone" list="schedule-zones" required></label>
    <datalist id="schedule-zones"><option v-for="z in zones" :key="z" :value="z" /></datalist>
    <label v-if="mode === 'INTERVAL'">每<input type="number" min="1" v-model.number="every"><select v-model="interval"><option v-for="(name,key) in units" :key="key" :value="key">{{ name }}</option></select></label>
    <template v-if="mode === 'CALENDAR'">
      <label>周期<select v-model="calendar"><option v-for="key in ['DAYS','WEEKS','MONTHS','YEARS']" :key="key" :value="key">每{{ units[key] }}</option></select></label>
      <div v-if="calendar === 'WEEKS'" class="choices"><label v-for="(day,i) in '一二三四五六日'" :key="i"><input type="checkbox" v-model="week" :value="i+1">周{{ day }}</label></div>
      <label v-if="calendar === 'YEARS'">月份<input type="number" min="1" max="12" v-model.number="month"></label>
      <template v-if="calendar === 'MONTHS' || calendar === 'YEARS'">
        <label>日期（逗号分隔，缺日跳过）<input v-model="dates" placeholder="例如 1,15,31"></label>
        <label><input type="checkbox" v-model="last">最后一天</label>
      </template>
      <label>执行时刻（逗号分隔）<input v-model="times" placeholder="09:00,18:30"></label>
    </template>
    <template v-if="mode !== 'ONCE'">
      <label>结束方式<select v-model="stop"><option value="never">长期</option><option value="date">指定日期（含当天）</option><option value="count">累计执行次数</option></select></label>
      <label v-if="stop === 'date'">结束日期<input type="date" v-model="endDate"></label>
      <label v-if="stop === 'count'">次数上限（已执行 {{ completed }} 次）<input type="number" v-model.number="count" :min="completed+1"></label>
      <label>错过多期<select v-model="misfire"><option value="COALESCE">合并执行一次</option><option value="SKIP">跳过</option></select></label>
    </template>
    <div class="preview" aria-live="polite">{{ message }}<div v-for="at in preview" :key="at">{{ at.replace('T',' ') }}</div></div>
  </fieldset>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { units } from './scheduleRule.js'
const props = defineProps({ creating: Boolean, initial: { type: Object, required: true }, completed: { type: Number, default: 0 }, loadPreview: { type: Function, required: true } })
const emit = defineEmits(['change', 'ready'])
const r = props.initial
const zones = Intl.supportedValuesOf?.('timeZone') || ['Asia/Shanghai','UTC']
const mode = ref(r.mode), periodStart = ref(r.start), zone = ref(r.zone || 'Asia/Shanghai'), misfire = ref(r.misfire || 'COALESCE')
// Keep the recurring anchor separate from the one-time execution instant.
const onceStart = ref(null)
let enteredStart = false
watch(mode, value => {
  if (value !== 'ONCE' || !props.creating || onceStart.value !== null || enteredStart) return
  try {
    const format = new Intl.DateTimeFormat('en-GB', { timeZone: zone.value, year:'numeric', month:'2-digit',
      day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' })
    const parts = Object.fromEntries(format.formatToParts(Date.now()+600000).map(p => [p.type,p.value]))
    onceStart.value = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
  } catch { /* The preview still reports invalid time zones. */ }
}, { flush:'sync' })
const start = computed({
  get: () => mode.value === 'ONCE' ? onceStart.value ?? periodStart.value : periodStart.value,
  set: value => {
    if (mode.value === 'ONCE') onceStart.value = value
    else { enteredStart = true; periodStart.value = value }
  }
})
const interval = ref(r.mode === 'INTERVAL' ? r.unit : 'MINUTES'), every = ref(r.every || 90)
const calendar = ref(r.mode === 'CALENDAR' ? r.unit : 'DAYS'), month = ref(r.month || 1)
const week = ref(calendar.value === 'WEEKS' ? [...r.days] : [1])
const dates = ref(calendar.value === 'WEEKS' ? '1' : (r.days || [1]).filter(n => n !== 'LAST').join(',')), last = ref(r.days?.includes('LAST'))
const times = ref((r.times || ['09:00']).join(','))
const stop = ref(r.endDate ? 'date' : r.count ? 'count' : 'never'), count = ref(r.count || props.completed + 5), endDate = ref(r.endDate || '')
const split = value => value.split(/[,，、]/).map(s => s.trim()).filter(Boolean)
const rule = computed(() => {
  const value = { mode: mode.value, start: start.value, zone: zone.value, misfire: misfire.value }
  if (value.mode === 'ONCE') return value
  if (stop.value === 'date') value.endDate = endDate.value
  if (stop.value === 'count') value.count = count.value
  if (value.mode === 'INTERVAL') return { ...value, every: every.value, unit: interval.value }
  value.unit = calendar.value
  value.times = split(times.value)
  if (value.unit === 'WEEKS') value.days = [...week.value]
  if (['MONTHS','YEARS'].includes(value.unit)) value.days = [...split(dates.value).map(Number), ...(last.value ? ['LAST'] : [])]
  if (value.unit === 'YEARS') value.month = month.value
  return value
})
const preview = ref([]), message = ref('')
watch(rule, (value, old, cleanup) => {
  emit('change', value)
  emit('ready', false)
  preview.value = []
  message.value = '正在预览…'
  const ctrl = new AbortController()
  const run = async () => {
    try {
      const data = await props.loadPreview(value, ctrl.signal)
      if (ctrl.signal.aborted) return
      preview.value = data.times
      message.value = data.times.length ? '即将执行（最多 5 次）' : '没有下一次执行时间，请调整规则。'
      emit('ready', data.times.length > 0)
    } catch {
      if (!ctrl.signal.aborted) message.value = '无法预览，请检查日期、时刻和时区，或稍后重试。'
    }
  }
  const timer = old ? setTimeout(run, 300) : null
  if (!old) run()
  cleanup(() => { clearTimeout(timer); ctrl.abort() })
}, { immediate: true, flush: 'sync' })
</script>
<style scoped>
.rule{display:grid;gap:10px;border:1px solid #ccdad5;border-radius:12px;min-width:0;margin:0;padding:12px}.rule label{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.rule select,.rule input:not([type=checkbox]){min-width:0;max-width:100%;box-sizing:border-box;flex:1 1 8rem;padding:7px;border:1px solid #bccdc6;border-radius:7px;background:white;color:inherit;font:inherit}.choices{display:flex;gap:8px;flex-wrap:wrap}.preview{background:#edf5f1;border-radius:8px;padding:8px;font-size:14px;font-variant-numeric:tabular-nums}
</style>
