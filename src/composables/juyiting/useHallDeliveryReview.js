import { batchMatchesSelection } from './hallSelectedOutputs.js'
import { computed, getCurrentInstance, onBeforeUnmount, ref, unref, watch } from 'vue'
import { createApi } from '../useHttp.js'
import { batchDigest, freezeReviewIntent, freezeReviewValue, reviewId, validateContext, validateHistoryPage, validateReceipt, validReviewIntent } from './hallDeliveryReviewIntent.js'
const read = value => typeof value === 'function' ? value() : unref(value)
const browserStorage = () => { try { return globalThis.sessionStorage || globalThis.window?.sessionStorage || null } catch { return null } }
const keyFactory = () => { if (!globalThis.crypto?.randomUUID) throw new Error('无法生成验收标识，未提交。'); return `review-${globalThis.crypto.randomUUID()}` }

function sameTeamReview (next, intent) {
  const body = intent?.body
  return body?.schemaVersion === 2 && next?.schemaVersion === 3 && next.taskId === intent.taskId &&
    next.assignmentRevision === body.expectedAssignmentRevision && next.currentDelivery?.deliveryId === body.deliveryId &&
    next.planId === body.planId && next.allocationRevision === body.allocationRevision && next.allocationDigest === body.allocationDigest
}

async function matchesAcceptedTeamSubmission (next, intent) {
  if (!sameTeamReview(next, intent) || next.taskState !== 'COMPLETED' || next.pendingOperation) return false
  const batch = next.currentDelivery; const body = intent.body
  if (batch.state !== 'ACCEPTED' || BigInt(next.taskVersion) <= BigInt(body.expectedTaskVersion) ||
    BigInt(batch.deliveryVersion) !== BigInt(body.expectedDeliveryVersion) + 1n) return false
  // The accepted row has a new version, which is also part of the digest. Compare the
  // full authoritative manifest at the submitted version, not just the delivery ID.
  return await batchDigest(next.taskId, { ...batch, deliveryVersion: body.expectedDeliveryVersion }) === body.batchSha256
}

/** One instance per task projection in the page shell; reads and remounts never submit. */
export function useHallDeliveryReview ({ api = createApi('/agent'), taskId, identityScope, authorizationGeneration = 0, enabled = true, storage = browserStorage(), idempotencyKeyFactory = keyFactory } = {}) {
  const context = ref(null); const loading = ref(false); const error = ref(''); const dialogOpen = ref(false); const frozenContext = ref(null)
  const history = ref([]); const historyLoaded = ref(false); const historyLoading = ref(false)
  const historyError = ref(''); const historyHasMore = ref(false)
  let historyCursor = null; let historyEpoch = 0; let historyController = null
  const historyContext = computed(() => context.value ? { ...context.value,
    history: history.value.filter(batch => batch.deliveryId !== context.value.currentDelivery?.deliveryId) } : null)
  const resetHistory = () => {
    historyEpoch++; historyController?.abort(); historyController = null
    history.value = []; historyLoaded.value = false; historyLoading.value = false
    historyError.value = ''; historyHasMore.value = false; historyCursor = null
  }
  const operation = ref({ state: 'idle', busy: false, intent: null, receipt: null, message: '' })
  // A different tab may settle the batch without creating a receipt for our key.
  const acceptedSubmission = ref(null)
  const scope = computed(() => read(identityScope)); const task = computed(() => read(taskId))
  const slot = computed(() => read(enabled) && typeof scope.value === 'string' && scope.value && scope.value.length <= 1024 && reviewId(task.value)
    ? `cyf.hall.delivery-review.v1:${encodeURIComponent(scope.value)}:${task.value}` : '')
  let epoch = 0; let readEpoch = 0; let disposed = false
  const controllers = new Set()
  const controller = () => { const c = new AbortController(); controllers.add(c); return c }
  const current = (version, c) => !disposed && epoch === version && !c.signal.aborted
  const options = c => ({ autoLoading: false, needAuth: true, signal: c.signal, headers: { 'Team-Protocol': 'team-2' } })
  const failStorage = () => { throw new Error('无法可靠保存原验收操作，未发送请求；请检查浏览器存储。') }
  const persist = intent => {
    if (!storage || !slot.value) failStorage()
    const raw = JSON.stringify(intent); storage.setItem(slot.value, raw); if (storage.getItem(slot.value) !== raw) failStorage()
  }
  const recover = () => {
    if (!slot.value || !storage) return
    try {
      const raw = storage.getItem(slot.value); if (raw === null) return
      const intent = JSON.parse(raw)
      if (!validReviewIntent(intent, scope.value, task.value)) throw new Error('无法核对原验收记录，请保留记录并联系支持。')
      operation.value = { state: 'UNKNOWN', busy: false, intent: freezeReviewValue(intent), receipt: null, message: '有原验收操作，正在只读核对。' }
    } catch (cause) { operation.value = { state: 'recovery_error', busy: false, intent: null, receipt: null, message: cause.message || '无法读取原验收记录。' } }
  }
  const refresh = async () => {
    if (!slot.value || disposed) return null
    const version = epoch; const serial = ++readEpoch; const c = controller(); const id = task.value
    loading.value = true; error.value = ''
    try {
      const raw = await api.get(`/tasks/${encodeURIComponent(id)}/delivery-review-context`, {}, options(c))
      const next = validateContext(raw, id)
      for (const batch of [next.currentDelivery, ...next.history].filter(Boolean)) if (await batchDigest(id, batch) !== batch.batchSha256) throw new Error('成果批次摘要不一致，请重新核对。')
      const intent = operation.value.intent
      const accepted = await matchesAcceptedTeamSubmission(next, intent)
      if (!current(version, c) || serial !== readEpoch) return null
      acceptedSubmission.value = accepted ? intent.body : null
      const frozen = frozenContext.value
      if (frozen && JSON.stringify([frozen.taskVersion, frozen.assignmentRevision, frozen.planId, frozen.allocationRevision, frozen.allocationDigest, frozen.currentDelivery]) !== JSON.stringify([next.taskVersion, next.assignmentRevision, next.planId, next.allocationRevision, next.allocationDigest, next.currentDelivery])) {
        dialogOpen.value = false; frozenContext.value = null; error.value = '成果或事项已更新，请重新查看后再验收。'
      }
      if (!context.value || context.value.taskVersion !== next.taskVersion || context.value.schemaVersion !== next.schemaVersion) resetHistory()
      // Explicit v1 compatibility: its history was already included by the old endpoint.
      if (next.schemaVersion === 1) { history.value = next.history; historyLoaded.value = true; historyHasMore.value = false }
      context.value = next
      return next
    } catch (cause) {
      if (current(version, c) && serial === readEpoch) { acceptedSubmission.value = null; context.value = null; error.value = cause.message || '读取成果失败，请重新读取。' }
      return null
    } finally { controllers.delete(c); if (current(version, c) && serial === readEpoch) loading.value = false }
  }
  const loadHistory = async () => {
    if (!context.value || loading.value || historyLoading.value || (historyLoaded.value && !historyHasMore.value) || disposed) return false
    const version = epoch; const serial = historyEpoch; const c = controller(); historyController = c
    const id = task.value; const before = historyCursor
    historyLoading.value = true; historyError.value = ''
    try {
      const raw = await api.get(`/tasks/${encodeURIComponent(id)}/delivery-review-history`, before ? { beforeRevision: before } : {}, options(c))
      const page = validateHistoryPage(raw)
      if (before && page.nextCursor && BigInt(page.nextCursor) >= BigInt(before)) throw new Error('历史分页游标未前进，请重试。')
      for (const batch of page.items) if (await batchDigest(id, batch) !== batch.batchSha256) throw new Error('历史批次摘要不一致，请重试。')
      if (!current(version, c) || serial !== historyEpoch) return false
      history.value = [...new Map([...history.value, ...page.items].map(batch => [batch.deliveryId, batch])).values()]
      historyCursor = page.nextCursor; historyHasMore.value = page.hasMore; historyLoaded.value = true
      return true
    } catch (cause) {
      if (current(version, c) && serial === historyEpoch) historyError.value = cause.message || '历史交付读取失败，请重试当前页。'
      return false
    } finally {
      controllers.delete(c)
      if (current(version, c) && serial === historyEpoch) { historyLoading.value = false; historyController = null }
    }
  }
  const ensureHistory = () => historyLoaded.value ? Promise.resolve(true) : loadHistory()
  const apply = (raw, intent) => {
    const receipt = validateReceipt(raw, intent, operation.value.receipt)
    const next = freezeReviewValue({ ...intent, operationId: receipt.operationId, receiptVersion: receipt.stateVersion })
    persist(next)
    operation.value = { state: receipt.state, busy: true, intent: next, receipt, message: receipt.state === 'COMMITTED' ? '已确认验收。' : receipt.state === 'REJECTED' ? '原验收未通过，请重新核对事项。' : '原验收正在处理，可查询状态。' }
    if (receipt.state === 'COMMITTED') { dialogOpen.value = false; frozenContext.value = null }
    return receipt
  }
  const requestOriginal = async method => {
    const intent = operation.value.intent
    if (!slot.value || !intent || operation.value.busy || !validReviewIntent(intent, scope.value, task.value)) return null
    const version = epoch; const c = controller()
    operation.value = { ...operation.value, busy: true, message: method === 'POST' ? '正在提交原验收操作…' : '正在核对原验收状态…' }
    try {
      // Readback before *every* POST, including explicit resumption. No fresh key on uncertainty.
      if (method === 'POST') persist(intent)
      const url = `/tasks/${encodeURIComponent(intent.taskId)}/delivery-review-operations${method === 'GET' ? intent.operationId ? `/${encodeURIComponent(intent.operationId)}` : '/request' : ''}`
      const team = intent.body.schemaVersion === 2
      const headers = team ? { 'Team-Protocol': 'team-2' } : {}
      // Team lookups accept exactly one identifier: the operation ID or the original key.
      if (!team || method === 'POST' || !intent.operationId) headers['Idempotency-Key'] = intent.key
      const raw = await api.execute({ ...options(c), url, method, headers, ...(method === 'POST' ? { data: intent.body } : {}) })
      if (!current(version, c)) return null
      const receipt = apply(raw, intent)
      await refresh()
      return current(version, c) ? receipt : null
    } catch (cause) {
      if (current(version, c) && intent.body.schemaVersion === 2) {
        // A lookup can fail after settlement elsewhere or while reconnecting. The
        // latest business state and the receipt for this key are independent.
        await refresh()
        if (!current(version, c)) return null
        const receipt = operation.value.receipt
        if (receipt && ['COMMITTED', 'REJECTED'].includes(receipt.state)) {
          const message = receipt.state === 'COMMITTED' ? '原验收已确认，本次查询失败。' : '原验收未通过，本次查询失败。'
          operation.value = { ...operation.value, state: receipt.state, message }
          return null
        }
      }
      if (current(version, c)) operation.value = { ...operation.value, state: 'UNKNOWN', message: intent.body.schemaVersion === 2 ? '请查询原验收结果，不要重复提交。' : cause.message || '尚未确认结果；请查询结果，不要重复创建。' }
      return null
    } finally { controllers.delete(c); if (current(version, c)) operation.value = { ...operation.value, busy: false } }
  }
  const checkOriginal = () => requestOriginal('GET')
  const canResumeOriginal = computed(() => {
    const { intent, state } = operation.value
    if (!intent || !['UNKNOWN', 'PROCESSING'].includes(state)) return false
    if (intent.body.schemaVersion !== 2) return true
    const next = context.value; const batch = next?.currentDelivery; const body = intent.body
    return !loading.value && sameTeamReview(next, intent) && next.taskState === 'REVIEWING' &&
      next.taskVersion === body.expectedTaskVersion && batch.allowedActions.includes('ACCEPT') &&
      batch.deliveryVersion === body.expectedDeliveryVersion && batch.batchSha256 === body.batchSha256
  })
  const recoveryMessage = computed(() => {
    const op = operation.value
    if (op.state === 'UNKNOWN' && !op.busy && op.intent?.body === acceptedSubmission.value) {
      return '这批成果已验收，无需再次提交。本页的操作回执尚未查到。'
    }
    return op.message
  })
  const resumeOriginal = async () => {
    const { intent, busy } = operation.value
    if (busy || !canResumeOriginal.value) return null
    if (intent.body.schemaVersion === 2) {
      const fresh = await refresh()
      if (!fresh || operation.value.intent !== intent || !canResumeOriginal.value) return null
    }
    return requestOriginal('POST')
  }
  const openConfirmation = async expected => {
    if (operation.value.busy || operation.value.intent || operation.value.state === 'recovery_error') { if (operation.value.intent) await checkOriginal(); return false }
    const version = epoch; const next = await refresh()
    if (version !== epoch || !next?.currentDelivery?.allowedActions.includes('ACCEPT')) return false
    if (expected?.team) {
      const s = expected.team, batch = next.currentDelivery
      if (next.schemaVersion !== 3 || s.taskId !== next.taskId || s.taskVersion !== next.taskVersion || s.planId !== next.planId ||
        s.assignmentRevision !== next.assignmentRevision || s.allocationRevision !== next.allocationRevision || !s.allowedActions.includes('ACCEPT') ||
        !s.deliveryRef || ['deliveryId', 'deliveryVersion', 'batchSha256'].some(key => s.deliveryRef[key] !== batch[key])) return false
    } else if (expected && ((expected.assignmentRevision != null && next.assignmentRevision !== expected.assignmentRevision) || next.currentDelivery.deliveryId !== expected.deliveryId || !batchMatchesSelection(next.currentDelivery, expected.selectedOutputs))) {
      error.value = '当前交付与选定成果不一致，未提交验收。'; return false
    }
    frozenContext.value = next; dialogOpen.value = true; return true
  }
  const confirmAcceptance = async () => {
    if (!dialogOpen.value || !frozenContext.value || operation.value.busy || operation.value.intent || loading.value || error.value) return null
    try {
      // The displayed frozen set, not a newly read batch, is the user's explicit decision.
      const intent = freezeReviewIntent(frozenContext.value, scope.value, idempotencyKeyFactory())
      persist(intent)
      operation.value = { state: 'UNKNOWN', busy: false, intent, receipt: null, message: '' }
      return await requestOriginal('POST')
    } catch (cause) { error.value = cause.message || '无法保存原操作，未提交。'; return null }
  }
  const settleOriginal = async () => {
    const intent = operation.value.intent; const receipt = operation.value.receipt
    if (!intent || !receipt || !['COMMITTED', 'REJECTED'].includes(receipt.state) || operation.value.busy) return false
    const version = epoch; const next = await refresh()
    if (version !== epoch || !next || BigInt(next.taskVersion) < BigInt(receipt.taskVersion)) return false
    if (receipt.state === 'COMMITTED' && (next.taskState !== 'COMPLETED' || next.currentDelivery?.deliveryId !== receipt.deliveryId || next.currentDelivery?.state !== 'ACCEPTED')) return false
    try {
      const saved = JSON.parse(storage.getItem(slot.value))
      if (!validReviewIntent(saved, scope.value, task.value) || JSON.stringify(saved) !== JSON.stringify(intent)) failStorage()
      storage.removeItem(slot.value)
      if (storage.getItem(slot.value) !== null) failStorage()
      operation.value = { ...operation.value, intent: null }
      return true
    } catch (cause) { error.value = cause.message || '原验收恢复记录未能清理，请保留并核对。'; return false }
  }
  const close = () => { if (operation.value.busy) return; dialogOpen.value = false; frozenContext.value = null }
  const reset = () => {
    epoch++; readEpoch++; for (const c of controllers) c.abort(); controllers.clear()
    resetHistory()
    acceptedSubmission.value = null; context.value = null; error.value = ''; loading.value = false; dialogOpen.value = false; frozenContext.value = null
    operation.value = { state: 'idle', busy: false, intent: null, receipt: null, message: '' }
    if (slot.value && !disposed) { recover(); void refresh(); if (operation.value.intent) void checkOriginal() }
  }
  const stopWatching = watch(() => [slot.value, read(authorizationGeneration)], reset, { immediate: true, flush: 'sync' })
  const dispose = () => { disposed = true; stopWatching(); reset() }
  if (getCurrentInstance()) onBeforeUnmount(dispose)
  const canReview = computed(() => context.value?.currentDelivery?.allowedActions.includes('ACCEPT') && !loading.value && !error.value &&
    !operation.value.intent && operation.value.state !== 'recovery_error')
  // Hide recovery controls only after the same operation's authoritative batch is confirmed.
  // Keep the durable intent for safe reload/readback; UNKNOWN never becomes success here.
  const recoveryNeeded = computed(() => {
    const op = operation.value; const next = context.value; const receipt = op.receipt
    if (!op.intent) return op.state === 'recovery_error'
    return !(op.state === 'COMMITTED' && receipt?.state === 'COMMITTED' && next?.taskId === op.intent.taskId &&
      next.taskState === 'COMPLETED' && BigInt(next.taskVersion) >= BigInt(receipt.taskVersion) &&
      next.currentDelivery?.deliveryId === receipt.deliveryId && next.currentDelivery?.state === 'ACCEPTED' &&
      BigInt(next.currentDelivery.deliveryVersion) >= BigInt(receipt.deliveryVersion))
  })
  return { recoveryNeeded, recoveryMessage, canResumeOriginal, context, historyContext, historyLoaded, historyLoading, historyError, historyHasMore, loadHistory, ensureHistory, loading, error, dialogOpen, frozenContext, operation, canReview, refresh, openConfirmation, confirmAcceptance, checkOriginal, resumeOriginal, settleOriginal, close, dispose }
}
