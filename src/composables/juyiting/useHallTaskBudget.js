import { ref } from 'vue'
import { resolveRequestId } from '../useRequestRum.js'
import { isTaskQuote, recommendationTaskKey } from './hallAssigneeRecommendation.js'

// One authorized candidate set per intent. The server owns all prices, evidence and confirmation bindings.
export function useHallTaskBudget ({ api, getTask, identity, eligible, suspended = new Set(), refreshDetail }) {
  const budget = ref({ state: 'IDLE' })
  let intent, controller
  function clearBudget (nextTask) {
    const previous = budget.value
    intent = null
    controller?.abort()
    controller = null
    // A conflict read can advance the version before refreshDetail resolves.
    // Carry only the need for an explicit renewal, never the old prices or keys.
    budget.value = previous.state === 'REFRESHING' && nextTask?.id === previous.taskId && previous.scope === identity()
      ? { state: 'STALE', scope: previous.scope, taskId: nextTask.id, taskVersion: nextTask.taskVersion }
      : { state: 'IDLE' }
  }
  // A confirmed withdrawal outlives the response, even across a same-key retry.
  // Retire only this provider's price, keeping the rest of the batch intact.
  const retireQuote = agentId => budget.value.retired?.add(agentId)
  // Keep the candidate intent for explicit renewal, but never reuse the rejected batch.
  function rejectBudgetQuote (agentId, quote) {
    const batch = budget.value
    if (!quote || batch.state !== 'READY' || batch.quotesByAgentId.get(agentId) !== quote) return
    budget.value = { ...batch, state: 'REJECTED', quotesByAgentId: new Map() }
  }
  // A 404 names neither an inaccessible task nor a withdrawn candidate. Recheck the
  // whole list before offering a new intent; this never repeats the failed request.
  function candidatesRechecked (previous, rows) {
    if (previous !== budget.value || previous.state !== 'CHECK_CANDIDATES') return
    if (previous.idsKey === JSON.stringify(rows.map(row => row.agent.agentId).sort())) budget.value = { ...previous, state: 'RECHECKED' }
  }
  async function requestBudgets (task, eligibleIds, mode = 'select') {
    const roster = Array.isArray(eligibleIds) ? [...new Set(eligibleIds)].sort() : []
    if (!task || !roster.length || recommendationTaskKey(task) !== recommendationTaskKey(getTask()) || !roster.every(agentId => eligible(task, { agentId }))) {
      clearBudget(); return
    }
    task = { id: task.id, taskVersion: task.taskVersion }
    const scope = identity()
    const key = JSON.stringify([scope, task.id, task.taskVersion, roster])
    if (mode === 'select' && intent?.key === key) return
    const previous = budget.value
    if (mode === 'select' && previous.state === 'STALE' && previous.scope === scope &&
      previous.taskId === task.id && previous.taskVersion === task.taskVersion) {
      intent = { key }
      budget.value = { ...previous, idsKey: JSON.stringify(roster) }
      return
    }
    if (mode !== 'select' && (intent?.key !== key || controller)) return
    if (mode === 'refresh' && budget.value.state === 'REFRESH_FAILED') {
      const old = intent; budget.value = { ...budget.value, state: 'REFRESHING' }
      const loaded = await refreshDetail(task)
      if (old === intent) budget.value = { ...budget.value, state: loaded ? 'STALE' : 'REFRESH_FAILED' }
      return
    }
    if (!['select','retry','renew'].includes(mode)) return
    if (mode === 'retry' && budget.value.state !== 'ERROR') return
    if (mode === 'renew' && !['READY', 'STALE', 'REJECTED', 'RECHECKED'].includes(budget.value.state)) return
    if (mode !== 'retry') {
      // Keep the displayed roster stable for manual choices. Freeze only the
      // active subset for this request, including any same-key retry.
      const retired = new Set(roster.filter(id => suspended.has(id)))
      const ids = roster.filter(id => !retired.has(id))
      if (!ids.length) return
      clearBudget()
      intent = { key, ids, retired, requestId: resolveRequestId(), idempotencyKey: resolveRequestId() }
    }
    const { ids } = intent
    const original = intent, own = new AbortController()
    controller = own
    const current = () => intent === original && !own.signal.aborted && identity() === scope &&
      recommendationTaskKey(task) === recommendationTaskKey(getTask())
    const show = (state, quotesByAgentId = new Map()) => { budget.value = { state, scope, retired: original.retired, idsKey: JSON.stringify(roster), taskId: task.id, taskVersion: task.taskVersion, quotesByAgentId } }
    show('LOADING')
    try {
      const result = await api.create(`/tasks/${encodeURIComponent(task.id)}/quotes`, { expectedTaskVersion: task.taskVersion, agentIds: ids }, {
        autoLoading: false, signal: own.signal, headers: { 'Idempotency-Key': original.idempotencyKey, 'X-Request-Id': original.requestId }
      })
      if (!current()) return
      if (result?.taskId !== task.id || result.taskVersion !== task.taskVersion || !Number.isSafeInteger(result.observedAt) || result.observedAt < 0 ||
        !Array.isArray(result.quotes) || result.quotes.length !== ids.length) throw new Error('Invalid budget response')
      const remaining = new Set(ids), seenQuotes = new Set(), byId = new Map()
      let batch
      for (const quote of result.quotes) {
        if (!isTaskQuote(quote) || !remaining.delete(quote.agentId) || (batch && batch !== quote.recommendationId) ||
          (quote.quoteId && seenQuotes.has(quote.quoteId))) throw new Error('Invalid budget item')
        batch = quote.recommendationId
        if (quote.quoteId) seenQuotes.add(quote.quoteId)
        byId.set(quote.agentId, quote)
      }
      show('READY', byId)
    } catch (e) {
      if (!current()) return
      if (e?.status === 409) {
        show('REFRESHING')
        const loaded = await refreshDetail(task)
        if (current()) show(loaded ? 'STALE' : 'REFRESH_FAILED')
      } else if (e?.status === 404) show('CHECK_CANDIDATES')
      else show([401,403].includes(e?.status) ? 'INACCESSIBLE' : 'ERROR')
    } finally { if (controller === own) controller = null }
  }
  return { budget, requestBudgets, clearBudget, retireQuote, rejectBudgetQuote, candidatesRechecked }
}
