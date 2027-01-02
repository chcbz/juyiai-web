import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { agentApi, chatApi } from '../useHttp.js'
import { assigneePage } from './hallAssigneeCandidates.js'
import { reviewId, reviewVersion } from './hallDeliveryReviewIntent.js'
import { priced, teamErrors, teamRejection } from './hallTeamDelivery.js'
import { useTaskEventStream } from './useTaskEventStream.js'

const routes = {
  PREVIEW: 'previews', CONFIRM: 'confirmations', CONTROL: 'controls', ANSWER: 'answers',
  MANDATE: 'mandates', MANDATE_PREVIEW: 'mandate-previews', SWAP_PREVIEW: 'replacement-previews', SWAP_CONFIRM: 'replacement-confirmations'
}
const protocol = { 'Team-Protocol': 'team-2' }
const isPreview = op => ['PREVIEW', 'MANDATE_PREVIEW', 'SWAP_PREVIEW'].includes(op)
const unknown = '尚未核实结果，查不到记录不代表操作失败。请稍后查询原操作，核对分工、授权和资金记录，不要重复提交。仍查不到请联系支持。'
const previewUnknown = '暂未查到预览结果。预览不会签约、授权、换人或扣费，可查询原操作，也可放弃后重新预览。'
const missingChoice = '原人选未在当前名单中，请核对人选后重新选择。'
const mark = s => [s.planId, s.generation, s.controlVersion, s.assignmentRevision].join(':')
const invalid = () => { throw new Error('暂时无法核对分工。') }
const enc = encodeURIComponent

// Only the authenticated identity, its epoch and the visible matter own this lifetime.
// The event cursor is NOT the team's eventVersion. Events invalidate, never mutate, the view.
export function useHallTeamDelivery (props, { api = agentApi, chat = chatApi, storage, stream = useTaskEventStream, changed = () => {} } = {}) {
  const options = shallowRef(null), snapshot = shallowRef(null), mandate = shallowRef(null)
  const knownMandateId = ref('')
  const candidates = ref([]), more = ref(true), loadingPeople = ref(false), peopleError = ref('')
  const unlisted = new Set()
  const peopleGeneration = ref(0)
  const busy = ref(false), reading = ref(false), pending = ref(null), notice = ref(''), stale = ref(false), disconnected = ref(false)
  const receipt = shallowRef(null), clockOffset = ref(0)
  const scope = computed(() => props.active && props.identityScope && props.task?.id
    ? JSON.stringify([props.identityScope, props.task.id]) : '')
  const pendingPreview = computed(() => isPreview(pending.value?.op))
  const versionLag = ref(false)
  const locked = computed(() => versionLag.value || busy.value || reading.value || loadingPeople.value || Boolean(pending.value) || stale.value)
  let controller, channel, timer, backoff, actor, cursor, queued, serial = 0, readToken = 0, slot, cache, taskId, base, after
  const current = token => token === serial && !controller.signal.aborted
  const request = (url, extra = {}, client = api) => client.execute({ url, method: 'GET', headers: protocol,
    needAuth: true, autoLoading: false, signal: controller.signal, ...extra })
  const verify = data => {
    if (data?.schema !== 'team-2' || data.taskId !== taskId || !reviewVersion(data.serverTimeMs)) invalid()
    return data
  }
  const read = async path => verify(await request(base + path))
  const clearIntent = ({ requireMatch = false } = {}) => {
    if (cache?.getItem(slot) === JSON.stringify(pending.value)) cache.removeItem(slot)
    else if (requireMatch) invalid()
    pending.value = null
  }
  function releasePreview (message) {
    try {
      clearIntent({ requireMatch: true })
      notice.value = message
    } catch { notice.value = '无法核对本地记录，请重新进入事项查询原操作。' }
  }
  function discardPreview () {
    if (!scope.value || !pendingPreview.value || busy.value || reading.value || stale.value) return
    releasePreview('已放弃本次预览，请核对选择后重新预览。')
  }
  const invalidate = () => {
    if (busy.value || reading.value) queued = true
    else void refresh()
  }
  const flush = () => {
    if (queued && !busy.value && !reading.value) { queued = false; void refresh() }
  }
  const stopStream = () => { clearTimeout(timer); channel?.close(); channel = null; actor = ''; cursor = '0' }
  function connect (id) {
    if (actor === id && channel) return
    stopStream()
    if (!id) return
    actor = id
    const token = serial
    const live = () => current(token) && actor === id && channel === connection
    const open = () => connection.open({ taskId, actorAgentId: id, sinceVersion: cursor, generation: token })
    const lost = detail => {
      if (!live()) return
      disconnected.value = true
      // An explicit denial is not a reconnectable transport failure.
      if ([400, 401, 403, 404, 503].includes(detail?.error?.status)) return
      timer = setTimeout(() => { if (live()) open() }, backoff)
      backoff = Math.min(backoff * 2, 60000)
    }
    const connection = stream({ agentApi: api, onOpen: () => {
      if (!live()) return
      disconnected.value = false; backoff = 1500; invalidate()
    }, onEvent: ({ event }) => {
      if (!live()) return
      if (reviewVersion(event?.version)) {
        if (BigInt(event.version) <= BigInt(cursor)) return
        cursor = event.version
      }
      invalidate()
    }, onResync: detail => { if (live()) { invalidate(); lost(detail) } }, onError: lost, onEnd: lost })
    channel = connection
    open()
  }
  // options omits expired mandates. Only retain the scoped lookup ID, never a cached status.
  function rememberMandate (id) {
    const previous = knownMandateId.value, key = `${slot}:mandate`
    if (id === previous) return
    knownMandateId.value = id
    try {
      if (id) cache.setItem(key, id)
      else if (cache.getItem(key) === previous) cache.removeItem(key)
    } catch { notice.value = '无法更新本地授权记录，请在离开事项前核对招募进展。' }
  }
  // Both the matter and the unsigned options can observe a newer revision first.
  let minimumVersion
  function retireOrder () {
    versionLag.value = true
    options.value = null
    resetCandidates()
  }
  async function refresh (mandateReceipt) {
    if (!scope.value) return
    const token = serial, sequence = ++readToken, startVersion = minimumVersion
    const valid = () => current(token) && sequence === readToken
    reading.value = true
    try {
      const o = await read('/options')
      if (!valid()) return
      if (typeof o.activePlan !== 'boolean' || !Array.isArray(o.templates) || !Array.isArray(o.files) || !reviewVersion(o.taskVersion) ||
        !reviewVersion(o.requirementRevision) || !Number.isInteger(o.maxMembers)) invalid()
      const previous = snapshot.value
      if (previous && !o.activePlan) invalid()
      // A signed plan or a newer active mandate takes precedence over an old operation receipt.
      const signed = o.activePlan || mandateReceipt?.status === 'CONSUMED'
      let auth = null
      if (!signed) {
        const revoked = mandateReceipt?.status === 'REVOKED'
        const id = o.activeMandateId || (!revoked && (mandateReceipt?.mandateId || knownMandateId.value))
        if (id) {
          if (!reviewId(id)) invalid()
          auth = await read(`/mandates/${enc(id)}`)
          if (!valid()) return
          if (auth.mandateId !== id || !['ACTIVE', 'CONSUMED', 'EXPIRED', 'REVOKED', 'SUPERSEDED'].includes(auth.status)) invalid()
        } else if (mandateReceipt && !revoked) invalid()
      }
      const next = signed || auth?.status === 'CONSUMED' ? await read('') : null
      if (!valid()) return
      if (next && (!priced(next) || !Array.isArray(next.plan?.nodes) || !Array.isArray(next.nodes) || !Array.isArray(next.allowedActions) ||
        ![next.eventVersion, next.controlVersion, next.generation, next.taskVersion, next.assignmentRevision, next.allocationRevision].every(reviewVersion) ||
        (previous && BigInt(next.eventVersion) < BigInt(previous.eventVersion)))) invalid()
      if ((next && !previous) || auth?.status === 'ACTIVE' || (options.value &&
        (options.value.taskVersion !== o.taskVersion || options.value.requirementRevision !== o.requirementRevision))) resetCandidates()
      rememberMandate(auth?.status === 'ACTIVE' ? auth.mandateId : '')
      mandate.value = next ? null : auth; snapshot.value = next
      const version = BigInt(o.taskVersion)
      // Coalesce edits during this read. Another lagging response waits for explicit refresh.
      if (startVersion < minimumVersion && BigInt(next?.taskVersion ?? o.taskVersion) < minimumVersion) queued = true
      if (version > minimumVersion) minimumVersion = version
      // Never suppress a signed snapshot or an active mandate behind a lagging order form.
      if (!next && auth?.status !== 'ACTIVE' && version < minimumVersion) {
        retireOrder()
        return Boolean(mandateReceipt)
      }
      versionLag.value = false
      options.value = o
      clockOffset.value = Number((next || o).serverTimeMs) - Date.now()
      stale.value = false
      if (next) {
        const lead = next.plan.participants.find(p => p.role === 'LEAD')
        if (next.holdState === 'HELD' && lead?.agentId) connect(lead.agentId)
        else stopStream()
        if (previous && mark(previous) !== mark(next)) receipt.value = null
        if (!pending.value && previous && previous.assignmentRevision !== next.assignmentRevision) notice.value = '人员已调整，请核对当前名单、资料和费用。'
        if (pending.value?.op === 'CANCEL' && ['CAPTURED', 'RELEASED'].includes(next.holdState)) { clearIntent(); notice.value = '' }
        if (props.task.taskVersion !== next.taskVersion && previous?.taskVersion !== next.taskVersion) changed(next)
      }
      return true
    } catch (error) {
      if (!valid()) return
      stale.value = true
      if ([401, 403, 404].includes(error.status)) {
        versionLag.value = false
        rememberMandate('')
        snapshot.value = null; options.value = null; mandate.value = null; receipt.value = null; resetCandidates(); stopStream()
      } else if (startVersion < minimumVersion) queued = true
    } finally { if (valid()) { reading.value = false; flush() } }
  }
  // Candidate availability can change without a new task version. A reset owns a new cursor chain.
  function resetCandidates (keepSelections = false) {
    peopleGeneration.value++
    if (receipt.value?.op === 'PREVIEW' || receipt.value?.op === 'MANDATE_PREVIEW') receipt.value = null
    if (notice.value === missingChoice) notice.value = ''
    if (keepSelections) candidates.value.forEach(person => unlisted.add(person.agentId))
    else unlisted.clear()
    after = null; candidates.value = []; more.value = true; loadingPeople.value = false; peopleError.value = ''
  }
  async function loadCandidates () {
    if (!scope.value || versionLag.value || pending.value || stale.value || !more.value || loadingPeople.value) return
    const token = serial, generation = peopleGeneration.value, cursor = after
    const valid = () => current(token) && generation === peopleGeneration.value
    loadingPeople.value = true; peopleError.value = ''
    try {
      const raw = await api.get(`/tasks/${enc(taskId)}/assignee-candidates`, { pageSize: 50, ...(cursor ? { afterAgentId: cursor } : {}) },
        { autoLoading: false, needAuth: true, signal: controller.signal })
      if (!valid()) return
      const page = assigneePage(raw, cursor)
      if (!page) invalid()
      candidates.value = [...new Map([...candidates.value, ...page.items].map(p => [p.agentId, p])).values()]
      after = page.nextAfterAgentId; more.value = Boolean(after)
      page.items.forEach(person => unlisted.delete(person.agentId))
      if (!unlisted.size && notice.value === missingChoice) notice.value = ''
      if (unlisted.size) peopleError.value = more.value ? '请加载更多并核对人选。' : '可接单名单已变化，请核对人选并重新选择未显示的人选。'
    } catch { if (valid()) peopleError.value = '未能读取可接单人选，请重试。' }
    finally { if (valid()) loadingPeople.value = false }
  }
  // Store only the lookup coordinates. Never persist an instruction, a file, or a candidate list.
  async function transact (intent, body) {
    const token = serial, { op, key, thread } = intent
    busy.value = true; notice.value = ''; receipt.value = null
    const post = body !== undefined
    try {
      const headers = { ...protocol, 'Idempotency-Key': key }
      const extra = post ? { method: 'POST', data: body, headers } : { headers }
      let result
      if (op === 'CANCEL') {
        if (post) await request(`/tasks/${enc(taskId)}/cancel`, { method: 'POST', data: body })
      } else if (op === 'REVISE') {
        result = await request(`/conversations/${enc(thread)}/team-revisions${post ? '' : '/request'}`, extra, chat)
      } else {
        if (!post) headers['Team-Operation'] = op
        const route = op === 'REVOKE' ? `mandates/${enc(mandate.value?.mandateId)}/revocations` : routes[op]
        result = await request(`${base}/${post ? route : 'operations/request'}`, extra)
      }
      if (!current(token)) return
      if (op !== 'CANCEL') {
        if (verify(result).state !== 'COMMITTED' || !result.operationId) invalid()
        // COMMITTED is historical. Only a fresh preview POST can be used without a current read.
        const preview = isPreview(op)
        if (!post || !preview) {
          const mandateReceipt = op === 'MANDATE' || op === 'REVOKE' ? result : undefined
          const refreshed = await refresh(mandateReceipt)
          if (!current(token) || !refreshed) return
        }
        clearIntent()
        if (preview) {
          if (post && versionLag.value) return
          if (post) receipt.value = { op, result, body }
          else notice.value = '已查到原预览，请重新选择并预览。'
          return result
        }
        if (op === 'REVOKE') {
          if (result.status === 'CONSUMED') notice.value = '已先签约，不能撤回。'
          else if (result.status === 'REVOKED') notice.value = '授权已撤回。'
        } else if (op !== 'MANDATE') notice.value = '操作已受理，进度以最新事项为准。'
      } else {
        await refresh()
        if (current(token) && pending.value?.op === 'CANCEL') notice.value = '取消和资金释放结果待核对，请稍后查询原操作，不要重复提交。'
      }
      if (current(token) && snapshot.value) changed(snapshot.value)
      return result
    } catch (error) {
      if (!current(token)) return
      // A stale preview cannot be used again. A failed confirmation lookup proves no such thing.
      if (!post && isPreview(op) && error.status === 409 && error.code === 'PLAN_STALE') {
        if (await refresh() && current(token)) {
          releasePreview(snapshot.value || mandate.value?.status === 'ACTIVE'
            ? '原预览已失效，请核对当前分工。' : '原预览已失效，请核对后重新预览。')
        }
        return
      }
      if (post && Object.hasOwn(teamErrors, error.code) && [400, 409, 429].includes(error.status)) {
        clearIntent(); notice.value = teamRejection(op, body, error.code)
      } else notice.value = isPreview(op) ? previewUnknown : unknown
      await refresh()
    } finally { if (current(token)) { busy.value = false; flush() } }
  }
  function submit (op, body) {
    if (!scope.value || locked.value || !body || (op === 'REVISE' && !props.thread)) return
    // A removed option can leave its old id in the order form's v-model, including delegated checkboxes.
    if (unlisted.size && ['PREVIEW', 'MANDATE_PREVIEW', 'CONFIRM', 'MANDATE'].includes(op)) {
      const choices = [body.preferences, body.allowedCandidates, body.assignments, body.replacementPolicy?.alternates]
      if (unlisted.has(body.leadId) || choices.some(list => list?.some(item => unlisted.has(item.agentId)))) {
        notice.value = missingChoice
        return
      }
    }
    let intent
    try {
      intent = { op, key: globalThis.crypto.randomUUID(), ...(op === 'REVISE' ? { thread: props.thread } : {}) }
      if (cache.getItem(slot) != null) invalid()
      const raw = JSON.stringify(intent)
      cache.setItem(slot, raw)
      if (cache.getItem(slot) !== raw) invalid()
    } catch { notice.value = '无法保存原操作，未发送。请检查浏览器存储或重新进入核对。'; return }
    pending.value = intent
    return transact(intent, body)
  }
  const check = () => pending.value?.op && !busy.value ? transact(pending.value) : refresh()
  const resume = () => { if (scope.value && !busy.value) void check() }
  const visible = () => { if (globalThis.document?.visibilityState === 'visible') resume() }
  function dispose () {
    serial++; controller?.abort(); stopStream()
    globalThis.window?.removeEventListener('online', resume)
    globalThis.document?.removeEventListener('visibilitychange', visible)
  }
  watch([scope, () => props.epoch, () => props.thread], () => {
    dispose()
    controller = new AbortController(); backoff = 1500; queued = false
    snapshot.value = mandate.value = options.value = pending.value = receipt.value = null
    knownMandateId.value = ''
    minimumVersion = reviewVersion(props.task?.taskVersion) ? BigInt(props.task.taskVersion) : 0n
    versionLag.value = false
    resetCandidates(); notice.value = ''
    reading.value = busy.value = stale.value = disconnected.value = false
    if (!scope.value) return
    slot = `cyf.hall.team-2:${scope.value}`; taskId = props.task.id; base = `/tasks/${enc(taskId)}/team`
    globalThis.window?.addEventListener('online', resume)
    globalThis.document?.addEventListener('visibilitychange', visible)
    try {
      cache = storage || globalThis.sessionStorage
      const id = cache?.getItem(`${slot}:mandate`)
      if (reviewId(id)) knownMandateId.value = id
      const saved = cache?.getItem(slot)
      if (saved) {
        const item = JSON.parse(saved)
        if (!/^[!-~]{16,100}$/.test(item.key) || !(Object.hasOwn(routes, item.op) || ['CANCEL', 'REVOKE'].includes(item.op) ||
          (item.op === 'REVISE' && /^[\w.:-]{1,100}$/.test(item.thread) && !['.', '..'].includes(item.thread)))) invalid()
        pending.value = item
      }
    } catch { pending.value = {}; notice.value = '无法读取原操作，请保留记录并核对。' }
    void check()
  }, { immediate: true, flush: 'sync' })
  watch(() => props.task?.taskVersion, version => {
    if (!scope.value || !reviewVersion(version) || BigInt(version) <= minimumVersion) return
    minimumVersion = BigInt(version)
    if (snapshot.value?.taskVersion === version) return
    if (options.value && !snapshot.value && mandate.value?.status !== 'ACTIVE') retireOrder()
    if (!reading.value) invalidate()
  })
  onScopeDispose(dispose)
  return { snapshot, mandate, knownMandateId, options, candidates, more, loadingPeople, peopleError, peopleGeneration, loadCandidates, resetCandidates,
    locked, versionLag, busy, pending, pendingPreview, discardPreview, notice, stale, disconnected, reading, receipt, clockOffset, refresh, submit, check }
}
