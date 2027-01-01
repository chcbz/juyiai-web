import { expect } from 'chai'
import { ref, watch } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { webcrypto } from 'node:crypto'
import { batchDigest, freezeReviewIntent, reviewBody, validateContext, validateHistoryPage, validateReceipt } from '../src/composables/juyiting/hallDeliveryReviewIntent.js'
import { useHallDeliveryReview } from '../src/composables/juyiting/useHallDeliveryReview.js'
const fixture = JSON.parse(readFileSync(new URL('./fixtures/juyiting/delivery-review-contract.json', import.meta.url), 'utf8'))
const clone = value => JSON.parse(JSON.stringify(value))
const context = () => ({ schemaVersion: 1, taskId: 'task_fixture', taskVersion: '7', taskState: 'REVIEWING', assignmentRevision: '1',
  currentDelivery: { deliveryId: 'delivery_fixture', deliveryVersion: '0', state: 'SUBMITTED', batchSha256: fixture.batchDigestVector.expectedSha256,
    summary: '本轮成果', submittedAt: 123, items: fixture.batchDigestVector.items.map(([artifactId, artifactVersion, contentHash, purpose]) => ({
      artifactId, artifactVersion, contentHash, purpose, displayRole: purpose === 'manifest' ? 'MANIFEST' : 'RESULT',
      source: purpose === 'manifest' ? null : { kind: 'COMPLETED_MESSAGE', requestId: 'request-1', messageSource: { turnId: 'turn-1', messageId: '12', snapshotId: 'snapshot-1', finalSha256: 'a'.repeat(64) } }, unavailableReason: null })),
    allowedActions: ['VIEW', 'ACCEPT', 'REQUEST_CHANGES'] }, history: [], pendingOperation: null })
const memory = () => { const map = new Map(); return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) } }
const setup = (overrides = {}) => {
  const calls = []; const scope = ref('auth-1:owner-a'); const task = ref('task_fixture'); const storage = overrides.storage || memory()
  const api = overrides.api || { get: async (url, params, options) => { calls.push({ method: 'GET', url, ...options }); return context() },
    execute: async request => { calls.push(request); return fixture.acceptResponse.data } }
  const client = useHallDeliveryReview({ api, taskId: task, identityScope: scope, storage, idempotencyKeyFactory: () => 'review-fixture-0001', ...overrides })
  return { client, calls, scope, task, storage }
}
// Mount starts both the context read and any saved operation lookup. A second
// refresh or one event-loop turn cannot establish that both have finished.
const ready = async client => {
  const pending = () => client.loading.value || client.operation.value.busy
  if (!pending()) return
  await new Promise(resolve => {
    const stop = watch(pending, busy => {
      if (!busy) { stop(); resolve() }
    })
  })
}
describe('explicit whole-batch review contract and immutable recovery', () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
  before(() => { if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true }) })
  after(() => { if (prior) Object.defineProperty(globalThis, 'crypto', prior); else delete globalThis.crypto })
  it('consumes the same published Java digest vector including the hidden manifest and Unicode', async () => {
    const c = context(); expect(await batchDigest(c.taskId, c.currentDelivery)).to.equal(fixture.batchDigestVector.expectedSha256)
    c.currentDelivery.items.reverse(); expect(await batchDigest(c.taskId, c.currentDelivery)).to.equal(fixture.batchDigestVector.expectedSha256)
    c.currentDelivery.items.pop(); expect(await batchDigest(c.taskId, c.currentDelivery)).not.to.equal(fixture.batchDigestVector.expectedSha256)
    expect(reviewBody(context())).to.deep.equal(fixture.acceptRequest.data)
  })
  it('resumes the captured ordinary text review only after explicit confirmation and clears it only against the completed batch', async () => {
    // Unmodified API data from TeamDeliveryCanaryTest, including the interrupted transaction and its later receipt.
    const wire = JSON.parse(readFileSync(new URL('./fixtures/juyiting/hall-text-review.json', import.meta.url), 'utf8'))
    const taskId = wire.submitted.taskId; const path = `/tasks/${taskId}/delivery-review-operations`
    const storage = memory(); const calls = []
    let current = wire.submitted
    const api = {
      get: async () => current,
      execute: async request => {
        calls.push(request)
        if (request.method === 'GET') return current === wire.completed ? wire.receipt : wire.pending
        if (current === wire.submitted) {
          current = wire.recovery
          throw Object.assign(new Error('interrupted'), { status: 503, code: 'DELIVERY_REVIEW_STORAGE_UNAVAILABLE' })
        }
        current = wire.completed
        return wire.receipt
      }
    }
    const first = setup({ taskId, storage, api }).client
    try {
      expect(await first.openConfirmation()).to.equal(true)
      expect(first.frozenContext.value).to.deep.equal(wire.submitted)
      expect(calls).to.have.length(0)
      await first.confirmAcceptance()
      expect(first.operation.value.state).to.equal('UNKNOWN')
      expect(calls[0]).to.include({ method: 'POST', url: path })
      expect(calls[0].data).to.deep.equal(wire.command)
    } finally { first.dispose() }
    const reopened = setup({ taskId, storage, api }).client
    try {
      await ready(reopened)
      expect(calls).to.have.length(2)
      expect(calls[1]).to.include({ method: 'GET', url: `${path}/request` })
      expect(calls[1].headers).to.deep.equal(calls[0].headers)
      expect(reopened.context.value).to.deep.equal(wire.recovery)
      expect(reopened.operation.value.receipt).to.deep.equal(wire.pending)
      expect(reopened.canReview.value).to.equal(false)
      expect(reopened.recoveryNeeded.value).to.equal(true)
      expect(await reopened.settleOriginal()).to.equal(false)
      expect(await reopened.resumeOriginal()).to.deep.equal(wire.receipt)
      expect(calls[2]).to.include({ method: 'POST', url: path })
      expect(calls[2].headers).to.deep.equal(calls[0].headers)
      expect(calls[2].data).to.deep.equal(wire.command)
      expect(reopened.context.value).to.deep.equal(wire.completed)
      expect(reopened.recoveryNeeded.value).to.equal(false)
      expect(await reopened.checkOriginal()).to.deep.equal(wire.receipt)
      expect(calls[3]).to.include({ method: 'GET', url: `${path}/${wire.receipt.operationId}` })
      expect(await reopened.resumeOriginal()).to.equal(null)
      expect(await reopened.settleOriginal()).to.equal(true)
      expect(storage.map.size).to.equal(0); expect(calls).to.have.length(4)
    } finally { reopened.dispose() }
  })
  it('negotiates team review only against matching frozen allocation and delivery', async () => {
    const data = { ...context(), schemaVersion: 3, planId: 'p', allocationRevision: '2', allocationDigest: 'd'.repeat(64) }
    const team = { ...data, deliveryRef: data.currentDelivery, allowedActions: ['ACCEPT'] }
    const { client } = setup({ api: { get: async () => data } })
    try {
      expect(await client.openConfirmation({ team: { ...team, allocationRevision: '1' } })).to.equal(false)
      expect(await client.openConfirmation({ team })).to.equal(true)
      expect(reviewBody(client.frozenContext.value)).to.include({ schemaVersion: 2, planId: 'p', allocationRevision: '2', allocationDigest: data.allocationDigest })
      expect(() => reviewBody({ ...data, allocationDigest: null })).to.throw()
    } finally { client.dispose() }
  })
  it('keeps the original team key on POST and /request but sends only Team-Protocol when reading by operationId', async () => {
    const data = { ...context(), schemaVersion: 3, planId: 'p', allocationRevision: '2', allocationDigest: 'd'.repeat(64) }
    const calls = []; const url = `/tasks/${data.taskId}/delivery-review-operations`
    const keyed = { 'Team-Protocol': 'team-2', 'Idempotency-Key': 'review-fixture-0001' }
    const { client } = setup({ api: { get: async () => data, execute: async request => {
      calls.push(request)
      if (request.method === 'POST') throw new TypeError('lost ACK')
      return fixture.acceptResponse.data
    } } })
    try {
      expect(await client.openConfirmation({ team: { ...data, deliveryRef: data.currentDelivery, allowedActions: ['ACCEPT'] } })).to.equal(true)
      await client.confirmAcceptance()
      expect(calls[0]).to.include({ method: 'POST', url }); expect(calls[0].headers).to.deep.equal(keyed)
      const receipt = await client.checkOriginal()
      expect(calls[1]).to.include({ method: 'GET', url: `${url}/request` }); expect(calls[1].headers).to.deep.equal(keyed)
      expect(receipt).to.deep.equal(fixture.acceptResponse.data)
      expect(await client.checkOriginal()).to.deep.equal(receipt)
      expect(calls[2]).to.include({ method: 'GET', url: `${url}/${receipt.operationId}` })
      expect(calls[2].headers).to.deep.equal({ 'Team-Protocol': 'team-2' })
    } finally { client.dispose() }
  })
  it('keeps a losing team tab read-only without treating the winner’s accepted batch as its own receipt', async () => {
    let data = { ...context(), schemaVersion: 3, planId: 'p', allocationRevision: '2', allocationDigest: 'd'.repeat(64) }
    const calls = []; const storage = memory()
    const api = { get: async () => clone(data), execute: async request => {
      calls.push(request)
      if (request.method === 'POST') {
        data = { ...data, taskState: 'COMPLETED', taskVersion: '8', currentDelivery: {
          ...data.currentDelivery, deliveryVersion: '1', state: 'ACCEPTED', allowedActions: ['VIEW'] } }
        data.currentDelivery.batchSha256 = await batchDigest(data.taskId, data.currentDelivery)
        throw Object.assign(new Error(), { status: 409, code: 'PLAN_STALE' })
      }
      throw Object.assign(new Error(), { status: 404, code: 'TEAM_NOT_FOUND' })
    } }
    let s = setup({ api, storage })
    try {
      expect(await s.client.openConfirmation()).to.equal(true)
      await s.client.confirmAcceptance()
      const saved = [...storage.map.values()][0]
      const verify = async () => {
        expect(s.client.recoveryMessage.value).to.include('这批成果已验收，无需再次提交')
        expect(s.client.operation.value).to.include({ state: 'UNKNOWN', receipt: null })
        expect(s.client.recoveryNeeded.value).to.equal(true)
        expect(s.client.canResumeOriginal.value).to.equal(false)
        await s.client.resumeOriginal()
        expect(await s.client.settleOriginal()).to.equal(false)
        expect([...storage.map.values()]).to.deep.equal([saved])
      }
      await verify(); s.client.dispose(); s = setup({ api, storage })
      expect(s.client.operation.value.busy).to.equal(true)
      expect(s.client.canResumeOriginal.value).to.equal(false)
      expect(await s.client.openConfirmation()).to.equal(false)
      expect(await s.client.resumeOriginal()).to.equal(null)
      await ready(s.client); await verify(); await s.client.checkOriginal(); await verify()
      expect(calls.map(c => c.method)).to.deep.equal(['POST', 'GET', 'GET'])
      expect(calls.slice(1).every(c => c.url.endsWith('/request') && c.headers['Idempotency-Key'] === calls[0].headers['Idempotency-Key'])).to.equal(true)
      const accepted = clone(data)
      for (const change of [
        c => { c.planId = 'other' }, c => { c.assignmentRevision = '2' }, c => { c.allocationRevision = '3' },
        c => { c.allocationDigest = 'f'.repeat(64) }, c => { c.taskVersion = '7' }, c => { c.currentDelivery.deliveryId = 'other' },
        c => { c.currentDelivery.deliveryVersion = '2' }, c => { c.currentDelivery.items[0].contentHash = 'e'.repeat(64) }
      ]) {
        data = clone(accepted); change(data); data.currentDelivery.batchSha256 = await batchDigest(data.taskId, data.currentDelivery)
        expect(await s.client.refresh()).not.to.equal(null)
        expect(s.client.recoveryMessage.value).not.to.include('这批成果已验收')
        expect(s.client.canResumeOriginal.value).to.equal(false)
        expect([...storage.map.values()]).to.deep.equal([saved])
      }
      data = accepted; await s.client.refresh(); await verify()
      s.scope.value = 'auth-2:owner-b'; await ready(s.client)
      expect(s.client.recoveryNeeded.value).to.equal(false); expect(s.client.recoveryMessage.value).to.equal('')
      expect([...storage.map.values()]).to.deep.equal([saved])
    } finally { s.client.dispose() }
  })
  it('never infers team completion from a missing receipt; only the unchanged review permits explicit same-key resumption', async () => {
    const data = { ...context(), schemaVersion: 3, planId: 'p', allocationRevision: '2', allocationDigest: 'd'.repeat(64) }
    const calls = []; let readable = true
    const { client, storage } = setup({ api: {
      get: async () => { if (!readable) throw new Error('offline'); return data },
      execute: async request => { calls.push(request); throw Object.assign(new Error(), { status: request.method === 'GET' ? 404 : 503 }) }
    } })
    try {
      await client.openConfirmation(); await client.confirmAcceptance(); await client.checkOriginal()
      expect(client.recoveryMessage.value).not.to.include('这批成果已验收'); expect(client.canResumeOriginal.value).to.equal(true)
      readable = false; await client.refresh(); await client.resumeOriginal(); expect(calls).to.have.length(2)
      readable = true; await client.checkOriginal(); expect(client.canResumeOriginal.value).to.equal(true)
      await client.resumeOriginal()
      expect(calls.map(c => c.method)).to.deep.equal(['POST', 'GET', 'GET', 'POST'])
      expect(calls[3].data).to.deep.equal(calls[0].data); expect(calls[3].headers).to.deep.equal(calls[0].headers)
      data.taskState = 'COMPLETED'; data.taskVersion = '8'
      Object.assign(data.currentDelivery, { state: 'ACCEPTED', deliveryVersion: '1', allowedActions: ['VIEW'] })
      data.currentDelivery.batchSha256 = await batchDigest(data.taskId, data.currentDelivery)
      await client.resumeOriginal(); expect(calls).to.have.length(4)
      expect(client.recoveryMessage.value).to.include('这批成果已验收')
      expect(storage.map.size).to.equal(1); expect(client.operation.value.state).to.equal('UNKNOWN')
    } finally { client.dispose() }
  })
  for (const state of ['COMMITTED', 'REJECTED']) it(`retains a verified ${state} team receipt on a failed lookup`, async () => {
    const data = { ...context(), schemaVersion: 3, planId: 'p', allocationRevision: '2', allocationDigest: 'd'.repeat(64) }
    const receipt = state === 'COMMITTED' ? fixture.acceptResponse.data : { ...fixture.acceptResponse.data, state,
      taskState: 'REVIEWING', taskVersion: '7', deliveryState: 'SUBMITTED', deliveryVersion: '0', errorCode: 'DELIVERY_REVIEW_CONFLICT' }
    const { client, storage } = setup({ api: { get: async () => clone(data), execute: async request => {
      if (request.method === 'POST') return receipt
      throw new Error('offline')
    } } })
    try {
      await client.openConfirmation(); await client.confirmAcceptance(); await client.checkOriginal()
      expect(client.operation.value.state).to.equal(state); expect(client.operation.value.receipt).to.deep.equal(receipt)
      expect(client.recoveryMessage.value).to.include('本次查询失败'); expect(client.canResumeOriginal.value).to.equal(false)
      expect(storage.map.size).to.equal(1)
    } finally { client.dispose() }
  })
  it('does not publish a late team reconciliation after switching identities', async () => {
    const data = { ...context(), schemaVersion: 3, planId: 'p', allocationRevision: '2', allocationDigest: 'd'.repeat(64) }
    const terminal = clone(data); terminal.taskState = 'COMPLETED'; terminal.taskVersion = '8'
    Object.assign(terminal.currentDelivery, { deliveryVersion: '1', state: 'ACCEPTED', allowedActions: ['VIEW'] })
    terminal.currentDelivery.batchSha256 = await batchDigest(data.taskId, terminal.currentDelivery)
    let delayed = false; let release; let reading
    const pending = new Promise(resolve => { reading = resolve })
    const { client, storage, scope } = setup({ api: {
      get: async () => delayed ? new Promise(resolve => { release = resolve; reading() }) : clone(data),
      execute: async () => { delayed = true; throw new Error('lost response') }
    } })
    try {
      await client.openConfirmation(); const result = client.confirmAcceptance(); await pending
      delayed = false; scope.value = 'auth-2:owner-b'; await ready(client)
      release(terminal); expect(await result).to.equal(null)
      expect(client.context.value.taskState).to.equal('REVIEWING'); expect(client.recoveryMessage.value).to.equal('')
      expect(client.operation.value).to.include({ state: 'idle', intent: null, receipt: null })
      expect([...storage.map.keys()]).to.have.length(1); expect([...storage.map.keys()][0]).to.include('owner-a')
    } finally { client.dispose() }
  })
  it('accepts additive display metadata without changing immutable digest or acceptance commands', async () => {
    const c = context(); const original = reviewBody(c); const digest = await batchDigest(c.taskId, c.currentDelivery)
    c.currentDelivery.items[0].display = { title: '固定版本.txt', contentMimeType: 'text/plain', contentByteLength: 12, unavailableReason: null }
    expect(validateContext(c, c.taskId).currentDelivery.items[0].display.title).to.equal('固定版本.txt')
    expect(await batchDigest(c.taskId, c.currentDelivery)).to.equal(digest)
    expect(reviewBody(c)).to.deep.equal(original)
    c.currentDelivery.items[0].display.unavailableReason = 'VERSION_UNAVAILABLE'
    expect(validateContext(c, c.taskId).currentDelivery.items[0].display.unavailableReason).to.equal('VERSION_UNAVAILABLE')
  })
  it('does not coerce decimal versions or admit unknown fields/source unions/partial batches', () => {
    for (const mutate of [c => { c.taskVersion = 7 }, c => { c.taskVersion = '07' }, c => { c.assignmentRevision = '9223372036854775808' },
      c => { c.owner = 'forged' }, c => { c.currentDelivery.items[1].source.url = 'https://untrusted.invalid' },
      c => { c.currentDelivery.items.push(c.currentDelivery.items[0]) }, c => { c.taskState = 'COMPLETED' },
      c => { c.currentDelivery.items[1].source = null }, c => { c.history = [c.currentDelivery] }]) {
      const c = context(); mutate(c); expect(() => validateContext(c, 'task_fixture')).to.throw()
    }
    const c = context(); c.taskVersion = '9223372036854775807'; expect(validateContext(c, c.taskId).taskVersion).to.equal(c.taskVersion)
  })
  it('only a scoped ACCEPT committed/completed/accepted receipt is completion authority', () => {
    const intent = freezeReviewIntent(context(), 'owner-a', 'review-fixture-0001')
    expect(validateReceipt(fixture.acceptResponse.data, intent).state).to.equal('COMMITTED')
    for (const patch of [{ taskId: 'other' }, { deliveryId: 'other' }, { taskState: 'REVIEWING' }, { deliveryState: 'SUBMITTED' },
      { decision: 'REQUEST_CHANGES' }, { taskVersion: '7' }, { deliveryVersion: '0' }, { sourceRequestId: 'forged' }, { extra: true }, { stateVersion: 2 }])
      expect(() => validateReceipt({ ...fixture.acceptResponse.data, ...patch }, intent)).to.throw()
  })
  it('mount and open only read; explicit confirmation persists the exact whole batch before the sole POST', async () => {
    const s = setup(); try {
      await ready(s.client); expect(s.calls.filter(c => c.method === 'POST')).to.have.length(0)
      expect(await s.client.openConfirmation()).to.equal(true); expect(s.client.dialogOpen.value).to.equal(true)
      expect(s.calls.filter(c => c.method === 'POST')).to.have.length(0)
      const receipt = await s.client.confirmAcceptance()
      expect(receipt.state).to.equal('COMMITTED'); const posts = s.calls.filter(c => c.method === 'POST'); expect(posts).to.have.length(1)
      expect(posts[0].data).to.deep.equal(fixture.acceptRequest.data); expect(posts[0].headers['Idempotency-Key']).to.equal('review-fixture-0001')
      expect([...s.storage.map.values()]).to.have.length(1); expect(s.client.dialogOpen.value).to.equal(false)
      await s.client.confirmAcceptance(); expect(s.calls.filter(c => c.method === 'POST')).to.have.length(1)
    } finally { s.client.dispose() }
  })
  it('a changed current batch closes the frozen confirmation instead of silently replacing its contents', async () => {
    let c = context(); const s = setup({ api: { get: async () => clone(c), execute: async () => { throw new Error('must not POST') } } })
    try { await ready(s.client); await s.client.openConfirmation(); c.taskVersion = '8'; await s.client.refresh()
      expect(s.client.dialogOpen.value).to.equal(false); expect(s.client.error.value).to.include('已更新'); expect(await s.client.confirmAcceptance()).to.equal(null)
    } finally { s.client.dispose() }
  })
  it('lost ACK/remount only queries the original operation; explicit retry keeps the identical key/body', async () => {
    const storage = memory(); const calls = []; let first = true
    const api = { get: async () => context(), execute: async request => { calls.push(request)
      if (request.method === 'POST' && first) { first = false; throw new TypeError('connection lost') }
      if (request.url.endsWith('/request')) throw Object.assign(new Error('not yet found'), { status: 404 })
      return fixture.acceptResponse.data
    } }
    const a = setup({ storage, api }); await ready(a.client); await a.client.openConfirmation(); await a.client.confirmAcceptance(); a.client.dispose()
    const b = setup({ storage, api }); try {
      await ready(b.client); expect(calls.filter(c => c.method === 'POST')).to.have.length(1)
      expect(calls.some(c => c.method === 'GET' && c.url.endsWith('/request'))).to.equal(true)
      await b.client.resumeOriginal(); const posts = calls.filter(c => c.method === 'POST'); expect(posts).to.have.length(2)
      expect(posts[1].data).to.deep.equal(posts[0].data); expect(posts[1].headers).to.deep.equal(posts[0].headers)
      const receipt = await b.client.checkOriginal()
      expect(calls.at(-1)).to.include({ method: 'GET', url: `${posts[0].url}/${receipt.operationId}` })
      expect(calls.at(-1).headers).to.deep.equal({ 'Idempotency-Key': 'review-fixture-0001' })
    } finally { b.client.dispose() }
  })
  it('corrupt or unreadable recovery cannot overwrite an existing operation or POST a fresh key', async () => {
    const s = setup(); await ready(s.client); s.client.dispose()
    const key = [...s.storage.map.keys()][0] || 'cyf.hall.delivery-review.v1:auth-1%3Aowner-a:task_fixture'
    s.storage.setItem(key, '{bad')
    const b = setup({ storage: s.storage }); try { await ready(b.client); expect(b.client.operation.value.state).to.equal('recovery_error')
      expect(await b.client.openConfirmation()).to.equal(false); expect(b.calls.filter(c => c.method === 'POST')).to.have.length(0)
    } finally { b.client.dispose() }
  })
  it('storage readback failure prevents dispatch even after explicit confirmation', async () => {
    const s = setup({ storage: { getItem: () => null, setItem: () => {} } }); try {
      await ready(s.client); await s.client.openConfirmation(); expect(await s.client.confirmAcceptance()).to.equal(null)
      expect(s.calls.filter(c => c.method === 'POST')).to.have.length(0); expect(s.client.error.value).to.include('保存')
    } finally { s.client.dispose() }
  })
  it('identity switch aborts observation and ignores a late successful receipt without erasing the old account slot', async () => {
    let finish; const s = setup({ api: { get: async () => context(), execute: request => new Promise(resolve => { finish = resolve }) } })
    try { await ready(s.client); await s.client.openConfirmation(); const pending = s.client.confirmAcceptance(); await flushPromises()
      s.scope.value = 'auth-2:owner-b'; finish(fixture.acceptResponse.data); expect(await pending).to.equal(null)
      expect(s.client.operation.value.receipt).to.equal(null); expect([...s.storage.map.keys()].some(k => k.includes('owner-a'))).to.equal(true)
    } finally { s.client.dispose() }
  })
  it('accepts a semantically identical terminal receipt independent of JSON object-key order, but not changed fields', () => {
    const intent = freezeReviewIntent(context(), 'owner-a', 'review-fixture-0001')
    const receipt = validateReceipt(fixture.acceptResponse.data, intent)
    const reordered = Object.fromEntries(Object.entries(receipt).reverse())
    expect(validateReceipt(reordered, intent, receipt)).to.deep.equal(receipt)
    expect(() => validateReceipt({ ...reordered, retryable: true }, intent, receipt)).to.throw()
  })
  it('authorization-generation refresh recovers the same stored intent by GET only, never a fresh POST', async () => {
    const generation = ref(1); const calls = []
    const api = { get: async () => context(), execute: async request => { calls.push(request); throw new TypeError('lost ACK') } }
    const s = setup({ authorizationGeneration: generation, api })
    try {
      await ready(s.client); await s.client.openConfirmation(); await s.client.confirmAcceptance()
      const stored = [...s.storage.map.entries()]
      generation.value = 2; await flushPromises()
      expect(s.client.operation.value.intent.key).to.equal('review-fixture-0001')
      expect([...s.storage.map.entries()]).to.deep.equal(stored)
      expect(calls.filter(c => c.method === 'POST')).to.have.length(1)
      expect(calls.filter(c => c.method === 'GET')).to.have.length(1)
    } finally { s.client.dispose() }
    const before = calls.length; generation.value = 3; await flushPromises(); expect(calls).to.have.length(before)
  })
  it('does not erase a committed intent until the authoritative accepted batch is read back', async () => {
    let c = context(); const s = setup({ api: { get: async () => clone(c), execute: async () => fixture.acceptResponse.data } })
    try {
      await ready(s.client); await s.client.openConfirmation(); await s.client.confirmAcceptance()
      expect(await s.client.settleOriginal()).to.equal(false); expect(s.storage.map.size).to.equal(1)
      expect(s.client.recoveryNeeded.value).to.equal(true)
      c.taskVersion = '8'; c.taskState = 'COMPLETED'; c.currentDelivery.state = 'ACCEPTED'; c.currentDelivery.deliveryVersion = '1'
      c.currentDelivery.allowedActions = ['VIEW']; c.currentDelivery.batchSha256 = await batchDigest(c.taskId, c.currentDelivery)
      await s.client.refresh()
      expect(s.client.recoveryNeeded.value).to.equal(false)
      expect(s.storage.map.size).to.equal(1) // Hide controls without discarding the original recovery identity.
      expect(await s.client.settleOriginal()).to.equal(true); expect(s.storage.map.size).to.equal(0)
      expect(s.client.operation.value.receipt.state).to.equal('COMMITTED'); expect(s.client.canReview.value).not.to.equal(true)
    } finally { s.client.dispose() }
  })
  it('settles a durable rejection by authoritative read before allowing a new explicit confirmation', async () => {
    const rejection = { ...fixture.acceptResponse.data, state: 'REJECTED', taskState: 'REVIEWING', taskVersion: '7', deliveryState: 'SUBMITTED', deliveryVersion: '0', errorCode: 'DELIVERY_REVIEW_CONFLICT' }
    const s = setup({ api: { get: async () => context(), execute: async () => rejection } })
    try {
      await ready(s.client); await s.client.openConfirmation(); await s.client.confirmAcceptance()
      expect(await s.client.openConfirmation()).to.equal(false)
      expect(await s.client.settleOriginal()).to.equal(true); expect(s.storage.map.size).to.equal(0)
      expect(await s.client.openConfirmation()).to.equal(true)
    } finally { s.client.dispose() }
  })

})

describe('current-only formal review and explicit history keyset pages', () => {
  it('consumes the exact shared public-envelope fixture and immutable batch digest', async () => {
    const fixture = JSON.parse(readFileSync(new URL('./fixtures/juyiting/delivery-review-pages.json', import.meta.url), 'utf8'))
    const c = validateContext(fixture.currentResponse.data, 'task_fixture')
    const page = validateHistoryPage(fixture.historyResponse.data)
    expect(c.schemaVersion).to.equal(2); expect(c.history).to.deep.equal([])
    expect(await batchDigest(c.taskId, c.currentDelivery)).to.equal(c.currentDelivery.batchSha256)
    expect(await batchDigest(c.taskId, page.items[0])).to.equal(page.items[0].batchSha256)
    expect(page.items[0].allowedActions).to.deep.equal(['VIEW'])
  })
  const current = () => ({ ...context(), schemaVersion: 2 })
  const historical = async id => {
    const batch = { ...context().currentDelivery, deliveryId: id, allowedActions: ['VIEW'] }
    batch.batchSha256 = await batchDigest('task_fixture', batch)
    return batch
  }
  it('loads no history on current reads or confirmation, and only one page for explicit opening', async () => {
    const calls = []; const b = await historical('old-1')
    const s = setup({ api: { get: async (url, params) => { calls.push({ url, params }); return url.endsWith('/delivery-review-history') ? { items: [b], nextCursor: '81', hasMore: true } : current() } } })
    try {
      await ready(s.client); await s.client.openConfirmation()
      expect(calls.filter(c => c.url.endsWith('/delivery-review-history'))).to.have.length(0)
      expect(s.client.canReview.value).to.equal(true)
      await s.client.ensureHistory(); await s.client.ensureHistory()
      expect(calls.filter(c => c.url.endsWith('/delivery-review-history'))).to.have.length(1)
      expect(s.client.historyContext.value.history).to.deep.equal([b]); expect(s.client.context.value.history).to.deep.equal([])
    } finally { s.client.dispose() }
  })
  it('retains loaded pages and current acceptance when an older page fails, retrying the same cursor', async () => {
    const b = await historical('old-1'); const c = await historical('old-2'); const cursors = []; let fail = true
    const s = setup({ api: { get: async (url, params) => {
      if (!url.endsWith('/delivery-review-history')) return current()
      cursors.push(params.beforeRevision || null)
      if (!params.beforeRevision) return { items: [b], nextCursor: '81', hasMore: true }
      if (fail) throw new Error('history unavailable')
      return { items: [c], nextCursor: null, hasMore: false }
    } } })
    try {
      await ready(s.client); await s.client.loadHistory(); expect(await s.client.loadHistory()).to.equal(false)
      expect(s.client.historyError.value).to.equal('history unavailable'); expect(s.client.canReview.value).to.equal(true)
      expect(s.client.historyContext.value.history).to.deep.equal([b]); fail = false
      expect(await s.client.loadHistory()).to.equal(true); expect(cursors).to.deep.equal([null, '81', '81'])
      expect(s.client.historyContext.value.history).to.deep.equal([b, c]); expect(s.client.historyHasMore.value).to.equal(false)
    } finally { s.client.dispose() }
  })
  it('keeps more than 100 explicitly loaded batches without using them as acceptance authority', async () => {
    const batches = await Promise.all(Array.from({ length: 125 }, (_, i) => historical(`old-${125 - i}`)))
    let pages = 0
    const s = setup({ api: { get: async url => {
      if (!url.endsWith('/delivery-review-history')) return current()
      const items = batches.slice(pages * 20, ++pages * 20); const more = pages * 20 < batches.length
      return { items, nextCursor: more ? String(126 - pages * 20) : null, hasMore: more }
    } } })
    try {
      await ready(s.client); await s.client.loadHistory()
      expect(pages).to.equal(1)
      while (s.client.historyHasMore.value) await s.client.loadHistory()
      expect(pages).to.equal(7); expect(s.client.historyContext.value.history).to.have.length(125)
      expect(s.client.context.value.history).to.deep.equal([]); expect(s.client.canReview.value).to.equal(true)
      await s.client.refresh(); expect(pages).to.equal(7); expect(s.client.historyContext.value.history).to.have.length(125)
    } finally { s.client.dispose() }
  })
  it('does not skip a corrupt digest or nonadvancing cursor', async () => {
    const b = await historical('old-1'); let response = { items: [b], nextCursor: '81', hasMore: true }
    const s = setup({ api: { get: async url => url.endsWith('/delivery-review-history') ? response : current() } })
    try {
      await ready(s.client); await s.client.loadHistory()
      expect(await s.client.loadHistory()).to.equal(false)
      response = { items: [{ ...b, batchSha256: '0'.repeat(64) }], nextCursor: '61', hasMore: true }
      expect(await s.client.loadHistory()).to.equal(false)
      expect(s.client.historyContext.value.history).to.deep.equal([b]); expect(s.client.historyHasMore.value).to.equal(true)
    } finally { s.client.dispose() }
  })
  for (const boundary of ['version', 'identity', 'dispose']) it(`cancels an in-flight page on ${boundary} change and fences its late result`, async () => {
    let resolve; let signal; let c = current(); let reads = 0
    const s = setup({ api: { get: async (url, _params, options) => {
      if (!url.endsWith('/delivery-review-history')) return c
      reads++; signal = options.signal; return new Promise(done => { resolve = done })
    } } })
    try {
      await ready(s.client); const pending = s.client.loadHistory(); expect(await s.client.loadHistory()).to.equal(false)
      expect(reads).to.equal(1)
      if (boundary === 'version') { c = { ...c, taskVersion: '8' }; await s.client.refresh() }
      else if (boundary === 'identity') { s.scope.value = 'other'; await ready(s.client) }
      else s.client.dispose()
      expect(signal.aborted).to.equal(true)
      resolve({ items: [await historical('old-1')], nextCursor: null, hasMore: false }); await pending
      expect(s.client.historyLoaded.value).to.equal(false); expect(s.client.historyContext.value?.history || []).to.deep.equal([])
    } finally { s.client.dispose() }
  })
  it('uses explicit legacy v1 complete history without probing a new endpoint', async () => {
    const s = setup()
    try { await ready(s.client); const count = s.calls.length; await s.client.loadHistory(); expect(s.calls).to.have.length(count); expect(s.client.historyLoaded.value).to.equal(true) }
    finally { s.client.dispose() }
  })
})
