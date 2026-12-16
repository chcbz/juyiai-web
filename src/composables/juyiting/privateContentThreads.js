import { exactHallConversationId } from './hallConversationHistory.js'

// Navigation hints only. Never persist titles, prompts, attachments or credentials.
// Mutable objects follow their stable id; immutable excerpts include their version.
const token = value => typeof value === 'string' && /^[\w.-]{1,128}$/.test(value)
export function contentKey (subject) {
  if (!token(subject?.kind) || !token(subject.id) || (subject.version != null && !token(subject.version))) return ''
  return JSON.stringify([subject.kind, subject.id, subject.version || null])
}
export function parseContentKey (key) {
  try {
    const [kind, id, version] = JSON.parse(key)
    const value = { kind, id, version }
    return contentKey(value) === key ? value : null
  } catch { return null }
}
export function privateContentThreads (owner, storage = () => globalThis.localStorage) {
  const name = 'juyi:discussion:v1:' + JSON.stringify(owner)
  let rows = [], volatile = false
  function read () {
    if (volatile || !owner) return rows
    try {
      const store = storage()
      if (!store) { volatile = true; return rows }
      const data = JSON.parse(store.getItem(name) || '[]')
      rows = data.slice(-256).filter(r => Array.isArray(r) && r.length === 3 && typeof r[0] === 'string' &&
        parseContentKey(r[1]) && typeof r[2] === 'string' && exactHallConversationId(r[2]))
    } catch { volatile = true }
    return rows
  }
  function update (keep, append) {
    rows = read().filter(keep)
    if (append) rows.push(append)
    rows = rows.slice(-256)
    try { if (!volatile && owner) storage()?.setItem(name, JSON.stringify(rows)) } catch { volatile = true }
  }
  return {
    collaborator: key => read().findLast(r => r[1] === key)?.[0],
    find: (agent, key) => read().findLast(r => r[0] === agent && r[1] === key)?.[2],
    key: (agent, thread) => read().findLast(r => r[0] === agent && r[2] === thread)?.[1] || '',
    remember (agent, key, thread) {
      if (agent && parseContentKey(key) && typeof thread === 'string' && exactHallConversationId(thread)) {
        update(r => r[2] !== thread, [agent, key, thread])
      }
    },
    remove: thread => update(r => r[2] !== thread),
    revoke: agent => update(r => r[0] !== agent)
  }
}
