// Business payload only. Server owns identity, published-spec validation and fixed-catalogue digests.
export const scopeOptionKey = option => JSON.stringify([option.capabilityId, option.capabilityVersion])
const clone = value => JSON.parse(JSON.stringify(value))
export function scopeDraft (payload) {
  return { confirmed: false, acceptanceText: payload?.acceptanceText || '', items: (payload?.workItems || []).map(item => ({
    itemId: item.itemId, optionKey: scopeOptionKey(item),
    values: Object.fromEntries(['parameters', 'deliverables'].flatMap(group => Object.entries(item[group]).map(([key, scalar]) => [`${group}.${key}`, scalar.value]))),
    inputRefs: [...item.inputRefs], dependsOn: [...item.dependsOn]
  })) }
}
export function scopeScalar (type, unit, value) {
  if (typeof value !== 'string' || typeof unit !== 'string') throw new Error('请填写有效的交付范围。')
  if (type === 'INTEGER') {
    if (!/^-?(0|[1-9][0-9]*)$/.test(value)) throw new Error('数量须填写整数，不使用科学计数法。')
    value = BigInt(value).toString()
  } else if (type === 'DECIMAL') {
    if (!/^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(value)) throw new Error('数量须填写十进制数字。')
    value = value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value
    if (/^-0$/.test(value)) value = '0'
  } else if (type === 'BOOLEAN') {
    if (!['true', 'false'].includes(value)) throw new Error('请选择是或否。')
  } else if (type !== 'ENUM' && type !== 'TEXT') throw new Error('交付字段类型暂不支持，请重新读取。')
  return { type, unit, value }
}
const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value
export function scopeIdentity (payload) {
  if (payload?.schemaVersion !== 'CONFIRMED_SCOPE_V1' || !Array.isArray(payload.workItems) || !payload.workItems.length || typeof payload.acceptanceText !== 'string' || !payload.acceptanceText.trim()) throw new Error('交付范围不完整。')
  const previous = new Set()
  const workItems = payload.workItems.map(item => {
    if (![item.itemId, item.capabilityId, item.capabilityVersion].every(v => typeof v === 'string' && v.trim()) || previous.has(item.itemId)) throw new Error('工作项无效。')
    for (const field of ['inputRefs', 'dependsOn']) if (!Array.isArray(item[field]) || !item[field].every(v => typeof v === 'string') || new Set(item[field]).size !== item[field].length) throw new Error('资料或工作项引用无效。')
    if (!item.dependsOn.every(ref => previous.has(ref))) throw new Error('只能引用本范围中先前的工作项。')
    previous.add(item.itemId)
    const fields = group => {
      if (!item[group] || Array.isArray(item[group]) || typeof item[group] !== 'object') throw new Error('交付字段缺失。')
      return Object.fromEntries(Object.entries(item[group]).map(([key, scalar]) => [key, scopeScalar(scalar?.type, scalar?.unit, scalar?.value)]))
    }
    return { itemId: item.itemId, capabilityId: item.capabilityId, capabilityVersion: item.capabilityVersion,
      parameters: fields('parameters'), deliverables: fields('deliverables'), inputRefs: [...item.inputRefs].sort(), dependsOn: [...item.dependsOn].sort() }
  })
  return JSON.stringify(stable({ schemaVersion: payload.schemaVersion, workItems, acceptanceText: payload.acceptanceText }))
}
function declaredValue (field, value) {
  // A declared TEXT field may intentionally contain an empty string; absent is different.
  if (value === undefined || (value === '' && field.type !== 'TEXT')) {
    if (field.required) throw new Error('请填写此项。')
    return null
  }
  const scalar = scopeScalar(field.type, field.unit, value)
  if (field.type === 'INTEGER' || field.type === 'DECIMAL') {
    // Align decimal places before comparing: Number can round a value onto the boundary.
    const parts = [scalar.value, field.min, field.max].map(v => v.split('.'))
    const scale = Math.max(...parts.map(([, fraction = '']) => fraction.length))
    const [amount, min, max] = parts.map(([whole, fraction = '']) => BigInt(whole + fraction.padEnd(scale, '0')))
    if (amount < min || amount > max) throw new Error(`请填写 ${field.min} 至 ${field.max} 之间的数值。`)
  }
  if (field.type === 'ENUM' && !field.values.includes(value)) throw new Error('请选择声明中的有效取值。')
  if (field.type === 'TEXT' && [...value].length > field.maxLength) throw new Error('交付文本超过声明长度。')
  return scalar
}
export function buildScopeConfirmation (draft, options, attachments) {
  if (!draft?.confirmed) return undefined
  if (!Array.isArray(options)) throw new Error('交付能力未读取，请重新打开需求编辑。')
  const references = new Set(attachments.map(a => `${a.fileId}@${a.version}`))
  const workItems = draft.items.map(item => {
    const option = options.find(v => scopeOptionKey(v) === item.optionKey)
    if (!option) throw new Error('交付能力已不可用，请重新选择。')
    if (!item.inputRefs.every(ref => references.has(ref))) throw new Error('交付范围引用的资料已变化，请重新选择。')
    const result = { itemId: item.itemId, capabilityId: option.capabilityId, capabilityVersion: option.capabilityVersion,
      parameters: Object.create(null), deliverables: Object.create(null), inputRefs: [...item.inputRefs], dependsOn: [...item.dependsOn] }
    for (const [path, field] of Object.entries(option.fields)) {
      const dot = path.indexOf('.'), group = path.slice(0, dot), name = path.slice(dot + 1)
      if (!['parameters', 'deliverables'].includes(group) || !name) throw new Error('交付能力声明不可用。')
      try {
        const scalar = declaredValue(field, item.values[path])
        if (scalar) result[group][name] = scalar
      } catch (cause) {
        throw Object.assign(cause, { itemId: item.itemId, path })
      }
    }
    return result
  })
  if (!draft.acceptanceText.trim()) throw Object.assign(new Error('请填写验收要求。'), { path: 'acceptanceText' })
  const payload = { schemaVersion: 'CONFIRMED_SCOPE_V1', workItems, acceptanceText: draft.acceptanceText.trim() }
  return clone(JSON.parse(scopeIdentity(payload)))
}
