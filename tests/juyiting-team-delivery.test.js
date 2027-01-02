import { expect } from 'chai'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import { mount, flushPromises } from '@vue/test-utils'
import * as Vue from 'vue'
import { useHallTeamDelivery } from '../src/composables/juyiting/useHallTeamDelivery.js'
import { useTaskWorkspace } from '../src/composables/juyiting/useTaskWorkspace.js'
import { useTaskWorkspaceBinding } from '../src/composables/juyiting/useTaskWorkspaceBinding.js'
import * as wire from '../src/composables/juyiting/hallTeamDelivery.js'
import { reviewVersion } from '../src/composables/juyiting/hallDeliveryReviewIntent.js'

const template = { template: 'campaign:1', goals: ['shots', 'social'], slots: ['copy', 'story'], sourceSlots: ['brief'] }
const options = { taskVersion: '7', requirementRevision: '3', activePlan: false, maxMembers: 2, templates: [template],
  files: [{ fileId: 'f', version: '2', sha256: 'a'.repeat(64), name: '简报' }] }
const candidates = ['甲', '乙'].map((displayName, i) => ({ displayName, agentId: `a${i}`, isMine: false }))
const assignments = template.slots.map((slot, i) => ({ slot, agentId: `a${i}` }))
const participantsView = assignments.map((a, i) => ({ ...a, name: candidates[i].displayName, ownedByMe: false, inputLabels: ['brief'], handoffs: [] }))
const pricing = { feeBps: 500, feeRevision: '3', totalFeeWen: '7', lines: assignments.map((a, i) => ({ ...a,
  grossWen: i ? '59' : '101', feeWen: i ? '2' : '5', netWen: i ? '57' : '96' })) }
const view = { planId: 'plan', taskVersion: '7', generation: '2', controlVersion: '3', eventVersion: '11', allocationRevision: '1', assignmentRevision: '1',
  holdState: 'HELD', allowedActions: ['REVISE'], participantsView, pricing, totalWen: '160', deliveryRef: { deliveryId: 'd', deliveryVersion: '1', batchSha256: 'a'.repeat(64) },
  nodes: [{ nodeId: 'shots' }], plan: { template: template.template, participants: [{ role: 'LEAD', agentId: 'a0' }], nodes: [{ kind: 'FINAL', nodeId: 'merge', outputs: template.goals }] } }
const envelope = data => ({ schema: 'team-2', taskId: 't', serverTimeMs: String(Date.now()), ...data })
const props = () => Vue.reactive({ active: true, task: { id: 't', taskVersion: '7' }, epoch: 1, identityScope: 'owner' })
function load (name, children = {}, clock = globalThis) {
  const filename = new URL(`../src/components/juyiting/${name}.vue`, import.meta.url)
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename: filename.pathname })
  const script = compileScript(descriptor, { id: name, inlineTemplate: true }).content
    .replace(/^import\s*\{([^}]+)\} from .*$/gm, (_, keys) => `const {${keys.replace(/ as /g, ': ')}} = deps`)
    .replace(/^import (\w+) from .*$/gm, 'const $1 = deps.$1').replace('export default', 'return')
  return new Function('deps', 'Date', 'setTimeout', 'clearTimeout', script)(
    { ...Vue, ...wire, reviewVersion, ...children }, clock.Date, clock.setTimeout, clock.clearTimeout)
}
const missing = () => Object.assign(new Error('not found'), { status: 404 })
function lostOperation (lookupError = missing()) {
  const calls = []
  const api = { execute: async req => {
    calls.push(req)
    if (req.url.endsWith('/options')) return envelope(options)
    if (req.method === 'POST') throw new Error('lost')
    throw lookupError
  } }
  return { api, chat: api, calls }
}
function delivery (deps) {
  const terms = { HallTeamTerms: load('HallTeamTerms') }
  return load('HallTeamDelivery', {
    useHallTeamDelivery: (props, hooks) => useHallTeamDelivery(props, { ...hooks, ...deps }),
    HallTeamOrder: load('HallTeamOrder', terms), HallTeamProgress: load('HallTeamProgress', terms)
  })
}
async function openDelivery (wrapper) {
  const dialog = wrapper.get('dialog').element
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => {
    if (!dialog.open) return
    dialog.open = false
    dialog.dispatchEvent(new dialog.ownerDocument.defaultView.Event('close'))
  }
  await wrapper.get('section.team > button').trigger('click')
  await flushPromises()
  expect(dialog.open).to.equal(true)
}
describe('team-2 actual page consumers', () => {
  beforeEach(() => sessionStorage.clear())
  afterEach(() => sessionStorage.clear())
  it('clears a chosen manual template without stale roles or a write; explicit manual actors only', async () => {
    const calls = []
    const team = { options, candidates, clockOffset: 0, submit: async (op, body) => {
      calls.push({ op, body })
      if (op === 'PREVIEW') return { ...view, assignments, available: true, quoteId: 'q', planDigest: 'a'.repeat(64), requirementRevision: '3', replacementPolicy: body.replacementPolicy, expiresAtMs: String(Date.now() + 60000) }
    } }
    const wrapper = mount(load('HallTeamOrder', { HallTeamTerms: load('HallTeamTerms') }), { props: { team } })
    try {
      await wrapper.get('select').setValue(template.template)
      await wrapper.findAll('button').find(b => b.text() === '手动选人').trigger('click')
      await wrapper.get('select').setValue('')
      expect(wrapper.findAll('select')).to.have.length(1); expect(calls).to.be.empty
      await wrapper.get('select').setValue(template.template)
      const selects = wrapper.findAll('select')
      await selects[1].setValue('0'); await selects[2].setValue('a0'); await selects[3].setValue('a1')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(calls[0].body.preferences).to.deep.equal(assignments)
      expect(calls[0].body.sources[0]).not.to.have.property('name')
      expect(wrapper.text()).to.include('160 文').and.include('96 文').and.include('对外接单')
      await wrapper.get('button.primary').trigger('click')
      expect(Object.keys(calls[1].body).sort()).to.deep.equal(['assignments', 'planDigest', 'planId', 'quoteId', 'requirementRevision', 'taskVersion'])
    } finally { wrapper.unmount() }
  })
  const third = { agentId: 'a2', displayName: '丙', isMine: false }
  const mandateOptions = { ...options, feeRevision: pricing.feeRevision }
  function feeQuote (body) {
    return { ...view, assignments, available: true, quoteId: 'never-sign-this', planDigest: 'a'.repeat(64),
      requirementRevision: '3', replacementPolicy: body.replacementPolicy, expiresAtMs: String(Date.now() + 60000) }
  }
  function scopePreview (body) {
    return { feeRevision: '3', scopeDigest: 'b'.repeat(64), maxTotalWen: '180', maxMembers: 2, expiresAtMs: body.expiresAtMs,
      candidateViews: body.allowedCandidates.map(row => ({ ...participantsView[1], ...row,
        name: [...candidates, third].find(p => p.agentId === row.agentId).displayName })) }
  }
  async function chooseMandate (wrapper, deadline = new Date(Date.now() + 3600000)) {
    await wrapper.get('select').setValue(template.template)
    await wrapper.findAll('button').find(b => b.text() === '授权主责招募').trigger('click')
    await wrapper.findAll('select')[1].setValue('0')
    await wrapper.get('[aria-label="社群文案人选"]').setValue('a0')
    await wrapper.get('input[value="a1"]').setValue(true)
    await wrapper.get('[inputmode="numeric"]').setValue('180')
    await wrapper.get('input[type="datetime-local"]').setValue(new Date(+deadline - deadline.getTimezoneOffset() * 60000).toISOString().slice(0, 16))
  }
  function mandateOrder (respond, clock) {
    const calls = []
    const team = Vue.reactive({ options: mandateOptions, candidates: [...candidates, third], clockOffset: 0, submit: async (op, body) => {
      calls.push({ op, body })
      if (op === 'PREVIEW' && body.mode === 'RECOMMENDED') return { available: false, reasons: ['TEAM_UNAVAILABLE'] }
      if (op === 'PREVIEW' || op === 'MANDATE_PREVIEW') {
        const result = op === 'PREVIEW' ? feeQuote(body) : scopePreview(body)
        return respond ? respond(op, result) : result
      }
    } })
    const wrapper = mount(load('HallTeamOrder', { HallTeamTerms: load('HallTeamTerms') }, clock), { props: { team } })
    return { wrapper, team, calls }
  }
  it('reads fees without recommendations and authorizes all checked candidates, never the sample quote', async () => {
    const { wrapper, calls } = mandateOrder()
    try {
      await chooseMandate(wrapper)
      await wrapper.get('input[value="a2"]').setValue(true)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(calls.map(c => c.op)).to.deep.equal(['PREVIEW', 'MANDATE_PREVIEW'])
      expect(calls[0].body.mode).to.equal('MANUAL')
      expect(calls[0].body.preferences).to.deep.equal(assignments)
      expect(wrapper.text()).to.include('最多 180 文').and.include('5%').and.include('丙').and.not.include('预占 160 文')
      await wrapper.get('button.primary').trigger('click'); await flushPromises()
      expect(calls.map(c => c.op)).to.deep.equal(['PREVIEW', 'MANDATE_PREVIEW', 'MANDATE'])
      expect(calls[2].body).to.deep.equal({ ...calls[1].body, scopeDigest: 'b'.repeat(64) })
      expect(calls[2].body.allowedCandidates).to.deep.equal([...assignments, { slot: 'story', agentId: 'a2' }]
        .map(row => ({ template: template.template, ...row })))
      expect(calls[2].body.feeRevision).to.equal('3')
      expect(calls[2].body).not.to.have.property('quoteId')
      expect(calls[2].body).not.to.have.property('preferences')
    } finally { wrapper.unmount() }
  })
  for (const stage of ['PREVIEW', 'MANDATE_PREVIEW']) {
    it(`blocks a fee revision change at ${stage}`, async () => {
      const { wrapper, calls } = mandateOrder((op, result) => {
        if (op !== stage) return result
        return op === 'PREVIEW' ? { ...result, pricing: { ...pricing, feeRevision: '4' } } : { ...result, feeRevision: '4' }
      })
      try {
        await chooseMandate(wrapper)
        await wrapper.get('form').trigger('submit'); await flushPromises()
        expect(calls.at(-1).op).to.equal(stage)
        expect(wrapper.text()).to.include('费率').and.not.include('确认授权主责招募一次')
      } finally { wrapper.unmount() }
    })
  }
  it('does not continue a disposed form or reuse its fee preview under another identity', async () => {
    let finish
    const { wrapper, calls, team } = mandateOrder((op, result) => new Promise(resolve => { finish = () => resolve(result) }))
    await chooseMandate(wrapper)
    await wrapper.get('form').trigger('submit')
    wrapper.unmount()
    team.options = { ...mandateOptions }
    finish(); await flushPromises()
    expect(calls.map(c => c.op)).to.deep.equal(['PREVIEW'])
  })
  it('drops a late fee read when the form switches team, even with identical option versions', async () => {
    let finish
    const { wrapper, calls, team } = mandateOrder((op, result) => new Promise(resolve => { finish = () => resolve(result) }))
    const nextCalls = []
    try {
      await chooseMandate(wrapper)
      await wrapper.get('form').trigger('submit')
      await wrapper.setProps({ team: { ...team, submit: op => nextCalls.push(op) } })
      finish(); await flushPromises()
      expect(calls.map(c => c.op)).to.deep.equal(['PREVIEW'])
      expect(nextCalls).to.be.empty
      expect(wrapper.get('select').element.value).to.equal('')
    } finally { wrapper.unmount() }
  })
  it('rejects a different authorization rate even with a matching revision', async () => {
    const { wrapper } = mandateOrder((op, result) => op === 'MANDATE_PREVIEW' ? { ...result, feeBps: 501 } : result)
    try {
      await chooseMandate(wrapper)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(wrapper.text()).to.include('费率').and.not.include('确认授权主责招募一次')
    } finally { wrapper.unmount() }
  })
  it('requires a fresh preview after the fee changes, even for the same task version', async () => {
    const { wrapper, team, calls } = mandateOrder()
    try {
      await chooseMandate(wrapper)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(wrapper.text()).to.include('确认授权主责招募一次')
      team.options = { ...mandateOptions, feeRevision: '4' }
      await Vue.nextTick()
      expect(wrapper.text()).to.include('费率').and.include('重新预览').and.not.include('确认授权主责招募一次')
      expect(calls).to.have.length(2)
    } finally { wrapper.unmount() }
  })
  it('rejects extra, missing or duplicate candidates in a mandate preview, including alternates', () => {
    const allowedCandidates = assignments.map(row => ({ ...row, template: template.template }))
    const body = { templateIds: [template.template], allowedCandidates, maxMembers: 2, maxTotalWen: '180', expiresAtMs: '9999999999999',
      feeRevision: '3', replacementPolicy: { alternates: [{ slot: 'story', agentId: 'a2' }] } }
    const result = scopePreview(body)
    const [lead, assistant] = result.candidateViews
    const alternate = { ...assistant, agentId: 'a2', name: '丙' }
    const valid = [assistant, alternate, lead]
    expect(wire.validProposal({ ...result, candidateViews: valid }, body)).to.equal(true)
    for (const rows of [[...valid, { ...assistant, agentId: 'extra' }], [lead, assistant], [lead, lead, alternate], [...valid, assistant]]) {
      expect(wire.validProposal({ ...result, candidateViews: rows }, body)).to.equal(false)
    }
  })
  it('rechecks the server deadline across timer slices and cancels the timer on adjustment', async () => {
    const limit = 2147483647, offset = 5000
    let now = +new Date(2026, 0, 1, 12), timer
    const clock = { Date: class extends Date { static now () { return now } },
      setTimeout: (run, delay) => { timer = { run, delay }; return timer },
      clearTimeout: handle => { if (timer === handle) timer = null } }
    const { wrapper, team } = mandateOrder(null, clock)
    team.clockOffset = offset
    const deadline = new Date(now + limit + 180000)
    deadline.setSeconds(0, 0)
    try {
      await chooseMandate(wrapper, deadline)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(timer.delay).to.equal(limit)
      now += limit + 1000; timer.run(); await Vue.nextTick()
      expect(timer.delay).to.equal(+deadline - now - offset)
      expect(wrapper.get('button.primary').element.disabled).to.equal(false)
      await wrapper.findAll('button').find(b => b.text() === '调整分工').trigger('click')
      expect(timer).to.equal(null)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      now += timer.delay; timer.run(); await Vue.nextTick()
      expect(wrapper.get('button.primary').element.disabled).to.equal(true)
      expect(wrapper.text()).to.include('已到期')
    } finally { wrapper.unmount() }
  })
  it('samples only distinct authorized agents for fees, without mutating the mandate or using alternates', () => {
    const slots = ['copy', 'story', 'faq']
    const allowed = [['copy', 'x'], ['story', 'y'], ['story', 'z'], ['faq', 'y']].map(([slot, agentId]) => ({ slot, agentId }))
    const before = JSON.stringify(allowed)
    expect(wire.mandateFeeSample(slots, allowed, [])).to.deep.equal([allowed[0], allowed[2], allowed[3]])
    expect(wire.mandateFeeSample(slots, allowed, [{ slot: 'story', agentId: 'z' }])).to.equal(null)
    expect(wire.mandateFeeSample(slots.slice(0, 2), allowed, [{ slot: 'story', agentId: 'y' }])).to.deep.equal([allowed[0], allowed[2]])
    expect(wire.mandateFeeSample(slots, allowed.slice(1), [])).to.equal(null)
    expect(JSON.stringify(allowed)).to.equal(before)
  })
  it('retains only lookup coordinates, blocks double post and recovers the exact key across re-entry', async () => {
    const p = props(), calls = [], scope = Vue.effectScope()
    const api = { execute: async req => {
      calls.push(req)
      if (req.url.endsWith('/options')) return envelope(options)
      if (req.method === 'POST') throw new Error('lost')
      return envelope({ state: 'COMMITTED', operationId: 'op' })
    } }
    const team = scope.run(() => useHallTeamDelivery(p, { api }))
    try {
      await flushPromises()
      const post = team.submit('CONFIRM', { quoteId: 'private' })
      expect(team.submit('CONFIRM', {})).to.equal(undefined)
      await post
      expect(sessionStorage.getItem(sessionStorage.key(0))).not.to.include('private')
      p.active = false; p.active = true; await flushPromises()
      expect(team.pending.value).to.equal(null)
      expect(calls.filter(r => r.method === 'POST')).to.have.length(1)
      const lookup = calls.find(r => r.url.endsWith('/operations/request'))
      expect(lookup.headers).to.deep.equal({ 'Team-Protocol': 'team-2', 'Team-Operation': 'CONFIRM', 'Idempotency-Key': calls[1].headers['Idempotency-Key'] })
    } finally { scope.stop() }
  })
  for (const op of ['PREVIEW', 'MANDATE_PREVIEW', 'SWAP_PREVIEW']) {
    it(`allows explicitly discarding only the unresolved ${op} after re-entry and a missing lookup`, async () => {
      const p = props(), deps = lostOperation(), scope = Vue.effectScope()
      const team = scope.run(() => useHallTeamDelivery(p, deps))
      try {
        await flushPromises()
        const post = team.submit(op, { private: 'inputs' })
        team.discardPreview()
        await post
        const saved = sessionStorage.getItem(sessionStorage.key(0))
        expect(JSON.parse(saved)).to.deep.equal({ op, key: deps.calls[1].headers['Idempotency-Key'] })
        p.active = false; p.active = true; await flushPromises()
        const lookup = deps.calls.find(r => r.url.endsWith('/operations/request'))
        expect(lookup.method).to.equal('GET')
        expect(lookup.headers).to.include({ 'Team-Operation': op, 'Idempotency-Key': JSON.parse(saved).key })
        expect(team.locked.value).to.equal(true)
        expect(team.submit(op, {})).to.equal(undefined)
        team.discardPreview()
        expect(sessionStorage.length).to.equal(0)
        expect(team.locked.value).to.equal(false)
        expect(deps.calls.filter(r => r.method === 'POST')).to.have.length(1)
        await team.submit(op, { other: 'inputs' })
        const posts = deps.calls.filter(r => r.method === 'POST')
        expect(posts).to.have.length(2)
        expect(posts[1].headers['Idempotency-Key']).not.to.equal(JSON.parse(saved).key)
        expect(posts[1].data).to.deep.equal({ other: 'inputs' })
      } finally { scope.stop() }
    })
  }
  it('does not remove a different operation that took over the preview slot', async () => {
    const scope = Vue.effectScope()
    const team = scope.run(() => useHallTeamDelivery(props(), lostOperation()))
    try {
      await flushPromises(); await team.submit('PREVIEW', {})
      const slot = sessionStorage.key(0), other = JSON.stringify({ op: 'CONFIRM', key: '0123456789abcdef' })
      sessionStorage.setItem(slot, other)
      team.discardPreview()
      expect(sessionStorage.getItem(slot)).to.equal(other)
      expect(team.locked.value).to.equal(true)
      expect(team.notice.value).to.include('重新进入')
    } finally { scope.stop() }
  })
  it('offers a usable discard button outside the locked form, without replaying the preview', async () => {
    const deps = lostOperation()
    deps.api.get = async () => ({ items: candidates, nextAfterAgentId: null })
    const wrapper = mount(delivery(deps), { props: { ...props(), assignable: true } })
    try {
      await flushPromises(); await openDelivery(wrapper)
      await wrapper.get('select').setValue(template.template)
      await wrapper.findAll('select')[1].setValue('0')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      await wrapper.findAll('button').find(b => b.text() === '查询原操作').trigger('click'); await flushPromises()
      const discard = wrapper.findAll('button').find(b => b.text() === '放弃本次预览')
      expect(discard.element.closest('fieldset[disabled]')).to.equal(null)
      await discard.trigger('click')
      expect(wrapper.get('fieldset.content').attributes('disabled')).to.equal(undefined)
      expect(wrapper.text()).to.include('重新预览')
      expect(wrapper.emitted('exclusive').at(-1)).to.deep.equal([false])
      expect(deps.calls.filter(r => r.method === 'POST')).to.have.length(1)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(deps.calls.filter(r => r.method === 'POST')).to.have.length(2)
    } finally { wrapper.unmount() }
  })
  const stalePreview = () => Object.assign(new Error(), { status: 409, code: 'PLAN_STALE' })
  it('unlocks a stale preview on lookup without another POST, retaining choices for an explicit new preview', async () => {
    const deps = lostOperation(stalePreview())
    deps.api.get = async () => ({ items: candidates, nextAfterAgentId: null })
    const wrapper = mount(delivery(deps), { props: { ...props(), assignable: true } })
    try {
      await flushPromises(); await openDelivery(wrapper)
      await wrapper.get('select').setValue(template.template)
      await wrapper.findAll('select')[1].setValue('0')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      await wrapper.findAll('button').find(b => b.text() === '查询原操作').trigger('click'); await flushPromises()
      expect(wrapper.text()).to.include('原预览已失效').and.not.match(/查询原操作|放弃本次预览|确认分工|160 文/)
      expect(wrapper.get('fieldset.content').attributes('disabled')).to.equal(undefined)
      expect(wrapper.emitted('exclusive').at(-1)).to.deep.equal([false])
      expect(sessionStorage.length).to.equal(0)
      const writes = () => deps.calls.filter(r => r.method === 'POST')
      expect(writes()).to.have.length(1)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(writes()).to.have.length(2)
      expect(writes()[1].data).to.deep.equal(writes()[0].data)
      expect(writes()[1].headers['Idempotency-Key']).not.to.equal(writes()[0].headers['Idempotency-Key'])
    } finally { wrapper.unmount() }
  })
  it('requires a current read and the same saved key to release an expired preview', async () => {
    const deps = lostOperation(stalePreview()), scope = Vue.effectScope()
    const team = scope.run(() => useHallTeamDelivery(props(), deps))
    try {
      await flushPromises(); await team.submit('PREVIEW', {})
      const slot = sessionStorage.key(0), original = sessionStorage.getItem(slot), execute = deps.api.execute
      deps.api.execute = req => req.url.endsWith('/options') ? Promise.reject(new Error('offline')) : execute(req)
      await team.check()
      expect(sessionStorage.getItem(slot)).to.equal(original)
      expect(team.stale.value && team.locked.value).to.equal(true)
      deps.api.execute = execute
      const other = JSON.stringify({ op: 'CONFIRM', key: '0123456789abcdef' })
      sessionStorage.setItem(slot, other); await team.check()
      expect(sessionStorage.getItem(slot)).to.equal(other)
      expect(team.locked.value).to.equal(true)
      expect(team.notice.value).to.include('重新进入')
    } finally { scope.stop() }
  })
  for (const op of ['CONFIRM', 'MANDATE', 'SWAP_CONFIRM']) {
    it(`does not release an unresolved ${op} on PLAN_STALE during lookup`, async () => {
      const deps = lostOperation(stalePreview()), scope = Vue.effectScope()
      const team = scope.run(() => useHallTeamDelivery(props(), deps))
      try {
        await flushPromises(); await team.submit(op, {})
        const slot = sessionStorage.key(0), saved = sessionStorage.getItem(slot)
        await team.check()
        expect(team.notice.value).to.include('不要重复提交')
        expect(team.locked.value).to.equal(true)
        expect(sessionStorage.getItem(slot)).to.equal(saved)
        expect(deps.calls.filter(r => r.method === 'POST')).to.have.length(1)
      } finally { scope.stop() }
    })
  }
  it('restores the order form after a committed preview lookup without reusing a quote', async () => {
    const p = props(), scope = Vue.effectScope()
    sessionStorage.setItem('cyf.hall.team-2:["owner","t"]', JSON.stringify({ op: 'PREVIEW', key: '0123456789abcdef' }))
    const api = { execute: async req => req.url.endsWith('/options') ? envelope(options) : envelope({ state: 'COMMITTED', operationId: 'old' }) }
    const team = scope.run(() => useHallTeamDelivery(p, { api }))
    try {
      await flushPromises()
      expect(team.pending.value).to.equal(null)
      expect(team.receipt.value).to.equal(null)
      expect(team.options.value?.templates).to.deep.equal([template])
    } finally { scope.stop() }
  })
  for (const op of ['CONFIRM', 'MANDATE', 'SWAP_CONFIRM', 'REVOKE', 'CONTROL', 'ANSWER', 'REVISE', 'CANCEL']) {
    it(`keeps ${op} locked and never posts again when recovery cannot establish the outcome`, async () => {
      const p = props(), deps = lostOperation(), scope = Vue.effectScope()
      p.thread = 'thread'
      const team = scope.run(() => useHallTeamDelivery(p, deps))
      try {
        await flushPromises(); await team.submit(op, { private: 'inputs' })
        const saved = sessionStorage.getItem(sessionStorage.key(0))
        p.active = false; p.active = true; await flushPromises()
        await team.check()
        team.discardPreview()
        expect(team.pendingPreview.value).to.equal(false)
        expect(team.notice.value).to.include('不要重复提交')
        expect(sessionStorage.getItem(sessionStorage.key(0))).to.equal(saved)
        expect(team.locked.value).to.equal(true)
        expect(team.submit(op, {})).to.equal(undefined)
        expect(team.submit('PREVIEW', {})).to.equal(undefined)
        expect(deps.calls.filter(r => r.method === 'POST')).to.have.length(1)
        const reads = deps.calls.filter(r => r.url.endsWith('/request'))
        expect(reads).to.have.length(op === 'CANCEL' ? 0 : 2)
        for (const req of reads) expect(req.headers['Idempotency-Key']).to.equal(JSON.parse(saved).key)
      } finally { scope.stop() }
    })
  }
  const peoplePage = (items, nextAfterAgentId = null) => ({
    items: items.map(person => ({ ...person, providerDisplayName: null, availability: 'online' })), nextAfterAgentId
  })
  async function openOrder (pages, post = () => { throw missing() }) {
    const calls = [], writes = []
    const api = {
      get: async (url, params) => {
        calls.push(params)
        const page = pages.shift()
        if (page instanceof Error) throw page
        return page
      },
      execute: async req => {
        if (req.method === 'POST') { writes.push(req.data); return post(req) }
        return envelope(mandateOptions)
      }
    }
    const wrapper = mount(delivery({ api }), { props: { ...props(), assignable: true } })
    await flushPromises(); await openDelivery(wrapper)
    await wrapper.get('select').setValue(template.template)
    const click = async text => {
      await wrapper.findAll('button').find(b => b.text() === text).trigger('click'); await flushPromises()
    }
    const ids = () => wrapper.findAll('select')[2].findAll('option:not(:disabled)').map(o => o.element.value).filter(Boolean)
    return { wrapper, calls, writes, click, ids }
  }
  const externalPage = peoplePage(candidates)
  externalPage.items.forEach(p => { p.availability = 'unavailable' })
  const refused = { available: false, candidates: [], reasons: ['NOT_ELIGIBLE'] }
  const committed = data => envelope({ state: 'COMMITTED', operationId: 'op', ...data })
  function expectRefusal (wrapper) {
    const text = wrapper.get('form [role="alert"]').text()
    expect(text).to.include('未找到合格组合').and.include('没有分工报价').and.include('未签约').and.include('未占款').and.include('未授权招募')
    expect(text).to.include('返回事项').and.include('刷新人选').and.include('调整分工').and.include('重新预览')
    expect(wrapper.text()).not.to.match(/NOT_ELIGIBLE|请选择其他|请手动选择|确认分工|确认授权|160 文|查询原操作/)
    expect(wrapper.find('.terms').exists()).to.equal(false)
    expect(wrapper.get('button.primary').text()).to.include('重新预览')
    expect(sessionStorage.length).to.equal(0)
  }
  it('previews a recommendation from the source alone without adding preferences or replacement rights', async () => {
    const { wrapper, writes } = await openOrder([externalPage], () => committed(refused))
    try {
      const toggle = wrapper.get('.preference-toggle')
      const controls = wrapper.get('.team-preferences')
      expect(toggle.attributes('aria-expanded')).to.equal('false')
      expect(controls.element.style.display).to.equal('none')
      await wrapper.findAll('select')[1].setValue('0')
      await toggle.trigger('click')
      expect(toggle.attributes('aria-expanded')).to.equal('true')
      for (const select of controls.findAll('select')) {
        expect(select.element.selectedIndex).to.equal(0)
        expect(select.element.selectedOptions[0].textContent).to.equal('请系统推荐')
        expect(select.element.required).to.equal(false)
      }
      await toggle.trigger('click')
      expect(writes).to.be.empty
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(writes).to.have.length(1)
      expect(writes[0]).to.deep.include({ mode: 'RECOMMENDED', preferences: [], replacementPolicy: {
        enabled: false, lockedSlots: [], alternates: [], maxChanges: 0, expiresAtMs: '0'
      } })
      expectRefusal(wrapper)
      expect(wrapper.find('.single-quote').exists()).to.equal(false)
      await wrapper.setProps({ singleQuoteAvailable: true })
      expect(wrapper.get('.single-quote').text()).to.equal('查看单人报价')
      await wrapper.setProps({ singleQuoteAvailable: false })
      expect(wrapper.find('.single-quote').exists()).to.equal(false)
      expect(writes).to.have.length(1)
    } finally { wrapper.unmount() }
  })
  it('keeps custom choices, locked roles and replacement terms visible; never folds required recruiting inputs', async () => {
    const { wrapper, writes, click } = await openOrder([externalPage])
    try {
      const controls = wrapper.get('.team-preferences')
      const expectOpen = () => {
        expect(controls.element.style.display).not.to.equal('none')
        expect(wrapper.find('.preference-toggle').exists()).to.equal(false)
      }
      await wrapper.get('.preference-toggle').trigger('click')
      const [lock, , replace] = controls.findAll('input[type=checkbox]')
      await lock.setValue(true); expectOpen()
      await lock.setValue(false); await replace.setValue(true); expectOpen()
      expect(controls.get('input[type=datetime-local]').element.required).to.equal(true)
      expect(controls.findAll('select')[1].element.selectedOptions[0].textContent).to.equal('本职责不替补')
      await replace.setValue(false)
      await click('授权主责招募'); expectOpen()
      expect(controls.get('input[inputmode=numeric]').element.required).to.equal(true)
      expect(controls.get('input[type=datetime-local]').element.required).to.equal(true)
      expect(controls.get('input[value=a1]').element.type).to.equal('checkbox')
      await click('手动选人'); expectOpen()
      await controls.get('select').setValue('a0')
      await click('推荐搭配'); expectOpen()
      expect(controls.get('select').element.value).to.equal('a0')
      expect(writes).to.be.empty
    } finally { wrapper.unmount() }
  })
  it('allows both external candidates, handles manual and recommended refusals, refreshes without swapping or posting and returns', async () => {
    const pages = [externalPage, { ...externalPage, items: [...externalPage.items].reverse() }]
    const urls = []
    const { wrapper, calls, writes, click } = await openOrder(pages, req => { urls.push(req.url); return committed(refused) })
    try {
      await click('手动选人')
      const selects = wrapper.findAll('select')
      expect(wrapper.text()).to.include('以分工预览为准')
      for (const select of selects.slice(2)) {
        const people = select.findAll('option').slice(1)
        expect(people).to.have.length(2)
        for (const person of people) {
          expect(person.text()).to.include('对外接单').and.include('暂不能单人承办')
          expect(person.element.disabled).to.equal(false)
        }
      }
      await selects[1].setValue('0'); await selects[2].setValue('a0'); await selects[3].setValue('a1')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(writes[0]).to.deep.include({ mode: 'MANUAL', preferences: assignments })
      expectRefusal(wrapper)
      await click('刷新人选')
      expect(calls).to.deep.equal([{ pageSize: 50 }, { pageSize: 50 }])
      expect(writes).to.have.length(1)
      expect(selects.map(s => s.element.value)).to.deep.equal([template.template, '0', 'a0', 'a1'])
      expectRefusal(wrapper)
      await click('推荐搭配')
      expectRefusal(wrapper)
      await selects[2].setValue(''); await selects[3].setValue('')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(writes[1]).to.deep.include({ mode: 'RECOMMENDED', preferences: [] })
      expectRefusal(wrapper)
      await click('返回事项')
      expect(wrapper.get('dialog').element.open).to.equal(false)
      expect(wrapper.find('form').exists()).to.equal(false)
      expect(wrapper.emitted('exclusive').at(-1)).to.deep.equal([false])
      expect(urls).to.deep.equal(['/tasks/t/team/previews', '/tasks/t/team/previews'])
      expect(calls).to.have.length(2)
    } finally { wrapper.unmount() }
  })
  for (const stage of ['previews', 'mandate-previews']) {
    it(`stops recruitment on a committed refusal at ${stage}, without offering the sample or an authorization`, async () => {
      const routes = []
      const { wrapper, writes } = await openOrder([externalPage], req => {
        routes.push(req.url.split('/').at(-1))
        return committed(routes.at(-1) === stage ? refused : feeQuote(req.data))
      })
      try {
        await chooseMandate(wrapper)
        await wrapper.get('form').trigger('submit'); await flushPromises()
        expectRefusal(wrapper)
        expect(writes[0]).to.deep.include({ mode: 'MANUAL', preferences: assignments })
        expect(routes).to.deep.equal(stage === 'previews' ? ['previews'] : ['previews', 'mandate-previews'])
        expect(wrapper.get('input[value="a1"]').element.checked).to.equal(true)
      } finally { wrapper.unmount() }
    })
  }
  it('retires the direct quote on a same-version refresh and never carries a refusal into an unknown outcome', async () => {
    const results = [body => committed(feeQuote(body)), () => committed(refused), () => { throw missing() }]
    const { wrapper, writes, click } = await openOrder([externalPage, externalPage], req => results.shift()(req.data))
    try {
      await wrapper.findAll('select')[1].setValue('0')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(wrapper.text()).to.include('确认分工并预占 160 文')
      await click('刷新人选')
      expect(writes).to.have.length(1)
      expect(wrapper.text()).not.to.include('160 文')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expectRefusal(wrapper)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(wrapper.text()).to.include('查询原操作').and.not.include('未占款')
      expect(writes).to.have.length(3)
    } finally { wrapper.unmount() }
  })
  it('confirms a new recommendation beyond the refreshed picker page without overriding an explicit lead', async () => {
    const pages = [peoplePage(candidates), peoplePage([candidates[0]], 'a0')]
    const paths = []
    const { wrapper, writes, calls, click } = await openOrder(pages, req => {
      paths.push(req.url)
      if (req.url.endsWith('/confirmations')) throw Object.assign(new Error(), { status: 409, code: 'PLAN_STALE' })
      return committed({ ...feeQuote(req.data), quoteId: 'new-quote' })
    })
    try {
      await wrapper.findAll('select')[1].setValue('0')
      await wrapper.get('.preference-toggle').trigger('click')
      await wrapper.get('[aria-label="社群文案人选"]').setValue('a0')
      await click('刷新人选')
      expect(wrapper.text()).not.to.include('核对人选')
      expect(writes).to.be.empty
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(writes[0]).to.deep.include({ mode: 'RECOMMENDED', preferences: [assignments[0]] })
      expect(wrapper.get('.terms').text()).to.include('乙').and.include('160 文')
      expect(writes).to.have.length(1)
      await click('确认分工并预占 160 文')
      expect(paths).to.deep.equal(['/tasks/t/team/previews', '/tasks/t/team/confirmations'])
      expect(writes[1]).to.deep.include({ assignments, quoteId: 'new-quote' })
      expect(wrapper.text()).to.include('方案或人选已变').and.not.include('确认分工并预占')
      expect(calls).to.have.length(2)
      expect(sessionStorage.length).to.equal(0)
    } finally { wrapper.unmount() }
  })
  it('does not ask for a new choice after an unselected provider leaves', async () => {
    const { wrapper, writes, click } = await openOrder([peoplePage([...candidates, third]), peoplePage(candidates)], () => committed(refused))
    try {
      await wrapper.findAll('select')[1].setValue('0')
      await click('刷新人选')
      expect(wrapper.find('[role="alert"]').exists()).to.equal(false)
      expect(wrapper.get('.preference-toggle').attributes('aria-expanded')).to.equal('false')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(writes).to.have.length(1)
      expect(writes[0].preferences).to.deep.equal([])
      expectRefusal(wrapper)
    } finally { wrapper.unmount() }
  })
  it('waits for a chosen assistant on a later page and restores the same choice without submitting', async () => {
    const { wrapper, writes, click, calls } = await openOrder([peoplePage(candidates), peoplePage([candidates[0]], 'a0'), peoplePage([candidates[1]])], () => committed(refused))
    try {
      await wrapper.findAll('select')[1].setValue('0')
      await wrapper.get('.preference-toggle').trigger('click')
      const assistant = wrapper.get('[aria-label="分镜脚本人选"]')
      await assistant.setValue('a1'); await click('刷新人选')
      expect(assistant.element.selectedOptions[0].textContent).to.equal('待加载')
      expect(wrapper.get('button.primary').element.disabled).to.equal(true)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      await click('加载更多可接单好汉')
      expect(calls.at(-1)).to.deep.equal({ pageSize: 50, afterAgentId: 'a0' })
      expect(assistant.element.value).to.equal('a1')
      expect(assistant.element.selectedOptions[0].disabled).to.equal(false)
      expect(wrapper.text()).not.to.include('核对人选')
      expect(writes).to.be.empty
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(writes).to.have.length(1)
      expect(writes[0].preferences).to.deep.equal([assignments[1]])
    } finally { wrapper.unmount() }
  })
  it('blocks a missing alternate until the buyer clears it or disables replacements', async () => {
    const { wrapper, writes, click } = await openOrder([peoplePage([...candidates, third]), peoplePage(candidates)], () => committed(refused))
    try {
      await wrapper.findAll('select')[1].setValue('0')
      await wrapper.get('.preference-toggle').trigger('click')
      const auto = wrapper.findAll('input[type=checkbox]').at(-1)
      await auto.setValue(true)
      const alternate = wrapper.findAll('.team-preferences fieldset')[1].findAll('select')[1]
      await alternate.setValue('a2')
      await wrapper.get('input[type=datetime-local]').setValue(new Date(Date.now() + 86400000).toISOString().slice(0, 16))
      await click('刷新人选')
      expect(alternate.element.selectedOptions[0].textContent).to.equal('请重新选择')
      expect(wrapper.get('button.primary').element.disabled).to.equal(true)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(writes).to.be.empty
      await auto.setValue(false)
      expect(wrapper.text()).not.to.include('核对人选')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(writes).to.have.length(1)
      expect(writes[0].replacementPolicy).to.deep.include({ enabled: false, alternates: [] })
    } finally { wrapper.unmount() }
  })
  it('reloads exhausted candidates on explicit refresh and reopen, keeping the order and still-valid picks', async () => {
    const { wrapper, calls, writes, click, ids } = await openOrder([
      peoplePage(candidates.slice(0, 1)), peoplePage(candidates), peoplePage(candidates.slice(1)), peoplePage(candidates)
    ])
    try {
      expect(ids()).to.deep.equal(['a0'])
      await click('手动选人')
      const selects = wrapper.findAll('select')
      await selects[1].setValue('0'); await selects[2].setValue('a0')
      await click('刷新人选')
      expect(ids()).to.deep.equal(['a0', 'a1'])
      expect(selects[2].element.value).to.equal('a0')
      await selects[3].setValue('a1')
      await click('刷新人选')
      expect(ids()).to.deep.equal(['a1'])
      expect(selects[2].element.selectedOptions[0].disabled).to.equal(true)
      expect(selects[2].element.selectedOptions[0].textContent).to.equal('请重新选择')
      expect(selects[2].text()).not.to.include('甲')
      expect([selects[0], selects[1], selects[3]].map(s => s.element.value)).to.deep.equal([template.template, '0', 'a1'])
      expect(wrapper.text()).to.include('核对人选')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(writes).to.be.empty
      await wrapper.get('dialog').trigger('close'); await openDelivery(wrapper)
      await wrapper.get('select').setValue(template.template)
      expect(ids()).to.deep.equal(['a0', 'a1'])
      expect(calls).to.deep.equal(Array.from({ length: 4 }, () => ({ pageSize: 50 })))
    } finally { wrapper.unmount() }
  })
  for (const failure of ['refused', 'invalid', 'overlap']) {
    it(`discards an unverified page chain and restores manual choices only after a fresh read (${failure})`, async () => {
      const bad = failure === 'refused' ? Object.assign(new Error('private'), { status: 403 })
        : failure === 'invalid' ? null : peoplePage([candidates[0], third])
      const { wrapper, writes, calls, click, ids } = await openOrder([
        peoplePage(candidates, 'a1'), bad, peoplePage([candidates[1]], 'a1'), peoplePage([candidates[0]])
      ])
      try {
        await click('手动选人')
        const [, source, lead, helper] = wrapper.findAll('select')
        await source.setValue('0'); await lead.setValue('a0'); await helper.setValue('a1')
        await click('加载更多可接单好汉')
        expect(ids()).to.be.empty
        expect(wrapper.text()).to.include('名单未能核实').and.not.include('private')
        expect(lead.element.selectedOptions[0].textContent).to.equal('待加载')
        expect(wrapper.get('button.primary').element.disabled).to.equal(true)
        await wrapper.get('form').trigger('submit'); await flushPromises()
        expect(calls).to.have.length(2)
        await click('重新加载人选')
        expect(ids()).to.deep.equal(['a1'])
        expect(wrapper.get('button.primary').element.disabled).to.equal(true)
        await click('加载更多可接单好汉')
        expect(calls.map(p => p.afterAgentId)).to.deep.equal([undefined, 'a1', undefined, 'a1'])
        expect([source, lead, helper].map(s => s.element.value)).to.deep.equal(['0', 'a0', 'a1'])
        expect(wrapper.get('button.primary').element.disabled).to.equal(false)
        expect(writes).to.be.empty
      } finally { wrapper.unmount() }
    })
  }
  it('waits for the final page after a failed read, keeps valid checks and retires the old authorization', async () => {
    const pages = [peoplePage([...candidates, third]), peoplePage([candidates[0]], 'a0'), Object.assign(new Error(), { status: 503 }), peoplePage([candidates[1]])]
    const posts = []
    const api = { get: async () => {
      const page = pages.shift()
      if (page instanceof Error) throw page
      return page
    }, execute: async req => {
      if (req.method === 'GET') return envelope(mandateOptions)
      posts.push(req.data)
      const result = req.url.endsWith('/mandate-previews') ? scopePreview(req.data) : feeQuote(req.data)
      return envelope({ ...result, state: 'COMMITTED', operationId: 'op' })
    } }
    const wrapper = mount(delivery({ api }), { props: { ...props(), assignable: true } })
    const click = async text => {
      await wrapper.findAll('button').find(b => b.text() === text).trigger('click'); await flushPromises()
    }
    try {
      await flushPromises(); await openDelivery(wrapper); await chooseMandate(wrapper)
      await wrapper.get('input[value="a2"]').setValue(true)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(wrapper.text()).to.include('确认授权主责招募一次')
      await click('刷新人选')
      expect(wrapper.text()).not.to.include('确认授权主责招募一次')
      await click('加载更多可接单好汉')
      expect(wrapper.text()).to.include('未能读取')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(posts).to.have.length(2)
      await click('重试加载更多')
      expect(wrapper.text()).to.include('协办').and.include('已移除').and.include('重新预览')
      expect(wrapper.get('input[value="a1"]').element.checked).to.equal(true)
      expect(wrapper.get('input[value="a0"]').element.checked).to.equal(false)
      expect(wrapper.get('[aria-label="社群文案人选"]').element.value).to.equal('a0')
      expect(posts).to.have.length(2)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(posts).to.have.length(4)
      expect(posts[3].allowedCandidates).to.deep.equal(assignments.map(row => ({ template: template.template, ...row })))
      expect(wrapper.text()).to.include('确认授权主责招募一次')
    } finally { wrapper.unmount() }
  })
  it('does not substitute another assistant when the last checked choice disappears', async () => {
    const { wrapper, team, calls } = mandateOrder()
    try {
      await chooseMandate(wrapper)
      team.candidates = [candidates[0], third]; team.more = false
      await Vue.nextTick()
      expect(wrapper.text()).to.include('已移除').and.include('重新预览')
      expect(wrapper.get('input[value="a2"]').element.checked).to.equal(false)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(calls).to.be.empty
      expect(wrapper.text()).to.include('请选择主责和每项协办候选')
    } finally { wrapper.unmount() }
  })
  it('ignores a late page from before refresh, including its loading flag and cursor', async () => {
    let finishOld, finishNew
    const { wrapper, click, calls, ids } = await openOrder([
      peoplePage(candidates.slice(0, 1), 'a0'), new Promise(resolve => { finishOld = resolve }),
      new Promise(resolve => { finishNew = resolve })
    ])
    try {
      await click('加载更多可接单好汉'); await click('刷新人选')
      expect(calls).to.deep.equal([{ pageSize: 50 }, { pageSize: 50, afterAgentId: 'a0' }, { pageSize: 50 }])
      finishOld(peoplePage([{ ...candidates[0], agentId: 'old' }], 'old')); await flushPromises()
      expect(wrapper.text()).to.include('读取中…')
      finishNew(peoplePage(candidates.slice(1))); await flushPromises()
      expect(ids()).to.deep.equal(['a1'])
      expect(wrapper.text()).not.to.include('加载更多可接单好汉')
      await wrapper.setProps({ task: { ...props().task, taskVersion: '8' } }); await flushPromises()
      expect(wrapper.get('dialog').element.open).to.equal(true)
      expect(calls).to.have.length(3)
    } finally { wrapper.unmount() }
  })
  it('counts distinct source files before showing people and restores only valid selections', async () => {
    const { wrapper, team, calls } = mandateOrder()
    const notice = { template: 'notice:1', goals: ['basis', 'notice'], slots: ['base', 'change'], sourceSlots: ['base', 'change'] }
    const [base] = options.files, change = { ...base, fileId: 'change' }
    const files = async files => { team.options = { ...options, templates: [notice], files }; await Vue.nextTick() }
    try {
      await files([])
      await wrapper.get('select').setValue(notice.template)
      expect(wrapper.get('[role=status]').text()).to.include('还需 2 份文字资料').and.include('初版、变更单各一份')
      expect(wrapper.find('button, input').exists()).to.equal(false)
      await files([base, { ...base, version: '3' }])
      expect(wrapper.get('[role=status]').text()).to.include('还需 1 份文字资料')
      await wrapper.get('form').trigger('submit')
      await files([base, change])
      await wrapper.findAll('select')[1].setValue('0'); await wrapper.findAll('select')[2].setValue('1')
      await files([base])
      expect(wrapper.text()).to.include('所选资料已变化').and.include('还需 1 份文字资料')
      expect(wrapper.find('.team-preferences, .primary').exists()).to.equal(false)
      await wrapper.get('form').trigger('submit')
      await files([{ ...change, version: '3' }, base])
      const [, first, second] = wrapper.findAll('select')
      expect(first.element.value).to.equal('1'); expect(second.element.value).to.equal('-1')
      await wrapper.get('form').trigger('submit'); expect(calls).to.be.empty
      await second.setValue('0'); await wrapper.get('form').trigger('submit')
      expect(calls.map(c => c.op)).to.deep.equal(['PREVIEW'])
      expect(calls[0].body.sources.map(s => [s.slot, s.version])).to.deep.equal([['base', '2'], ['change', '3']])
    } finally { wrapper.unmount() }
  })
  it('offers a brief-only preview without asking for an optional second file', async () => {
    const { wrapper, team, calls } = mandateOrder()
    try {
      team.options = { ...options, templates: [{ ...template, sourceSlots: ['brand', 'brief'] }] }
      await wrapper.get('select').setValue(template.template)
      expect(wrapper.text()).to.include('共同简报').and.not.include('品牌限制')
      await wrapper.findAll('select')[1].setValue('0'); await wrapper.get('form').trigger('submit')
      expect(calls.map(c => c.body.sources.map(s => s.slot))).to.deep.equal([['brief']])
    } finally { wrapper.unmount() }
  })
  it('keeps both notice sources bound to their original roles across a reordered refresh', async () => {
    const notice = { template: 'notice:1', goals: ['basis', 'notice'], slots: ['base', 'change'], sourceSlots: ['base', 'change'] }
    const files = notice.sourceSlots.map((slot, i) => ({ fileId: slot, name: '通知', version: '1', sha256: String(i).repeat(64) }))
    let current = files
    const writes = []
    const api = { get: async () => peoplePage(candidates), execute: async req => {
      if (req.method === 'GET') return envelope({ ...options, templates: [notice], files: current })
      writes.push(req.data); return committed(refused)
    } }
    const wrapper = mount(delivery({ api }), { props: { ...props(), assignable: true } })
    try {
      await flushPromises(); await openDelivery(wrapper)
      await wrapper.get('select').setValue(notice.template)
      const selects = wrapper.findAll('select').slice(1, 3)
      await selects[0].setValue('0'); await selects[1].setValue('1')
      current = [{ ...files[1] }, { ...files[0], name: '初版' }]
      await wrapper.findAll('button').find(b => b.text() === '刷新人选').trigger('click'); await flushPromises()
      const refreshed = wrapper.findAll('select').slice(1, 3)
      expect(wrapper.get('select').element.value).to.equal(notice.template)
      expect(refreshed.map(s => s.element.value)).to.deep.equal(['1', '0'])
      expect(refreshed[0].element.selectedOptions[0].textContent).to.include('初版')
      expect(writes).to.be.empty
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(writes).to.have.length(1)
      expect(writes[0].sources).to.deep.equal(files.map(({ fileId, version, sha256 }) => ({ slot: fileId, fileId, version, sha256 })))
    } finally { wrapper.unmount() }
  })
  for (const field of ['fileId', 'version', 'sha256']) {
    it(`retires the unsigned quote when a selected source changes ${field} at the same position`, async () => {
      const { wrapper, team, calls } = mandateOrder()
      try {
        await chooseMandate(wrapper)
        await wrapper.get('form').trigger('submit'); await flushPromises()
        expect(wrapper.text()).to.include('确认授权主责招募一次')
        const revised = { ...options.files[0], [field]: field === 'sha256' ? 'b'.repeat(64) : '3' }
        team.options = { ...mandateOptions, files: [revised] }; await Vue.nextTick()
        expect(wrapper.text()).to.include('所选资料已变化').and.not.include('确认授权主责招募一次')
        const file = wrapper.findAll('select')[1]
        expect(file.element.selectedOptions[0].textContent).to.equal('请重新选择资料')
        expect(wrapper.get('button.primary').element.disabled).to.equal(true)
        await wrapper.get('form').trigger('submit'); await flushPromises()
        expect(calls.map(c => c.op)).to.deep.equal(['PREVIEW', 'MANDATE_PREVIEW'])
        await file.setValue('0')
        expect(wrapper.text()).not.to.include('所选资料已变化')
        await wrapper.get('form').trigger('submit'); await flushPromises()
        expect(calls.map(c => c.op)).to.deep.equal(['PREVIEW', 'MANDATE_PREVIEW', 'PREVIEW', 'MANDATE_PREVIEW'])
        expect(calls[3].body.sources[0][field]).to.equal(revised[field])
      } finally { wrapper.unmount() }
    })
  }
  it('requires an explicit clear when a selected optional brand file disappears', async () => {
    const { wrapper, team, calls } = mandateOrder()
    const campaign = { ...template, sourceSlots: ['brand', 'brief'] }
    const brand = { ...options.files[0], fileId: 'brand', name: '品牌' }
    try {
      team.options = { ...options, templates: [campaign], files: [brand, ...options.files] }
      await wrapper.get('select').setValue(campaign.template)
      const [, required, optional] = wrapper.findAll('select')
      expect(required.element.required).to.equal(true); expect(optional.element.required).to.equal(false)
      await optional.setValue('0'); await required.setValue('1')
      team.options = { ...team.options, files: options.files }; await Vue.nextTick()
      expect(optional.element.selectedOptions[0].disabled).to.equal(true)
      expect(required.element.value).to.equal('0')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(calls).to.be.empty
      await optional.setValue('')
      expect(wrapper.get('button.primary').element.disabled).to.equal(false)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(calls).to.have.length(1)
      expect(calls[0].body.sources).to.deep.equal([{ slot: 'brief', fileId: 'f', version: '2', sha256: 'a'.repeat(64) }])
    } finally { wrapper.unmount() }
  })
  it('withdraws recruitment terms when the catalogue grows but preserves the selected file and people', async () => {
    const { wrapper, team, calls } = mandateOrder()
    try {
      await chooseMandate(wrapper)
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(wrapper.text()).to.include('确认授权主责招募一次')
      team.options = { ...mandateOptions, files: [{ ...options.files[0], fileId: 'more' }, ...options.files] }
      await Vue.nextTick()
      expect(wrapper.text()).not.to.include('确认授权主责招募一次').and.not.to.include('所选资料已变化')
      expect(wrapper.findAll('select')[1].element.value).to.equal('1')
      expect(wrapper.get('[aria-label="社群文案人选"]').element.value).to.equal('a0')
      expect(wrapper.get('input[value="a1"]').element.checked).to.equal(true)
      expect(calls.map(c => c.op)).to.deep.equal(['PREVIEW', 'MANDATE_PREVIEW'])
    } finally { wrapper.unmount() }
  })
  function quotedOrder () {
    const api = { get: async () => peoplePage(candidates), execute: async req => req.method === 'GET'
      ? envelope(options) : envelope({ ...feeQuote(req.data), state: 'COMMITTED', operationId: 'op' }) }
    const wrapper = mount(delivery({ api }), { props: { ...props(), assignable: true } })
    const preview = async () => {
      await flushPromises(); await openDelivery(wrapper)
      await wrapper.get('select').setValue(template.template)
      await wrapper.findAll('select')[1].setValue('0')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(wrapper.text()).to.include('确认分工并预占 160 文')
      return wrapper.get('dialog').element
    }
    return { wrapper, api, preview }
  }
  it('coalesces edits during a team read and never restores old files, people or price', async () => {
    const { wrapper, api, preview } = quotedOrder()
    const writes = [], reads = []
    let release, people = 0
    const delayed = new Promise(resolve => { release = resolve })
    const current = { ...options, taskVersion: '9', requirementRevision: '5',
      files: [{ ...options.files[0], name: '新资料', fileId: 'new', version: '4' }] }
    try {
      const dialog = await preview()
      api.execute = async req => {
        if (req.method === 'POST') { writes.push(req.data); return committed(refused) }
        reads.push(req.url)
        if (reads.length === 1) return delayed
        return envelope(reads.length === 2 ? { ...options, taskVersion: '8' } : current)
      }
      api.get = async () => { people++; return peoplePage([third]) }
      window.dispatchEvent(new window.Event('online'))
      for (const taskVersion of ['8', '9']) {
        await wrapper.setProps({ task: { id: 't', taskVersion } })
        expect(wrapper.find('form').exists()).to.equal(false)
        expect(wrapper.text()).not.to.match(/160 文|简报|确认分工/)
      }
      expect(reads).to.have.length(1)
      release(envelope(options)); await flushPromises()
      expect(reads).to.deep.equal(Array(2).fill('/tasks/t/team/options'))
      expect(wrapper.get('dialog').element).to.equal(dialog)
      expect(dialog.open).to.equal(true)
      expect(wrapper.text()).to.include('需求已更新，请刷新分工。')
      expect(wrapper.find('form').exists()).to.equal(false)
      expect(people).to.equal(0); expect(writes).to.be.empty
      await wrapper.findAll('button').find(b => b.text() === '刷新').trigger('click'); await flushPromises()
      expect(reads).to.have.length(3); expect(people).to.equal(1); expect(writes).to.be.empty
      expect(wrapper.get('form select').element.value).to.equal('')
      await wrapper.get('form select').setValue(template.template)
      const files = wrapper.findAll('select')[1].findAll('option').map(o => o.text())
      expect(files).to.deep.equal(['请选择资料', '新资料 · 第 4 版'])
      const choices = wrapper.findAll('.team-preferences select')
      expect(choices).to.have.length(2)
      for (const choice of choices) expect(choice.findAll('option').map(o => o.element.value)).to.deep.equal(['', third.agentId])
      await wrapper.findAll('select')[1].setValue('0')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      expect(writes).to.have.length(1)
      expect(writes[0]).to.include({ taskVersion: '9', requirementRevision: '5' })
      expect(writes[0].sources[0]).to.include({ fileId: 'new', version: '4' })
    } finally { wrapper.unmount() }
  })
  it('keeps the highest unsigned version per scope without polling or losing integer precision', async () => {
    const p = props(), scope = Vue.effectScope(), calls = []
    p.task.taskVersion = '9007199254740993'
    let version = '9007199254740992'
    const api = { execute: async req => { calls.push(req.method); return envelope({ ...options, taskVersion: version }) } }
    const team = scope.run(() => useHallTeamDelivery(p, { api }))
    try {
      await flushPromises()
      expect(team.options.value).to.equal(null); expect(team.locked.value).to.equal(true)
      expect(team.submit('PREVIEW', {})).to.equal(undefined)
      version = '9007199254740994'; await team.check()
      expect(team.options.value.taskVersion).to.equal(version)
      version = '9007199254740993'; await team.check()
      expect(team.options.value).to.equal(null); expect(team.versionLag.value).to.equal(true)
      version = '0'; p.task = { id: 't', taskVersion: version }; p.identityScope = 'other'; await flushPromises()
      expect(team.options.value.taskVersion).to.equal('0'); expect(team.locked.value).to.equal(false)
      expect(calls).to.deep.equal(Array(4).fill('GET'))
    } finally { scope.stop() }
  })
  it('drops a late preview after an edit without posting again or leaving a receipt', async () => {
    const p = props(), scope = Vue.effectScope(), calls = []
    let release
    const api = { execute: async req => {
      calls.push(req.method)
      if (req.method === 'POST') return new Promise(resolve => { release = resolve })
      return envelope({ ...options, taskVersion: p.task.taskVersion })
    } }
    const team = scope.run(() => useHallTeamDelivery(p, { api }))
    try {
      await flushPromises()
      const post = team.submit('PREVIEW', { taskVersion: '7' })
      p.task.taskVersion = '8'; await Vue.nextTick()
      release(committed(view)); expect(await post).to.equal(undefined); await flushPromises()
      expect(team.receipt.value).to.equal(null); expect(team.pending.value).to.equal(null)
      expect(team.options.value.taskVersion).to.equal('8'); expect(calls).to.deep.equal(['GET', 'POST', 'GET'])
    } finally { scope.stop() }
  })
  it('keeps the same dialog but retires the old quote before refreshed task options arrive', async () => {
    const { wrapper, api, preview } = quotedOrder()
    try {
      const dialog = await preview()
      await wrapper.setProps({ task: { ...props().task } })
      expect(dialog.open).to.equal(true)
      expect(wrapper.text()).to.include('确认分工并预占 160 文')
      let finish
      api.execute = () => new Promise(resolve => { finish = resolve })
      await wrapper.setProps({ task: { ...props().task, taskVersion: '8' } })
      expect(dialog.open).to.equal(true)
      expect(wrapper.text()).not.to.include('确认分工并预占')
      finish(envelope({ ...options, taskVersion: '8' })); await flushPromises()
      expect(wrapper.get('dialog').element).to.equal(dialog)
      expect(dialog.open).to.equal(true)
      expect(wrapper.get('form select').element.value).to.equal('')
      expect(wrapper.text()).not.to.include('确认分工并预占')
    } finally { wrapper.unmount() }
  })
  for (const patch of [
    { identityScope: 'other' }, { epoch: 2 }, { task: { ...props().task, id: 'other' } }, { thread: 'other' }, { active: false }
  ]) {
    it(`closes the order and drops its quote on a change of ${Object.keys(patch)[0]}`, async () => {
      const { wrapper, api, preview } = quotedOrder()
      try {
        const dialog = await preview()
        api.execute = async () => envelope({ ...options, taskId: patch.task?.id || 't' })
        await wrapper.setProps(patch); await flushPromises()
        expect(dialog.open).to.equal(false)
        if (patch.active === false) { await wrapper.setProps({ active: true }); await flushPromises() }
        expect(wrapper.get('dialog').element.open).to.equal(false)
        expect(wrapper.find('dialog .body').exists()).to.equal(false)
        await openDelivery(wrapper)
        expect(wrapper.get('form select').element.value).to.equal('')
        expect(wrapper.text()).not.to.include('确认分工并预占')
      } finally { wrapper.unmount() }
    })
  }
  it('does not fetch a candidate list on an unresolved lookup or a signed refresh', async () => {
    const deps = lostOperation(), reads = []
    deps.api.get = async url => { reads.push(url); return peoplePage(candidates) }
    sessionStorage.setItem('cyf.hall.team-2:["owner","t"]', JSON.stringify({ op: 'MANDATE', key: '0123456789abcdef' }))
    const wrapper = mount(delivery(deps), { props: { ...props(), assignable: true } })
    try {
      await flushPromises(); await openDelivery(wrapper)
      await wrapper.findAll('button').find(b => b.text() === '查询原操作').trigger('click'); await flushPromises()
      expect(reads).to.be.empty
      deps.api.execute = async req => {
        if (req.url.endsWith('/request')) return envelope({ state: 'COMMITTED', operationId: 'op' })
        return req.url.endsWith('/options') ? envelope({ ...options, activePlan: true }) : envelope({ ...view, holdState: 'CAPTURED', status: 'completed' })
      }
      await wrapper.findAll('button').find(b => b.text() === '查询原操作').trigger('click'); await flushPromises()
      await wrapper.findAll('button').find(b => b.text() === '刷新').trigger('click'); await flushPromises()
      expect(wrapper.text()).to.include('分工进展')
      expect(reads).to.be.empty
    } finally { wrapper.unmount() }
  })
  function recruitment () {
    const calls = [], opened = []
    const state = { status: 'ACTIVE', expiresAtMs: String(Date.now() + 60000) }
    const api = { get: async () => peoplePage(candidates), execute: async req => {
      calls.push(req)
      if (req.url.endsWith('/options')) return envelope({ ...options, activePlan: Boolean(state.activePlan),
        ...(!state.activePlan && state.status === 'ACTIVE' ? { activeMandateId: 'm' } : {}) })
      if (req.url.endsWith('/mandates/m')) return envelope({ mandateId: 'm', mandateVersion: '1', status: state.status, expiresAtMs: state.expiresAtMs })
      if (req.url.endsWith('/team')) return envelope({ ...view, holdState: state.holdState, status: state.holdState === 'HELD' ? 'running' : 'completed' })
      if (req.url.endsWith('/revocations')) state.status = state.revokeStatus || 'CONSUMED'
      return envelope({ state: 'COMMITTED', operationId: 'op', mandateId: 'm', status: state.status })
    } }
    const stream = () => ({ open: args => opened.push(args), close () {} })
    return { api, stream, calls, opened, state }
  }
  const ownerSlot = 'cyf.hall.team-2:["owner","t"]'
  const unavailable = () => Object.assign(new Error('unavailable'), { status: 503 })
  it('does not retire recovery, active recruitment or a signed team for newer options', async () => {
    const deps = recruitment(), execute = deps.api.execute
    sessionStorage.setItem(ownerSlot, JSON.stringify({ op: 'MANDATE', key: '0123456789abcdef' }))
    let offline = true
    deps.api.execute = async req => {
      if (offline && req.url.endsWith('/request')) throw unavailable()
      return execute(req)
    }
    const wrapper = mount(delivery(deps), { props: { ...props(), assignable: true, task: { id: 't', taskVersion: '6' } } })
    try {
      await flushPromises()
      const button = () => wrapper.get('section.team > button').text()
      expect(button()).to.equal('核对原操作')
      offline = false
      window.dispatchEvent(new window.Event('online')); await flushPromises()
      expect(button()).to.equal('查看招募授权')
      deps.state.status = 'CONSUMED'; deps.state.holdState = 'HELD'
      window.dispatchEvent(new window.Event('online')); await flushPromises()
      expect(button()).to.include('分工进展')
      expect(wrapper.emitted('newer-version')).to.equal(undefined)
      expect(wrapper.emitted('exclusive').at(-1)).to.deep.equal([true])
      expect(deps.calls.every(r => r.method === 'GET')).to.equal(true)
    } finally { wrapper.unmount() }
  })
  it('keeps active recruitment and a consumed signed snapshot reachable despite older options', async () => {
    const deps = recruitment(), p = props(), scope = Vue.effectScope()
    p.task.taskVersion = '8'
    const team = scope.run(() => useHallTeamDelivery(p, deps))
    try {
      await flushPromises()
      expect(team.mandate.value.status).to.equal('ACTIVE'); expect(team.locked.value).to.equal(false)
      deps.state.status = 'CONSUMED'; deps.state.holdState = 'HELD'
      await team.check()
      expect(team.snapshot.value.planId).to.equal(view.planId); expect(team.versionLag.value).to.equal(false)
      expect(deps.calls.map(r => r.method)).to.deep.equal(Array(5).fill('GET'))
    } finally { scope.stop() }
  })
  it('requires a current read before clearing an old pending preview during version lag', async () => {
    const p = props(), scope = Vue.effectScope(), calls = []
    const saved = JSON.stringify({ op: 'PREVIEW', key: '0123456789abcdef' })
    sessionStorage.setItem(ownerSlot, saved); p.task.taskVersion = '8'
    const api = { execute: async req => {
      calls.push(req)
      if (req.url.endsWith('/request')) return committed(view)
      return envelope({ ...options, taskVersion: calls.length === 2 ? '7' : '8' })
    } }
    const team = scope.run(() => useHallTeamDelivery(p, { api }))
    try {
      await flushPromises()
      expect(sessionStorage.getItem(ownerSlot)).to.equal(saved); expect(team.locked.value).to.equal(true)
      await team.check()
      expect(sessionStorage.getItem(ownerSlot)).to.equal(null); expect(team.receipt.value).to.equal(null)
      expect(calls.map(r => r.method)).to.deep.equal(Array(4).fill('GET'))
      expect(calls[0].headers['Idempotency-Key']).to.equal(calls[2].headers['Idempotency-Key'])
    } finally { scope.stop() }
  })
  it('keeps the same MANDATE lookup reachable on a cold mount when options fails after COMMITTED', async () => {
    const saved = JSON.stringify({ op: 'MANDATE', key: '0123456789abcdef' })
    sessionStorage.setItem(ownerSlot, saved)
    const deps = recruitment(), execute = deps.api.execute
    let offline = true
    deps.api.execute = async req => {
      if (offline && req.url.endsWith('/options')) throw unavailable()
      return execute(req)
    }
    const wrapper = mount(delivery(deps), { props: props() })
    try {
      await flushPromises()
      expect(sessionStorage.getItem(ownerSlot)).to.equal(saved)
      expect(wrapper.get('section.team > button').text()).to.equal('核对原操作')
      expect(wrapper.emitted('exclusive').at(-1)).to.deep.equal([true])
      await openDelivery(wrapper)
      expect(wrapper.get('fieldset.content').attributes('disabled')).not.to.equal(undefined)
      expect(wrapper.text()).not.to.match(/撤回未使用授权|放弃本次预览/)
      offline = false
      await wrapper.findAll('button').find(b => b.text() === '查询原操作').trigger('click'); await flushPromises()
      expect(wrapper.text()).to.include('撤回未使用授权')
      expect(sessionStorage.getItem(ownerSlot)).to.equal(null)
      const reads = deps.calls.filter(r => r.url.endsWith('/operations/request'))
      expect(reads).to.have.length(2)
      for (const req of reads) expect(req.headers).to.include({ 'Team-Operation': 'MANDATE', 'Idempotency-Key': '0123456789abcdef' })
      expect(deps.calls.every(r => r.method === 'GET')).to.equal(true)
    } finally { wrapper.unmount() }
  })
  it('does not retire a different owner’s intent when an old post-refresh finishes late', async () => {
    const p = props(), scope = Vue.effectScope(), deps = recruitment(), execute = deps.api.execute
    const otherSlot = 'cyf.hall.team-2:["other","t"]', other = JSON.stringify({ op: 'CONFIRM', key: '0123456789abcdef' })
    sessionStorage.setItem(otherSlot, other)
    deps.state.status = null
    const team = scope.run(() => useHallTeamDelivery(p, deps))
    try {
      await flushPromises()
      let finish
      deps.api.execute = async req => {
        if (req.url.endsWith('/options') && p.identityScope === 'owner') return new Promise(resolve => { finish = resolve })
        if (req.url.endsWith('/request')) throw missing()
        return execute(req)
      }
      deps.state.status = 'ACTIVE'
      const post = team.submit('MANDATE', {})
      await flushPromises()
      const saved = sessionStorage.getItem(ownerSlot)
      expect(JSON.parse(saved).op).to.equal('MANDATE')
      deps.state.status = null; p.identityScope = 'other'; await flushPromises()
      finish(envelope({ ...options, activeMandateId: 'm' })); await post
      expect(sessionStorage.getItem(ownerSlot)).to.equal(saved)
      expect(sessionStorage.getItem(otherSlot)).to.equal(other)
      expect(team.pending.value.op).to.equal('CONFIRM')
      expect(team.mandate.value).to.equal(null)
    } finally { scope.stop() }
  })
  for (const op of ['CONFIRM', 'SWAP_CONFIRM', 'CONTROL', 'ANSWER', 'REVISE', 'REVOKE']) {
    it(`retains the ${op} key until the signed snapshot is readable`, async () => {
      const saved = JSON.stringify({ op, key: '0123456789abcdef', ...(op === 'REVISE' ? { thread: 'original' } : {}) })
      sessionStorage.setItem(ownerSlot, saved)
      const scope = Vue.effectScope(), calls = []
      let offline = true
      const api = { execute: async req => {
        calls.push(req)
        if (req.url.endsWith('/request')) return envelope({ state: 'COMMITTED', operationId: 'op', status: 'CONSUMED' })
        if (req.url.endsWith('/options')) return envelope({ ...options, activePlan: true })
        if (offline) throw unavailable()
        return envelope({ ...view, holdState: 'CAPTURED' })
      } }
      const team = scope.run(() => useHallTeamDelivery(props(), { api, chat: api }))
      try {
        await flushPromises()
        expect(sessionStorage.getItem(ownerSlot)).to.equal(saved)
        expect(team.submit('PREVIEW', {})).to.equal(undefined)
        offline = false; await team.check()
        expect(team.snapshot.value.holdState).to.equal('CAPTURED')
        expect(sessionStorage.getItem(ownerSlot)).to.equal(null)
        const reads = calls.filter(r => r.url.endsWith('/request'))
        expect(reads).to.have.length(2)
        for (const req of reads) {
          expect(req.headers['Idempotency-Key']).to.equal('0123456789abcdef')
          if (op === 'REVISE') expect(req.url).to.equal('/conversations/original/team-revisions/request')
          else expect(req.headers['Team-Operation']).to.equal(op)
        }
        expect(calls.every(r => r.method === 'GET')).to.equal(true)
      } finally { scope.stop() }
    })
  }
  for (const holdState of ['HELD', 'CAPTURED']) {
    it(`does not contradict an immediate ${holdState} snapshot with the MANDATE receipt`, async () => {
      const deps = recruitment(), scope = Vue.effectScope()
      deps.state.status = null
      const team = scope.run(() => useHallTeamDelivery(props(), deps))
      try {
        await flushPromises()
        Object.assign(deps.state, { activePlan: true, holdState, status: 'ACTIVE' })
        await team.submit('MANDATE', {})
        expect(team.snapshot.value.holdState).to.equal(holdState)
        expect(team.notice.value).not.to.match(/等待招募|尚未预占/)
        expect(deps.opened).to.have.length(holdState === 'HELD' ? 1 : 0)
      } finally { scope.stop() }
    })
  }
  it('qualifies the last unsigned snapshot after lookup and refreshes recruitment without another write', async () => {
    const deps = recruitment()
    sessionStorage.setItem('cyf.hall.team-2:["owner","t"]', JSON.stringify({ op: 'MANDATE', key: '0123456789abcdef' }))
    const wrapper = mount(delivery(deps), { props: props() })
    try {
      await flushPromises(); await openDelivery(wrapper)
      expect(deps.calls[0].headers).to.include({ 'Team-Operation': 'MANDATE', 'Idempotency-Key': '0123456789abcdef' })
      expect(wrapper.text()).to.include('截至上次查询').and.include('尚未预占')
      expect(deps.opened).to.be.empty
      Object.assign(deps.state, { status: 'CONSUMED', holdState: 'HELD' })
      await wrapper.findAll('button').find(b => b.text() === '刷新招募进展').trigger('click'); await flushPromises()
      expect(wrapper.text()).to.include('已预占，尚未扣除').and.not.match(/等待招募|尚未预占|撤回未使用授权/)
      expect(deps.calls.every(r => r.method === 'GET')).to.equal(true)
      expect(deps.opened).to.have.length(1)
    } finally { wrapper.unmount() }
  })
  it('releases recruitment after a text-only edit in another tab and previews only the new revision', async () => {
    const deps = recruitment(), execute = deps.api.execute
    deps.api.execute = async req => {
      const response = await execute(req)
      if (req.url.endsWith('/options') && deps.state.status === 'SUPERSEDED') return { ...response, taskVersion: '8', requirementRevision: '4' }
      if (req.url.endsWith('/previews')) return committed(refused)
      return response
    }
    const wrapper = mount(delivery(deps), { props: { ...props(), assignable: true } })
    try {
      await flushPromises(); await openDelivery(wrapper)
      expect(wrapper.emitted('exclusive').at(-1)).to.deep.equal([true])
      expect(sessionStorage.getItem(`${ownerSlot}:mandate`)).to.equal('m')
      deps.state.status = 'SUPERSEDED'
      await wrapper.findAll('button').find(b => b.text() === '刷新招募进展').trigger('click'); await flushPromises()
      expect(deps.calls.slice(-2).map(r => r.url)).to.deep.equal(['/tasks/t/team/options', '/tasks/t/team/mandates/m'])
      expect(wrapper.text()).not.to.match(/撤回未使用授权|尚未预占|招募授权已过期/)
      expect(wrapper.emitted('exclusive').at(-1)).to.deep.equal([false])
      expect(sessionStorage.getItem(`${ownerSlot}:mandate`)).to.equal(null)
      expect(deps.calls.every(r => r.method === 'GET')).to.equal(true)
      await wrapper.get('form select').setValue(template.template)
      await wrapper.findAll('select')[1].setValue('0')
      await wrapper.get('form').trigger('submit'); await flushPromises()
      const writes = deps.calls.filter(r => r.method === 'POST')
      expect(writes.map(r => r.url)).to.deep.equal(['/tasks/t/team/previews'])
      expect(writes[0].data).to.include({ taskVersion: '8', requirementRevision: '4', mode: 'RECOMMENDED' })
    } finally { wrapper.unmount() }
  })
  it('only looks up a lost mandate preview and releases it on PLAN_STALE after a current read', async () => {
    const deps = lostOperation(stalePreview()), key = 'mandate-preview-001'
    sessionStorage.setItem(ownerSlot, JSON.stringify({ op: 'MANDATE_PREVIEW', key }))
    const wrapper = mount(delivery(deps), { props: { ...props(), assignable: true } })
    try {
      await flushPromises()
      expect(deps.calls.map(r => r.url)).to.deep.equal(['/tasks/t/team/operations/request', '/tasks/t/team/options'])
      expect(deps.calls[0].headers).to.include({ 'Team-Operation': 'MANDATE_PREVIEW', 'Idempotency-Key': key })
      expect(deps.calls.every(r => r.method === 'GET')).to.equal(true)
      expect(wrapper.emitted('exclusive').at(-1)).to.deep.equal([false])
      expect(sessionStorage.getItem(ownerSlot)).to.equal(null)
      expect(wrapper.get('section.team > button').text()).to.equal('比较分工办理')
    } finally { wrapper.unmount() }
  })
  it('rechecks long mandates at the timer limit without expiring early, and cancels the current slice', async () => {
    const limit = 2147483647, start = Date.now()
    let now = start, timer
    const clock = { Date: { now: () => now },
      setTimeout: (run, delay) => { timer = { run, delay }; return timer },
      clearTimeout: handle => { if (timer === handle) timer = null } }
    const mandate = { status: 'ACTIVE', serverTimeMs: String(start), expiresAtMs: String(start + limit + 60000) }
    const team = Vue.reactive({ mandate })
    const wrapper = mount(load('HallTeamDelivery', { useHallTeamDelivery: () => team }, clock), { props: props() })
    try {
      await openDelivery(wrapper)
      expect(timer.delay).to.equal(limit)
      now += limit + 1000; timer.run(); await Vue.nextTick()
      expect(timer.delay).to.equal(59000)
      expect(wrapper.text()).to.include('撤回未使用授权').and.not.include('已到授权截止时间')
      now += timer.delay; timer.run(); await Vue.nextTick()
      expect(wrapper.text()).to.include('已到授权截止时间').and.not.include('撤回未使用授权')
      team.mandate = { ...mandate }
      now += limit; timer.run()
      expect(timer.delay).to.equal(60000)
      team.mandate = null
      expect(timer).to.equal(null)
    } finally { wrapper.unmount() }
  })
  it('stops offering withdrawal at the server deadline and clears the unsigned message on expiry', async () => {
    const deps = recruitment()
    deps.state.expiresAtMs = String(Date.now() - 1000)
    sessionStorage.setItem('cyf.hall.team-2:["owner","t"]', JSON.stringify({ op: 'MANDATE', key: '0123456789abcdef' }))
    const wrapper = mount(delivery(deps), { props: { ...props(), assignable: true } })
    try {
      await flushPromises(); await openDelivery(wrapper)
      expect(wrapper.text()).to.include('已到授权截止时间').and.not.match(/等待|尚未预占|撤回未使用授权/)
      deps.state.status = 'EXPIRED'
      await wrapper.findAll('button').find(b => b.text() === '刷新招募进展').trigger('click'); await flushPromises()
      expect(wrapper.text()).to.include('招募授权已过期').and.not.match(/等待招募|尚未预占|撤回未使用授权/)
      expect(wrapper.emitted('exclusive').at(-1)).to.deep.equal([false])
      expect(deps.calls.every(r => r.method === 'GET')).to.equal(true)
    } finally { wrapper.unmount() }
  })
  it('reads the original MANDATE id after a delayed lookup, even without ASSIGN or an active id', async () => {
    const deps = recruitment(), execute = deps.api.execute
    deps.state.status = 'EXPIRED'
    deps.api.execute = async req => req.url.endsWith('/request')
      ? envelope({ state: 'COMMITTED', operationId: 'op', mandateId: 'm', status: 'ACTIVE' }) : execute(req)
    sessionStorage.setItem(ownerSlot, JSON.stringify({ op: 'MANDATE', key: '0123456789abcdef' }))
    const wrapper = mount(delivery(deps), { props: props() })
    try {
      await flushPromises()
      expect(deps.calls.map(r => r.url)).to.deep.equal(['/tasks/t/team/options', '/tasks/t/team/mandates/m'])
      expect(wrapper.text()).to.include('招募授权已过期')
      await openDelivery(wrapper)
      expect(wrapper.find('form').exists()).to.equal(false)
      expect(wrapper.text()).not.to.include('撤回未使用授权')
    } finally { wrapper.unmount() }
  })
  it('only rechecks a previously active mandate on re-entry for its own identity and matter', async () => {
    const deps = recruitment(), scope = Vue.effectScope(), p = props()
    const team = scope.run(() => useHallTeamDelivery(p, deps))
    try {
      await flushPromises()
      expect(team.mandate.value.status).to.equal('ACTIVE')
      deps.state.status = 'EXPIRED'
      p.identityScope = 'other'; await flushPromises()
      expect(team.mandate.value).to.equal(null)
      p.active = false; p.task.id = 'other'; p.identityScope = 'owner'
      const execute = deps.api.execute
      deps.api.execute = async req => ({ ...await execute(req), taskId: p.task.id })
      p.active = true; await flushPromises()
      expect(team.mandate.value).to.equal(null)
      p.task.id = 't'; await flushPromises()
      expect(team.mandate.value?.status).to.equal('EXPIRED')
      expect(deps.calls.filter(r => r.url.includes('/mandates/')).map(r => r.url)).to.deep.equal([
        '/tasks/t/team/mandates/m', '/tasks/t/team/mandates/m'
      ])
    } finally { scope.stop() }
  })
  it('does not infer expiry from a missing active id or a different mandate receipt', async () => {
    const deps = recruitment(), execute = deps.api.execute, scope = Vue.effectScope()
    const team = scope.run(() => useHallTeamDelivery(props(), deps))
    try {
      await flushPromises(); deps.state.status = 'EXPIRED'
      deps.api.execute = async req => req.url.endsWith('/mandates/m')
        ? envelope({ mandateId: 'other', status: 'EXPIRED', mandateVersion: '1' }) : execute(req)
      await team.check()
      expect(team.stale.value).to.equal(true)
      expect(team.locked.value).to.equal(true)
      expect(team.mandate.value?.status).not.to.equal('EXPIRED')
      deps.api.execute = execute; await team.check()
      expect(team.mandate.value.status).to.equal('EXPIRED')
    } finally { scope.stop() }
  })
  it('returns to an editable order after withdrawal without reporting expiry', async () => {
    const deps = recruitment()
    deps.state.revokeStatus = 'REVOKED'
    const wrapper = mount(delivery(deps), { props: { ...props(), assignable: true } })
    try {
      await flushPromises(); await openDelivery(wrapper)
      await wrapper.findAll('button').find(b => b.text() === '撤回未使用授权').trigger('click'); await flushPromises()
      expect(wrapper.text()).not.to.match(/招募授权已过期|撤回未使用授权/)
      expect(wrapper.get('fieldset.content').attributes('disabled')).to.equal(undefined)
      await wrapper.get('form select').setValue(template.template)
      expect(wrapper.get('form select').element.value).to.equal(template.template)
      expect(wrapper.emitted('exclusive').at(-1)).to.deep.equal([false])
    } finally { wrapper.unmount() }
  })
  for (const [code, message] of [['NOT_ELIGIBLE', '团队暂未就绪，请刷新分工后再试。'], ['BUDGET_EXCEEDED', '团队执行额度不足，本次操作未生效。']]) {
    it(`shows ${code} at the top of the signed revision without losing the draft or the review`, async () => {
      const deps = recruitment(), execute = deps.api.execute, writes = []
      deps.state.activePlan = true
      const signed = { ...view, status: 'reviewing', allowedActions: ['REVISE', 'ACCEPT'],
        nodes: [{ nodeId: 'merge', workItemId: 'w', status: 'submitted' }] }
      deps.api.execute = req => req.url.endsWith('/team') ? envelope(signed) : execute(req)
      deps.chat = { execute: async req => { writes.push(req); throw Object.assign(new Error(), { code, status: 409 }) } }
      const wrapper = mount(delivery(deps), { props: { ...props(), thread: 'original', discussion: true } })
      const button = name => wrapper.findAll('button').find(b => b.text() === name)
      try {
        await flushPromises(); await openDelivery(wrapper)
        await wrapper.get('input[value="merge"]').setValue(true)
        await button('填入示例：调整统一措辞').trigger('click')
        const dialog = wrapper.get('dialog').element
        dialog.scrollTop = 420
        await button('确认提交本轮修改').trigger('click'); await flushPromises()
        expect(dialog.scrollTop).to.equal(0)
        expect(wrapper.get('dialog .body > [role=status]').text()).to.equal(message)
        expect(wrapper.text()).not.to.match(/换用较低报价|核对报价和余额|查询原操作/)
        expect(wrapper.get('textarea').element.value).to.equal('调整统一措辞')
        expect(button('查看成果并整批验收')).not.to.equal(undefined)
        expect(sessionStorage.getItem(ownerSlot)).to.equal(null)
        dialog.scrollTop = 210
        await button('刷新').trigger('click'); await flushPromises()
        expect(dialog.scrollTop).to.equal(210)
        expect(writes).to.have.length(1)
        expect(writes[0]).to.include({ method: 'POST', url: '/conversations/original/team-revisions' })
        expect(writes[0].data.deliveryRef).to.deep.equal(view.deliveryRef)
      } finally { wrapper.unmount() }
    })
    it(`distinguishes ${code} on recovery and replacement from a new mandate`, async () => {
      const deps = recruitment(), execute = deps.api.execute, scope = Vue.effectScope()
      Object.assign(deps.state, { activePlan: true, holdState: 'HELD' })
      deps.api.execute = async req => {
        if (req.method === 'POST') throw Object.assign(new Error(), { status: 409, code })
        return execute(req)
      }
      const team = scope.run(() => useHallTeamDelivery(props(), deps))
      try {
        await flushPromises()
        for (const [op, body] of [['CONTROL', { action: 'RECOVER_FAILED', targetNodeIds: ['shots'] }], ['SWAP_CONFIRM', { changeId: 'change' }]]) {
          await team.submit(op, { ...wire.versionOf(view), ...body })
          expect(team.notice.value).to.equal(message)
          expect(team.pending.value).to.equal(null)
          expect(team.snapshot.value.holdState).to.equal('HELD')
          expect(team.snapshot.value.totalWen).to.equal('160')
        }
        expect(wire.teamRejection('MANDATE_PREVIEW', {}, code)).to.equal(wire.teamErrors[code])
        expect(wire.teamRejection('CONTROL', { action: 'RESUME' }, code)).to.equal(wire.teamErrors[code])
      } finally { scope.stop() }
    })
  }
  it('only checks the original revision when execution feedback is uncertain', async () => {
    const deps = recruitment(), scope = Vue.effectScope(), calls = []
    Object.assign(deps.state, { activePlan: true, holdState: 'HELD' })
    deps.chat = { execute: async req => {
      calls.push(req)
      throw Object.assign(new Error(), { status: req.method === 'POST' ? 503 : 409, code: 'BUDGET_EXCEEDED' })
    } }
    const team = scope.run(() => useHallTeamDelivery({ ...props(), thread: 'original' }, deps))
    try {
      await flushPromises(); await team.submit('REVISE', wire.revision(envelope(view), ['shots'], '调整分镜'))
      const saved = sessionStorage.getItem(ownerSlot)
      expect(saved).to.include('REVISE').and.not.include('调整分镜')
      await team.check()
      expect(sessionStorage.getItem(ownerSlot)).to.equal(saved)
      expect(team.notice.value).to.include('不要重复提交')
      expect(calls.map(req => req.method)).to.deep.equal(['POST', 'GET'])
      expect(calls[1].headers['Idempotency-Key']).to.equal(calls[0].headers['Idempotency-Key'])
      expect(team.submit('REVISE', {})).to.equal(undefined)
    } finally { scope.stop() }
  })
  it('never reports an unsigned or unfunded preview for NOT_ELIGIBLE after signing', async () => {
    const deps = recruitment(), execute = deps.api.execute, scope = Vue.effectScope()
    Object.assign(deps.state, { activePlan: true, holdState: 'HELD' })
    deps.api.execute = async req => {
      if (req.method === 'POST') throw Object.assign(new Error(), { status: 409, code: 'NOT_ELIGIBLE' })
      return execute(req)
    }
    const team = scope.run(() => useHallTeamDelivery(props(), deps))
    try {
      await flushPromises()
      await team.submit('SWAP_PREVIEW', wire.versionOf(view))
      expect(team.snapshot.value.holdState).to.equal('HELD')
      expect(team.notice.value).to.equal(wire.teamErrors.NOT_ELIGIBLE)
      expect(team.notice.value).not.to.match(/未签约|未占款|未授权/)
    } finally { scope.stop() }
  })
  it('keeps the signed-first outcome when revocation loses the race', async () => {
    const deps = recruitment()
    deps.state.holdState = 'HELD'
    const wrapper = mount(delivery(deps), { props: props() })
    try {
      await flushPromises(); await openDelivery(wrapper)
      await wrapper.findAll('button').find(b => b.text() === '撤回未使用授权').trigger('click'); await flushPromises()
      expect(wrapper.text()).to.include('已先签约，不能撤回').and.include('已预占，尚未扣除').and.not.include('尚未预占')
      expect(deps.calls.filter(r => r.method === 'POST').map(r => r.url)).to.deep.equal(['/tasks/t/team/mandates/m/revocations'])
    } finally { wrapper.unmount() }
  })
  it('opens signed team progress without ASSIGN after the legacy workspace and stream return 404', async () => {
    const calls = []
    const api = { execute: async req => {
      calls.push(req.url)
      if (req.url === '/tasks/t/team/options') return envelope({ ...options, activePlan: true, templates: [] })
      if (req.url === '/tasks/t/team') return envelope({ ...view, status: 'running' })
      throw missing()
    } }
    const stream = handlers => ({ open: () => handlers.onError({ error: missing() }), close: () => {} })
    const selectedTask = Vue.ref({ ...props().task, assignedAgentIds: ['a0', 'a1'] })
    const taskWorkspace = useTaskWorkspace({ agentApi: api })
    const binding = useTaskWorkspaceBinding({ selectedTask, selectedAgent: Vue.ref(null), taskWorkspace })
    const wrapper = mount(delivery({ api, stream }), { props: { ...props(), task: selectedTask.value, assignable: false } })
    try {
      await flushPromises()
      binding.selectExplicitActor({ agentId: 'a0' })
      await flushPromises()
      expect(taskWorkspace.error.value?.status).to.equal(404)
      expect(selectedTask.value?.id).to.equal('t')
      expect(wrapper.get('section.team > button').text()).to.include('分工进展')
      await openDelivery(wrapper)
      expect(wrapper.text()).to.include('已预占，尚未扣除')
      expect(wrapper.emitted('exclusive').at(-1)).to.deep.equal([true])
      expect(calls).to.deep.equal(['/tasks/t/team/options', '/tasks/t/team', '/agent/tasks/t/workspace'])
    } finally { wrapper.unmount(); binding.dispose() }
  })
  it('rejects late identity reads and old event cursors; does not use an implicit roster actor', async () => {
    const p = props(), scope = Vue.effectScope()
    let finish, events, actor, reads = 0, closes = 0
    const api = { execute: async req => {
      if (p.epoch === 1) return new Promise(resolve => { finish = resolve })
      if (req.url.endsWith('/options')) return envelope({ ...options, activePlan: true })
      reads++; return envelope(view)
    } }
    const stream = handlers => { events = handlers; return { open: arg => { actor = arg.actorAgentId }, close: () => closes++ } }
    const team = scope.run(() => useHallTeamDelivery(p, { api, stream }))
    try {
      p.epoch++; await flushPromises(); finish(envelope(options)); await flushPromises()
      expect(team.snapshot.value.planId).to.equal('plan'); expect(actor).to.equal('a0')
      events.onEvent({ event: { version: '51' } }); await flushPromises()
      events.onEvent({ event: { version: '49' } }); await flushPromises(); expect(reads).to.equal(2)
      p.identityScope = ''; expect(team.snapshot.value).to.equal(null); expect(closes).to.equal(1)
    } finally { scope.stop() }
  })
  function progress (overrides = {}, thread = 'thread') {
    const calls = []
    const nodes = ['shots', 'social', 'questions', 'merge'].map(nodeId => ({ nodeId, workItemId: nodeId }))
    const plan = { template: 'campaign-trio:1', nodes: [...nodes.slice(0, -1), { nodeId: 'merge', kind: 'FINAL', outputs: ['shots', 'social', 'faq'] }] }
    const team = { snapshot: envelope({ ...view, nodes, plan, ...overrides }), submit: (op, body) => calls.push({ op, body }) }
    const wrapper = mount(load('HallTeamProgress', { HallTeamTerms: load('HallTeamTerms') }), { props: { team, thread } })
    return { wrapper, calls, select: (id, checked = true) => wrapper.get(`input[value="${id}"]`).setValue(checked) }
  }
  it('keeps cancellation explicit at the recovery limit without offering a replacement or claiming delivery is pending', async () => {
    const blocked = { status: 'blocked', blockedReason: 'TEAM_LIMIT', deliveryRef: null,
      nodes: ['shots', 'social', 'merge'].map(nodeId => ({ nodeId, workItemId: nodeId, status: nodeId === 'merge' ? 'pending' : 'failed' })) }
    const { wrapper, calls } = progress({ ...blocked, allowedActions: ['CANCEL', 'PAUSE_NEW'] })
    const action = text => wrapper.findAll('button').find(button => button.text() === text)
    try {
      expect(wrapper.get('[role=status]').text()).to.include('已达重办上限，无法重办或换人。办理记录已保留，可核对进展或取消事项。')
      expect(wrapper.findAll('li').filter(item => item.text().includes('办理失败'))).to.have.length(2)
      expect(wrapper.text()).not.to.match(/原人重办失败项|查看替补|等待主责统一交付|TEAM_LIMIT/)
      await action('取消事项').trigger('click')
      expect(wrapper.text()).to.include('全额释放 160 文，不分账')
      await action('保留事项').trigger('click')
      expect(action('确认取消并释放')).to.equal(undefined)
      await action('取消事项').trigger('click')
      expect(calls).to.deep.equal([])
      await action('确认取消并释放').trigger('click')
      expect(calls).to.deep.equal([{ op: 'CANCEL', body: { expectedTaskVersion: view.taskVersion } }])
    } finally { wrapper.unmount() }
    const readOnly = progress({ ...blocked, allowedActions: [] })
    try { expect(readOnly.wrapper.text()).not.to.include('取消事项') } finally { readOnly.wrapper.unmount() }
  })
  const question = { questionId: 'q', basisDigest: 'a'.repeat(64), fields: [
    { fieldId: 'place', label: '地点', options: [{ optionId: 'a', label: '甲厅' }, { optionId: 'b', label: '乙厅' }] }
  ] }
  it('prioritizes a permitted question and returns to the original discussion without submitting', async () => {
    const snapshot = { ...view, status: 'blocked', deliveryRef: null, question, allowedActions: ['ANSWER', 'PAUSE_NEW'] }
    const calls = []
    const api = { execute: async req => {
      calls.push([req.method, req.url])
      return req.url.endsWith('/options') ? envelope({ ...options, activePlan: true }) : envelope(snapshot)
    } }
    const wrapper = mount(delivery({ api, stream: () => ({ open () {}, close () {} }) }), { props: props() })
    try {
      await flushPromises()
      expect(wrapper.get('section.team > button').text()).to.include('待答复')
      await openDelivery(wrapper)
      const back = wrapper.get('.content button')
      expect(back.text()).to.equal('回原议事决定')
      await back.trigger('click')
      expect(wrapper.emitted('discuss')).to.deep.equal([[props().task]])
      expect(calls).to.deep.equal([['GET', '/tasks/t/team/options'], ['GET', '/tasks/t/team']])
    } finally { wrapper.unmount() }
  })
  it('requires both the current question and permission, and keeps the answer an explicit action in the thread', async () => {
    const snapshot = { ...view, deliveryRef: null, question, allowedActions: ['ANSWER', 'PAUSE_NEW'] }
    for (const patch of [{ stale: true }, { pending: { op: 'ANSWER' } }, { snapshot: { ...snapshot, question: null } },
      { snapshot: { ...snapshot, allowedActions: [] } }, { snapshot: { ...snapshot, holdState: 'RELEASED' } }]) {
      expect(wire.needsTeamAnswer({ snapshot, ...patch })).to.equal(false)
    }
    const { wrapper, calls, select } = progress({ question, deliveryRef: null, allowedActions: snapshot.allowedActions })
    try {
      const confirm = wrapper.get('button')
      expect(confirm.text()).to.equal('确认答复')
      expect(confirm.element.disabled).to.equal(true)
      await select('a')
      expect(calls).to.be.empty
      await confirm.trigger('click')
      expect(calls).to.deep.equal([{ op: 'ANSWER', body: { ...wire.versionOf(view), questionId: 'q', basisDigest: question.basisDigest,
        choices: [{ fieldId: 'place', optionId: 'a' }] } }])
    } finally { wrapper.unmount() }
  })
  it('offers the submitted batch before secondary controls, opening review without accepting it', async () => {
    const { wrapper, calls } = progress({ status: 'reviewing', allowedActions: ['ACCEPT', 'PAUSE_NEW'] })
    try {
      const review = wrapper.get('button.primary')
      expect(review.text()).to.equal('查看成果并整批验收')
      expect(review.element.compareDocumentPosition(wrapper.get('.row button').element) & window.Node.DOCUMENT_POSITION_FOLLOWING).not.to.equal(0)
      await review.trigger('click')
      expect(wrapper.emitted('review')[0][0].deliveryRef).to.deep.equal(view.deliveryRef)
      expect(calls).to.be.empty
    } finally { wrapper.unmount() }
  })
  it('fills only selected revision examples, keeps the outdoor choice and requires explicit confirmation', async () => {
    const { wrapper, calls, select } = progress()
    try {
      const confirm = wrapper.get('button.primary')
      expect(confirm.element.disabled).to.equal(true)
      await select('shots')
      expect(wrapper.text()).to.include('原样保留：社群文案、常见问题')
      expect(confirm.element.disabled).to.equal(true)
      const buttons = wrapper.findAll('[role="group"] button')
      expect(buttons.map(b => b.text())).to.deep.equal(['填入示例：调整分镜', '填入示例：请把分镜改为户外场景'])
      await buttons[1].trigger('click')
      expect(wrapper.get('textarea').element.value).to.equal('请把分镜改为户外场景')
      await select('social'); await select('questions')
      const instruction = '请把分镜改为户外场景；调整社群；调整答疑'
      expect(wrapper.get('textarea').element.value).to.equal(instruction)
      expect(calls).to.be.empty
      await confirm.trigger('click')
      expect(calls).to.deep.equal([{ op: 'REVISE', body: { taskId: 't', action: 'TEAM_REVISION_V1', ...wire.versionOf(view),
        deliveryRef: view.deliveryRef, targetNodeIds: ['questions', 'shots', 'social'], instruction } }])
    } finally { wrapper.unmount() }
  })
  it('removes deselected instructions and offers only wording for merge', async () => {
    const { wrapper, calls, select } = progress()
    try {
      await select('shots'); await wrapper.get('[role="group"] button').trigger('click')
      await select('shots', false)
      expect(wrapper.get('button.primary').element.disabled).to.equal(true)
      await select('merge')
      expect(wrapper.text()).not.to.include('可调整全部成品')
      expect(wrapper.findAll('[role="group"] button').map(b => b.text())).to.deep.equal(['填入示例：调整统一措辞'])
      await wrapper.get('[role="group"] button').trigger('click')
      expect(calls).to.be.empty
      await wrapper.get('button.primary').trigger('click')
      expect(calls[0].body.instruction).to.equal('调整统一措辞')
      expect(calls[0].body.targetNodeIds).to.deep.equal(['merge'])
    } finally { wrapper.unmount() }
  })
  it('preserves a manually entered colon example across scope changes and submission', async () => {
    const { wrapper, calls, select } = progress()
    try {
      await select('social')
      const draft = '调整社群；分镜：改为户外场景'
      await wrapper.get('textarea').setValue(draft)
      await select('shots')
      expect(wrapper.get('textarea').element.value).to.equal(draft)
      expect(calls).to.be.empty
      await wrapper.get('button.primary').trigger('click')
      expect(calls[0].body.instruction).to.equal(draft)
    } finally { wrapper.unmount() }
  })
  it('offers notice wording only on merge, never base or change', async () => {
    const nodes = [{ nodeId: 'base' }, { nodeId: 'change' }, { nodeId: 'merge', kind: 'FINAL', outputs: ['notice', 'basis'] }]
    const notice = { plan: { template: 'notice:1', nodes }, nodes: nodes.map(n => ({ ...n, workItemId: n.nodeId })) }
    const { wrapper, calls, select } = progress(notice)
    try {
      expect(wrapper.findAll('input[type="checkbox"]').map(input => input.element.value)).to.deep.equal(['merge'])
      expect(wire.revision({ ...view, ...notice }, ['merge'], '调整分镜')).to.equal(null)
      for (const targets of [['base'], ['change'], ['merge', 'base']]) {
        expect(wire.revision({ ...view, ...notice }, targets, '调整统一措辞')).to.equal(null)
      }
      await select('merge')
      expect(wrapper.find('textarea').exists()).to.equal(false)
      expect(wrapper.findAll('[role="group"] button').map(b => b.text())).to.deep.equal(['填入示例：调整统一措辞'])
      await wrapper.get('[role="group"] button').trigger('click')
      expect(calls).to.be.empty
      await wrapper.get('button.primary').trigger('click')
      expect(calls[0].body.targetNodeIds).to.deep.equal(['merge'])
      expect(calls[0].body.instruction).to.equal('调整统一措辞')
    } finally { wrapper.unmount() }
  })
  it('does not offer revision without permission, delivery or the original thread', () => {
    for (const overrides of [{ allowedActions: [] }, { deliveryRef: null }]) {
      const { wrapper } = progress(overrides)
      try {
        expect(wrapper.text()).not.to.include('提修改')
        expect(wire.revision({ ...view, ...overrides }, ['shots'], '调整分镜')).to.equal(null)
      } finally { wrapper.unmount() }
    }
    const { wrapper } = progress({}, '')
    try {
      expect(wrapper.find('input[type="checkbox"]').exists()).to.equal(false)
      expect(wrapper.text()).to.include('回原议事提修改')
    } finally { wrapper.unmount() }
  })
  it('preserves social bytes on shots-only revision; no missing target or instruction', () => {
    expect(wire.impact(view.plan, ['shots'])).to.deep.equal({ changed: ['shots'], kept: ['social'] })
    expect(wire.revision(view, [], '改')).to.equal(null)
    expect(wire.revision(view, ['shots'], ' ')).to.equal(null)
    expect(wire.revision(view, ['shots'], '改')).to.include({ action: 'TEAM_REVISION_V1', controlVersion: '3' })
    expect(wire.priced({ ...view, totalWen: '161' })).to.equal(false)
    expect(load('HallTeamProgress')).to.have.property('setup')
  })
})
