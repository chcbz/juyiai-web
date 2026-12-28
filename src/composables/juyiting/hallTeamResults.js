const validText = value => typeof value === 'string' && value.trim().length > 0
const validSegment = value => validText(value) && value !== '.' && value !== '..'
const invalid = () => { throw new Error('正式成果未通过核对。') }
const matches = (item, expected) => item.artifactVersion === expected.artifactVersion &&
  item.purpose === expected.purpose && item.contentHash === expected.contentHash

// Progress has only a deliveryRef. Acceptance additionally requires a bijection
// with the RESULT rows of the already digest-checked, frozen review batch.
export async function readTeamResults (api, { taskId, deliveryId, expected }, signal) {
  if (!validSegment(taskId) || !validSegment(deliveryId)) invalid()
  const data = await api.execute({
    url: `/tasks/${encodeURIComponent(taskId)}/team/deliveries/${encodeURIComponent(deliveryId)}/results`,
    method: 'GET', headers: { 'Team-Protocol': 'team-2' }, needAuth: true, autoLoading: false, signal
  })
  if (signal.aborted || data?.schema !== 'team-2' || data.taskId !== taskId || data.deliveryId !== deliveryId ||
    !Array.isArray(data.items) || !data.items.length || data.items.length > 100) invalid()
  const byId = new Map()
  for (const item of data.items) {
    if (!validText(item?.artifactId) || byId.has(item.artifactId) || item.artifactVersion !== '1' ||
      !validText(item.purpose) || item.purpose.trim().toLowerCase() === 'manifest' ||
      (item.displayRole !== undefined && item.displayRole !== 'RESULT') ||
      typeof item.contentHash !== 'string' || !/^[0-9a-f]{64}$/.test(item.contentHash) ||
      !validText(item.text) || item.text.length > 32768) invalid()
    byId.set(item.artifactId, item)
  }
  let rows = data.items
  if (expected !== undefined) {
    if (!Array.isArray(expected) || expected.length !== byId.size) invalid()
    rows = expected.map(row => {
      const item = byId.get(row.artifactId)
      if (!item || !matches(item, row)) invalid()
      byId.delete(row.artifactId)
      return item
    })
  }
  const encoder = new TextEncoder()
  return Promise.all(rows.map(async ({ artifactId, purpose, text, contentHash }) => {
    const bytes = encoder.encode(text)
    if (bytes.length > 32768) invalid()
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
    if (signal.aborted || hash !== contentHash) invalid()
    return { artifactId, purpose, text }
  }))
}

const purposeNames = new Map([
  ['faq', '常见问题'], ['shots', '分镜脚本'], ['social', '社群文案'],
  ['notice', '通知正文'], ['basis', '依据']
])

const shotFields = new Set(['startMs', 'endMs', 'visual', 'caption'])
const unreadable = /(?![\t\n\r])[\p{Cc}\p{Cs}\p{Bidi_Control}]/u
const readable = value => typeof value === 'string' &&
  /[^\s\p{Default_Ignorable_Code_Point}]/u.test(value) && !unreadable.test(value)

function seconds (ms) {
  // Split decimal digits so even large safe integers retain exact milliseconds.
  const digits = String(ms).padStart(4, '0')
  const fraction = digits.slice(-3).replace(/0+$/, '')
  return digits.slice(0, -3) + (fraction ? `.${fraction}` : '')
}

function shotPreview (text) {
  let rows
  try { rows = JSON.parse(text) } catch { return null }
  if (!Array.isArray(rows) || !rows.length) return null

  // JSON.parse folds duplicate keys and can round numeric literals. Count all
  // members outside strings (including escaped keys) and require integer syntax.
  const structure = text.replace(/"(?:[^"\\]|\\.)*"/g, '')
  if (/[-.eE]/.test(structure) || structure.split(':').length - 1 !== rows.length * shotFields.size) return null

  const shots = []
  let cursor = 0
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return null
    const keys = Object.keys(row)
    if (keys.length !== shotFields.size || !keys.every(key => shotFields.has(key))) return null
    const { startMs, endMs, visual, caption } = row
    if (startMs !== cursor || !Number.isSafeInteger(endMs) || endMs <= startMs ||
      !readable(visual) || !readable(caption)) return null
    shots.push({ range: `${seconds(startMs)}–${seconds(endMs)} 秒`, visual, caption })
    cursor = endMs
  }
  return shots
}

export function presentTeamResult (item) {
  return {
    ...item,
    label: purposeNames.get(item.purpose) ?? item.purpose,
    shots: item.purpose === 'shots' ? shotPreview(item.text) : null
  }
}
