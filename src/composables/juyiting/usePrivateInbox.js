import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { exactHallConversationId } from './hallConversationHistory.js'

const positive = s => typeof s === 'string' && Boolean(exactHallConversationId(s))
const label = n => n > 99n ? '99+' : n ? String(n) : ''
export function parsePrivateInbox (data, agents) {
  if (!Array.isArray(data?.pins) || !Array.isArray(data.threads)) throw Error('invalid inbox')
  const allowed = new Set(agents.map(a => a.agentId))
  const pins = new Map(), counts = new Map(), threads = new Map()
  let total = 0n
  for (const p of data.pins) {
    if (!allowed.has(p.agentId)) continue
    if (pins.has(p.agentId) || typeof p.pinned !== 'boolean' || !(p.revision === '0' || positive(p.revision))) throw Error('invalid pin')
    pins.set(p.agentId, p)
  }
  for (const t of data.threads) {
    if (!allowed.has(t.agentId)) continue
    if (threads.has(t.conversationId) || typeof t.title !== 'string' ||
      ![t.conversationId, t.generation, t.throughSequence, t.messageId, t.unreadCount].every(positive) ||
      BigInt(t.unreadCount) > BigInt(t.throughSequence)) throw Error('invalid reply')
    threads.set(t.conversationId, t)
    total += BigInt(t.unreadCount)
    counts.set(t.agentId, (counts.get(t.agentId) || 0n) + BigInt(t.unreadCount))
  }
  return { pins, threads, counts, total: label(total) }
}

// The server binds the final persisted message to one position in one generation.
export function privateTailVisible (root, messageId) {
  if (!root?.isConnected || document.visibilityState !== 'visible' || !document.hasFocus()) return false
  const box = root.querySelector('.hall-messages')
  if (!box || !box.clientHeight || box.scrollHeight - box.scrollTop - box.clientHeight > 2) return false
  const row = [...box.querySelectorAll('[data-history-row]')].find(el => el.dataset.historyRow === messageId)
  if (!row || !row.offsetHeight) return false
  const r = row.getBoundingClientRect(), b = box.getBoundingClientRect()
  const y = Math.min(r.bottom, b.bottom, window.innerHeight) - 1
  return y > Math.max(r.top, b.top, 0) && row.contains(document.elementFromPoint((r.left + r.right) / 2, y))
}

export function usePrivateInbox ({ services, agents, ready, open, listing, identity, current, chat, dialog, active, pins }) {
  const api = services.chatApi
  const draftEnabled = ref(false)
  const data = shallowRef(null), enabled = ref(false), syncing = ref(false), stale = ref(false)
  const total = computed(() => data.value?.total || '')
  const count = id => label(data.value?.counts.get(id))
  const threads = id => [...(data.value?.threads.values() || [])].filter(t => t.agentId === id)
  const scope = () => JSON.stringify([identity.value, services.apiStore.authorizationGeneration])
  let generation = 0, attempt = 0, mounted = false, supported, reading, frame, timer, controller
  const valid = (epoch, key) => mounted && ready.value && generation === epoch && key === scope()
  const options = () => ({ signal: controller.signal, autoLoading: false })
  async function refresh () {
    if (!mounted || !ready.value || !agents.value.length || supported === false || document.hidden) return
    const epoch = generation, key = scope(), ticket = ++attempt
    const live = () => valid(epoch, key) && ticket === attempt
    try {
      if (supported === undefined) {
        const result = await api.get('/capabilities', {}, options())
        if (!live()) return
        draftEnabled.value = result?.privateDraft === true
        supported = result?.privateInbox === true
        enabled.value = supported
      }
      if (!supported) return
      const result = await api.get('/private/inbox', {}, options())
      if (!live()) return
      const next = parsePrivateInbox(result, agents.value)
      pins.clear()
      for (const p of next.pins.values()) if (p.pinned) pins.add(p.agentId)
      data.value = next
      stale.value = false
      schedule()
    } catch {
      if (live() && supported) stale.value = true
    }
  }
  async function togglePin (id) {
    if (supported === undefined && !document.hidden) { services.showToast('正在核对置顶状态，请稍后重试。'); return refresh() }
    if (!enabled.value) return pins.has(id) ? pins.delete(id) : pins.add(id)
    if (syncing.value || !data.value || stale.value) return refresh()
    const epoch = generation, key = scope()
    syncing.value = true
    try {
      await api.post('/private/pin', { agentId: id, pinned: !pins.has(id), expectedRevision: data.value.pins.get(id)?.revision || '0' }, options())
    } catch {
      if (valid(epoch, key)) services.showToast('置顶未确认，正在重新读取。')
    } finally {
      if (valid(epoch, key)) { await refresh(); if (valid(epoch, key)) syncing.value = false }
    }
  }
  async function confirmVisible () {
    const t = data.value?.threads.get(chat.conversationId)
    if (reading || stale.value || !active.value || !t || t.agentId !== current.value?.agentId || !privateTailVisible(dialog.value, t.messageId)) return
    const epoch = generation, key = scope()
    reading = t
    try {
      const { conversationId, generation: g, throughSequence } = t
      const receipt = await api.post('/private/read', { conversationId, generation: g, throughSequence }, options())
      if (!valid(epoch, key)) return
      if (receipt?.conversationId !== conversationId || receipt.generation !== g || !positive(receipt.readSequence) ||
        BigInt(receipt.readSequence) < BigInt(throughSequence)) throw Error('invalid acknowledgement')
      await refresh()
    } catch {
      if (valid(epoch, key)) stale.value = true
    } finally { if (reading === t) reading = null }
  }
  function schedule () {
    if (!mounted || !data.value || frame || !active.value || !window.requestAnimationFrame) return
    frame = window.requestAnimationFrame(() => { frame = null; confirmVisible() })
  }
  function reset () {
    generation++; controller?.abort(); controller = new AbortController()
    if (enabled.value) pins.clear()
    draftEnabled.value = false
    supported = undefined; enabled.value = syncing.value = stale.value = false; data.value = reading = null
    refresh()
  }
  watch([agents, ready, scope], reset, { flush: 'sync' })
  watch([open, listing], () => { if (open.value) refresh() })
  watch([active, () => chat.conversationId, () => chat.messageWindows], schedule, { flush: 'post' })
  watch(() => chat.messages?.at(-1)?.localId, () => {
    if (!enabled.value) return
    clearTimeout(timer); timer = setTimeout(refresh, 200)
  })
  onMounted(() => {
    mounted = true; reset()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    dialog.value?.addEventListener('scroll', schedule, true)
  })
  onBeforeUnmount(() => {
    mounted = false; controller?.abort(); clearTimeout(timer)
    if (frame) window.cancelAnimationFrame(frame)
    window.removeEventListener('focus', refresh)
    document.removeEventListener('visibilitychange', refresh)
    dialog.value?.removeEventListener('scroll', schedule, true)
  })
  return { total, count, threads, enabled, draftEnabled, syncing, stale, refresh, togglePin }
}
