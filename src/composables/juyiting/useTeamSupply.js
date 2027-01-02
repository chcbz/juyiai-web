import { computed, ref, shallowRef, watch } from 'vue'
import { exactPointAndStartId, exactPointAndStartScope, pointAndStartLong } from './hallPointAndStartIntent.js'

const slots = new Map([
  ['notice:1', ['base', 'change']],
  ['campaign:1', ['copy', 'story']],
  ['campaign-trio:1', ['copy', 'story', 'faq']]
])
const keys = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field))
const approval = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(id)
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const revision = value => pointAndStartLong(value, true) && value !== '9223372036854775807'
const rank = value => Number.isInteger(value) && value >= 0 && value <= 1000000
const termFields = ['agentId', 'approvalId', 'approvalDigest', 'template', 'slot', 'feeRevision', 'grossWen', 'feeBps',
  'feeWen', 'netWen', 'validUntilMs', 'capabilityUntilMs', 'canRecruit', 'qualityScore', 'queueDepth', 'accepted', 'withdrawOnly', 'revision']

function validTerms (item, agentId) {
  if (!keys(item, termFields) || item.agentId !== agentId || !approval(item.approvalId) || !digest(item.approvalDigest) ||
    !slots.get(item.template)?.includes(item.slot) || !revision(item.revision) || !rank(item.qualityScore) || !rank(item.queueDepth) ||
    typeof item.accepted !== 'boolean' || typeof item.canRecruit !== 'boolean' || typeof item.withdrawOnly !== 'boolean' ||
    (item.withdrawOnly && !item.accepted) || (item.accepted && item.revision === '0') ||
    !pointAndStartLong(item.validUntilMs) || !pointAndStartLong(item.capabilityUntilMs) ||
    Number(item.validUntilMs) > Number(item.capabilityUntilMs) || Number(item.capabilityUntilMs) > 8640000000000000 ||
    !exactPointAndStartId(item.feeRevision) || !Number.isInteger(item.feeBps) || item.feeBps < 0 || item.feeBps >= 10000 ||
    !pointAndStartLong(item.grossWen) || !pointAndStartLong(item.feeWen, true) || !pointAndStartLong(item.netWen)) return false
  const gross = BigInt(item.grossWen), fee = BigInt(item.feeWen)
  return gross === fee + BigInt(item.netWen) && fee === gross * BigInt(item.feeBps) / 10000n
}

export function teamSupplyItems (raw, agentId) {
  if (!keys(raw, ['agentId', 'items']) || raw.agentId !== agentId || !Array.isArray(raw.items) || raw.items.length > 32) return null
  const seen = new Set()
  for (const item of raw.items) {
    if (!validTerms(item, agentId) || seen.has(item.approvalDigest)) return null
    // An old, withdrawable snapshot can have the same approvalId as the new terms.
    seen.add(item.approvalDigest)
  }
  return Object.freeze(raw.items.map(item => Object.freeze({ ...item })))
}

// A legacy server can return the ordinary offer list for this GET. Never interpret that as zero credits.
function recentEarnings (raw, agentId) {
  const rows = raw?.recentEarnings
  if (raw?.agentId !== agentId || !Array.isArray(rows) || rows.length > 5) return null
  if (!rows.every(row => row?.status === 'POSTED' && Number.isSafeInteger(row.postedAt) &&
    row.postedAt >= 0 && row.postedAt <= 8640000000000000 && row.net?.currency === 'WEN' &&
    pointAndStartLong(row.net.amountMinor))) return null
  return rows.map(row => ({ postedAt: row.postedAt, netWen: row.net.amountMinor }))
}

function randomKey () {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}
const validIntent = (item, target) => keys(item, ['target', 'approvalId', 'key', 'body']) && item.target === target &&
  approval(item.approvalId) && typeof item.key === 'string' && /^[a-f0-9]{32}$/.test(item.key) &&
  keys(item.body, ['accepted', 'expectedRevision', 'approvalDigest']) && typeof item.body.accepted === 'boolean' &&
  revision(item.body.expectedRevision) && digest(item.body.approvalDigest)
const matches = (receipt, agentId, intent) => keys(receipt, ['agentId', 'approvalId', 'approvalDigest', 'revision', 'accepted']) &&
  receipt.agentId === agentId && receipt.approvalId === intent.approvalId && receipt.approvalDigest === intent.body.approvalDigest &&
  receipt.accepted === intent.body.accepted && receipt.revision === String(BigInt(intent.body.expectedRevision) + 1n)

function rejectionMessage (cause, accepting) {
  if (cause.status === 409) {
    if (accepting && cause.code === 'NOT_ELIGIBLE') return '暂不能确认岗位。请核对好汉的在线状态、团队执行能力和接单资格，再刷新岗位。'
    if (cause.code === 'PLAN_STALE') return '岗位条件可能已变化，请刷新岗位后重新核对。'
  }
  return '未能修改岗位，请刷新后重新核对接单条件和资格。'
}

// A missing receipt can also mean the PUT never left the browser. Only show the
// original action if the server still offers exactly what the owner reviewed.
const canResume = (row, intent) => row.approvalId === intent.approvalId && row.approvalDigest === intent.body.approvalDigest &&
  row.revision === intent.body.expectedRevision && row.accepted !== intent.body.accepted &&
  (row.accepted || (!row.withdrawOnly && Number(row.validUntilMs) > Date.now()))

// The auth generation fences observation, not durable recovery after a fresh login.
// Some roster projections omit bindingId; the server also pins binding in the digest and checks it on receipt reads.
export function useTeamSupply ({ api, getAgent, identityScope, authorizationGeneration, enabled, storage }) {
  const items = shallowRef([]), receipt = shallowRef(null), status = ref('IDLE'), error = ref('')
  const target = computed(() => {
    if (!enabled()) return ''
    const agent = getAgent(), scope = identityScope(), binding = agent?.bindingId
    if (!exactPointAndStartScope(scope) || scope.split('\u0000').length !== 3 || agent?.boundToMe !== true ||
      agent.canOperate !== true || agent.systemAgent || typeof agent.agentId !== 'string' || !/^agt_[a-f0-9]{32}$/.test(agent.agentId) ||
      (binding != null && !exactPointAndStartId(binding) && !(Number.isSafeInteger(binding) && binding > 0))) return ''
    return JSON.stringify([scope, agent.agentId, binding == null ? null : String(binding)])
  })
  const visible = computed(() => Boolean(target.value) && status.value !== 'IDLE')
  const busy = computed(() => ['LOADING', 'SAVING', 'CHECKING'].includes(status.value))
  let controller, retryRecord, disposed = false

  // Earnings are not part of an offer or its durable confirmation intent.
  const earnings = shallowRef(null)
  let earningsController
  function closeEarnings () {
    earningsController?.abort()
    earnings.value = null
  }
  async function readEarnings () {
    if (disposed || !target.value || earnings.value?.status === 'LOADING') return
    const agentId = getAgent().agentId
    earningsController = new AbortController()
    const { signal } = earningsController
    earnings.value = { status: 'LOADING' }
    try {
      const raw = await api.get(`/${agentId}/team-supply`, undefined, {
        needAuth: true, autoLoading: false, strictJsonIntegers: true, rum: false, signal,
        headers: { 'Team-Supply-View': 'recent-earnings' }
      })
      if (signal.aborted) return
      const rows = recentEarnings(raw, agentId)
      earnings.value = rows ? { status: 'READY', rows } : { status: 'ERROR' }
    } catch {
      if (!signal.aborted) earnings.value = { status: 'ERROR' }
    }
  }

  async function run (item) {
    const owner = target.value, generation = authorizationGeneration()
    if (disposed || !owner || busy.value) return false
    const retry = item && status.value === 'RETRYABLE'
    if (item && ((!retry && status.value !== 'READY') || !items.value.includes(item) ||
      (!item.accepted && (item.withdrawOnly || Number(item.validUntilMs) <= Date.now())))) return false
    const agentId = getAgent().agentId, path = `/${agentId}/team-supply`
    const slot = `cyf.juyiting.team-supply.v1:${encodeURIComponent(owner)}`
    controller = new AbortController()
    const signal = controller.signal
    const current = () => !disposed && !signal.aborted && owner === target.value && generation === authorizationGeneration()
    const options = { needAuth: true, autoLoading: false, strictJsonIntegers: true, rum: false, signal }
    status.value = item ? 'SAVING' : 'LOADING'
    items.value = []; receipt.value = null; error.value = ''
    let original, problem = '无法核对本地操作记录，请检查浏览器存储后重试。'
    // A missing receipt is inconclusive. Only a denied offer list invalidates the open ledger.
    async function loadTerms () {
      try { return await api.get(path, undefined, options) } catch (cause) {
        if (current() && [401, 403, 404].includes(cause?.status)) {
          closeEarnings()
          problem = '当前好汉暂未开放团队接单，或你无权查看。'
        }
        throw cause
      }
    }
    try {
      const saved = storage.getItem(slot)
      if (retry && (!saved || saved !== retryRecord)) throw new Error()
      retryRecord = null
      if (saved !== null) {
        const parsed = JSON.parse(saved)
        if (!validIntent(parsed, owner)) throw new Error()
        original = parsed
      } else if (item) {
        const body = { accepted: !item.accepted, expectedRevision: item.revision, approvalDigest: item.approvalDigest }
        const intent = { target: owner, approvalId: item.approvalId, key: randomKey(), body }
        storage.setItem(slot, JSON.stringify(intent))
        if (storage.getItem(slot) !== JSON.stringify(intent)) throw new Error()
        original = intent
      }
      if (original) {
        const url = `${path}/${original.approvalId}`
        const keyed = { ...options, headers: { 'Idempotency-Key': original.key } }
        const clear = () => {
          if (storage.getItem(slot) !== JSON.stringify(original)) throw new Error()
          storage.removeItem(slot)
          if (storage.getItem(slot) !== null) throw new Error()
          original = null
        }
        let result
        if (saved !== null && !retry) {
          status.value = 'CHECKING'
          try { result = await api.get(`${url}/request`, undefined, keyed) } catch (cause) {
            if (!current() || cause?.status !== 404 || cause.failureClass === 'protocol') throw cause
            const raw = await loadTerms()
            if (!current()) return false
            const row = teamSupplyItems(raw, agentId)?.find(entry => canResume(entry, original))
            if (!row || storage.getItem(slot) !== saved) throw cause
            retryRecord = saved
            items.value = Object.freeze([row])
            status.value = 'RETRYABLE'
            return false
          }
        } else {
          if (retry && !canResume(item, original)) throw new Error()
          try { result = await api.put(url, { ...original.body }, keyed) } catch (cause) {
            // Only the initial PUT can be definitively rejected. A receipt 404 is inconclusive.
            if (!retry && current() && cause?.failureClass !== 'protocol' && [400, 401, 403, 404, 409, 422].includes(cause?.status)) {
              problem = rejectionMessage(cause, original.body.accepted)
              clear()
            }
            throw cause
          }
        }
        if (!current()) return false
        if (!matches(result, agentId, original)) throw new Error()
        clear()
        receipt.value = Object.freeze({ ...result })
      }
      status.value = 'LOADING'
      problem = '暂时无法核对当前岗位，请刷新重试。'
      const raw = await loadTerms()
      if (!current()) return false
      const list = teamSupplyItems(raw, agentId)
      if (!list) throw new Error()
      items.value = list
      status.value = 'READY'
      return true
    } catch {
      if (current()) {
        status.value = original ? 'UNKNOWN' : 'UNAVAILABLE'
        error.value = original ? '原操作结果尚未确认。请查询原操作，暂不能另行修改；仍查不到请联系支持。' : problem
      }
      return false
    }
  }
  const reset = () => {
    controller?.abort()
    closeEarnings()
    retryRecord = null
    status.value = 'IDLE'; items.value = []; receipt.value = null; error.value = ''
  }
  const refresh = () => run()
  const stop = watch([target, authorizationGeneration], () => {
    reset()
    if (target.value) void refresh()
  }, { immediate: true, flush: 'sync' })
  return Object.freeze({
    visible, busy, status, items, receipt, error, refresh,
    earnings, readEarnings, closeEarnings,
    submit: item => item && run(item),
    dispose: () => { disposed = true; stop(); reset() }
  })
}
