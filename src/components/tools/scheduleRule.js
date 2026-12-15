export const units = { MINUTES: '分钟', HOURS: '小时', DAYS: '天', WEEKS: '周', MONTHS: '月', YEARS: '年' }
export function initialRule (item) {
  if (item.ruleJson) return JSON.parse(item.ruleJson)
  if (item.period && !['DAILY','WEEKLY','MONTHLY'].includes(item.period)) throw Error('未知调度规则')
  const unit = ({ WEEKLY: 'WEEKS', MONTHLY: 'MONTHS' })[item.period] || 'DAYS'
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
  return { mode: 'CALENDAR', unit, start: `${today}T00:00`, zone: 'Asia/Shanghai', misfire: 'COALESCE',
    times: ['09:00'], ...(unit === 'DAYS' ? {} : { days: [1] }), ...(item.endDate ? { endDate: item.endDate } : {}) }
}
export function describeSchedule (item) {
  try {
    const r = initialRule(item)
    let when = `仅一次 · ${r.start.replace('T', ' ')}`
    if (r.mode === 'INTERVAL') when = `每 ${r.every} ${units[r.unit]}`
    if (r.mode === 'CALENDAR') {
      const days = r.days?.map(day => day === 'LAST' ? '最后一天' : r.unit === 'WEEKS' ? '周' + ' 一二三四五六日'[day] : day + ' 日').join('、')
      when = `每${units[r.unit]}${r.month ? ` ${r.month} 月` : ''} ${days || ''} ${r.times.join('、')}`
    }
    return [when, r.zone || 'Asia/Shanghai', r.endDate ? `至 ${r.endDate}（含）` : r.count ? `已执行 ${item.completed || 0}/${r.count} 次` : r.mode === 'ONCE' ? '' : '长期'].filter(Boolean).join(' · ')
  } catch { return '规则无法读取，请刷新核对' }
}
