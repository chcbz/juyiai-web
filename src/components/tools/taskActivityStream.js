// Read-only presentation channel. Each event is a full snapshot of the current order;
// reconnect starts with a fresh snapshot, without consulting the business catalog.
import { decodeMessage } from '../../utils/messageEnvelope.js'
import { fetchHallConversationEvents } from '../../utils/authenticatedSse.js'

export async function readTaskActivity({ apiStore, taskId, code, signal, onSnapshot, open = fetchHallConversationEvents }) {
  const url = `${import.meta.env?.VITE_API_BASE_URL || ''}/agent/tool-orders/${encodeURIComponent(code)}/${encodeURIComponent(taskId)}/events`
  const response = await open({ apiStore, url, signal, headers: { Accept: 'text/event-stream' } })
  if (!response?.ok || !response.body) {
    await response?.body?.cancel()
    throw Object.assign(new Error('无法订阅事项动态'), { status: response?.status ?? 401 })
  }
  const requestId = response.headers.get('X-Request-Id')
  const reader = response.body.getReader(), decoder = new TextDecoder()
  let pending = '', event = '', id = '', data = [], size = 0, revision = -1n
  const line = value => {
    if (value === '') {
      if (data.length) {
        const frame = decodeMessage(data.join('\n')), x = frame.data
        if (event !== 'task.activity' || frame.messageType !== event || frame.requestId !== requestId || frame.messageId !== id ||
            x?.taskId !== taskId || typeof x.revision !== 'string' || !/^(0|[1-9]\d{0,18})$/.test(x.revision) || typeof x.phase !== 'string' ||
            (x.reply != null && typeof x.reply !== 'string')) throw Error('事项动态来源或格式不匹配')
        const next = BigInt(x.revision)
        if (next > revision && !signal.aborted) { revision = next; onSnapshot(x) }
      }
      event = ''; id = ''; data = []; size = 0
      return
    }
    if (value.startsWith(':')) return
    size += value.length
    if (size > 32768) throw Error('事项动态过大')
    const sep = value.indexOf(':'), field = sep < 0 ? value : value.slice(0,sep), text = sep < 0 ? '' : value.slice(sep + 1).replace(/^ /,'')
    if (field === 'data') data.push(text)
    if (field === 'event') event = text
    if (field === 'id') id = text
  }
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read(); if (done) break
      pending += decoder.decode(value, { stream: true }); let at
      while ((at = pending.indexOf('\n')) !== -1) { line(pending.slice(0, at).replace(/\r$/, '')); pending = pending.slice(at + 1) }
      if (pending.length > 32768) throw Error('事项动态行过长')
    }
  } finally { try { await reader.cancel() } finally { reader.releaseLock() } }
}
