// The generated document is data, never script, HTML, URL or a payment command.
export const validCode = value => typeof value === 'string' && /^t_[A-Za-z0-9_-]{22}$/.test(value)
export function evaluateTool (page, left, right) {
  if ([left, right].some(v => String(v).trim() === '' || !Number.isFinite(Number(v)))) return '请填写两项有效数值'
  const a = Number(left), b = Number(right)
  if (page.operation === 'divide' && b === 0) return '除数不能为零'
  const value = { add: a + b, subtract: a - b, multiply: a * b, divide: a / b }[page.operation]
  return Number.isFinite(value) && Number.isInteger(page.digits) && page.digits >= 0 && page.digits <= 6 ? value.toFixed(page.digits) : '无法计算'
}
