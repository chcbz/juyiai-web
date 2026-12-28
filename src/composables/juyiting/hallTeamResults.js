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
