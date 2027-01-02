import { expect } from 'chai'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers'
import { h, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'
import { createApi } from '../src/composables/useHttp.js'
import { teamSupplyItems, useTeamSupply } from '../src/composables/juyiting/useTeamSupply.js'
import * as delivery from '../src/composables/juyiting/hallTeamDelivery.js'

const pause = () => new Promise(resolve => setImmediate(resolve))
const agentId = `agt_${'a'.repeat(32)}`
const mine = { agentId, boundToMe: true, canOperate: true, bindingId: '7' }
const scope = 'tenant\u0000client\u0000owner'
const term = { agentId, approvalId: 'offer_7', approvalDigest: 'a'.repeat(64), template: 'campaign-trio:1', slot: 'copy',
  feeRevision: 'rate-1', grossWen: '102', feeBps: 1250, feeWen: '12', netWen: '90', qualityScore: 80, queueDepth: 0,
  validUntilMs: String(Date.now() + 3600000), capabilityUntilMs: String(Date.now() + 7200000), canRecruit: true,
  accepted: false, withdrawOnly: false, revision: '9007199254740993' }
const old = { ...term, approvalDigest: 'b'.repeat(64), accepted: true, withdrawOnly: true, validUntilMs: '1' }
const list = { agentId, items: [term, old] }
const receipt = { agentId, approvalId: term.approvalId, approvalDigest: term.approvalDigest, revision: '9007199254740994', accepted: true }
const memory = () => {
  const data = new Map()
  return { data, getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) }
}
const TeamSupplyPanel = compile('src/components/juyiting/TeamSupplyPanel.vue', 'team-supply', {
  '../../composables/juyiting/hallTeamDelivery.js': delivery
})
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(stop => stop()))
function setup (overrides = {}, storage = memory(), selected = mine) {
  const agent = ref(selected), identity = ref(scope), auth = ref(1), active = ref(true), calls = []
  const api = {
    get: async (path, query, options) => { calls.push({ path, query, options }); return list },
    put: async (path, body, options) => { calls.push({ path, body, options }); return { ...receipt, approvalDigest: body.approvalDigest, accepted: body.accepted } },
    ...overrides
  }
  const flow = useTeamSupply({ api, storage, identityScope: () => identity.value, getAgent: () => agent.value,
    authorizationGeneration: () => auth.value, enabled: () => active.value })
  cleanup.push(flow.dispose)
  return { flow, agent, identity, auth, active, calls, api, storage }
}

describe('T22 provider team supply', () => {
  const creditsWire = JSON.parse(readFileSync(new URL('./fixtures/team-recent-earnings.json', import.meta.url), 'utf8'))
  const toggle = '.supply-credits > button'
  const panel = flow => {
    const wrapper = mount(TeamSupplyPanel, { props: { supply: flow } })
    cleanup.push(() => wrapper.unmount())
    return wrapper
  }

  it('reads posted earnings only on demand through the existing owner route, independently of offers', async () => {
    const http = createApi('/agent'), saved = globalThis.fetch, calls = []
    const authStore = { authorizationGeneration: 1, token: async () => 'fixture' }
    globalThis.fetch = async (url, config) => {
      calls.push({ url, ...config })
      const requestId = config.headers['X-Request-Id']
      const data = config.headers['Team-Supply-View'] ? creditsWire.data : { agentId, items: [] }
      return new Response(JSON.stringify({ ...creditsWire, requestId, data }),
        { status: 200, headers: { 'content-type': 'application/json', 'x-request-id': requestId } })
    }
    cleanup.push(() => { globalThis.fetch = saved })
    const ctx = setup({ get: (path, query, options) => http.get(path, query, { ...options, authStore }) })
    const wrapper = panel(ctx.flow); await pause()
    expect(calls).to.have.length(1)
    expect(wrapper.text()).to.include('暂无可确认').and.not.include('57 文')
    await wrapper.get(toggle).trigger('click'); await pause()
    expect(calls).to.have.length(2)
    expect(calls[1].url).to.equal(`/agent/${agentId}/team-supply`)
    expect(calls[1].method).to.equal('GET'); expect(calls[1].body).to.equal(undefined)
    expect(calls[1].headers['Team-Supply-View']).to.equal('recent-earnings')
    for (const name of ['Idempotency-Key', 'Team-Protocol']) expect(calls[1].headers).not.to.have.property(name)
    expect(wrapper.get(toggle).attributes('aria-expanded')).to.equal('true')
    expect(wrapper.get('li').text()).to.include('+57 文').and.include(delivery.timeText(creditsWire.data.recentEarnings[0].postedAt))
    await wrapper.get(toggle).trigger('click')
    expect(wrapper.find('li').exists()).to.equal(false); expect(ctx.storage.data.size).to.equal(0)
  })

  it('keeps a rejected or old supply response distinct from an empty ledger and retries without changing confirmation', async () => {
    const ctx = setup(), wrapper = panel(ctx.flow); await pause()
    expect(wrapper.text()).to.include('预计净收入')
    await wrapper.get('article button').trigger('click')
    await wrapper.get(toggle).trigger('click'); await pause() // Older server returned the offer list.
    expect(wrapper.text()).to.include('无法读取').and.not.include('暂无入账')
    ctx.api.get = async () => { throw Object.assign(new Error('private'), { status: 404 }) }
    await wrapper.get('.supply-credits p button').trigger('click'); await pause()
    expect(wrapper.text()).to.include('无法读取').and.not.include('private').and.not.include('暂无入账')
    ctx.api.get = async () => ({ agentId, recentEarnings: [] })
    await wrapper.get('.supply-credits p button').trigger('click'); await pause()
    expect(wrapper.text()).to.include('暂无入账记录').and.include('同意并确认接单')
    expect(ctx.storage.data.size).to.equal(0)
  })

  it('closes posted earnings on owner list denial but lets the owner request a fresh ledger', async () => {
    const ctx = setup(), wrapper = panel(ctx.flow); await pause()
    for (const status of [401, 403, 404]) {
      ctx.api.get = async () => creditsWire.data
      await wrapper.get(toggle).trigger('click'); await pause()
      expect(wrapper.text()).to.include('+57 文')
      ctx.api.get = async () => { throw Object.assign(new Error(), { status }) }
      await wrapper.get('header button').trigger('click'); await pause()
      expect(wrapper.text()).to.include('无权查看').and.not.include('+57 文')
      expect(wrapper.get(toggle).attributes('aria-expanded')).to.equal('false')
      await wrapper.get(toggle).trigger('click'); await pause()
      expect(wrapper.text()).to.include('无法读取').and.not.include('+57 文')
      await wrapper.get(toggle).trigger('click')
    }
  })

  it('aborts pending earnings on list denial and ignores late credits after reopening', async () => {
    const ctx = setup(); await pause()
    let complete, signal
    ctx.api.get = (_, __, options) => new Promise(resolve => { complete = resolve; signal = options.signal })
    const late = ctx.flow.readEarnings()
    ctx.api.get = async () => { throw Object.assign(new Error(), { status: 403 }) }
    await ctx.flow.refresh()
    expect(signal.aborted).to.equal(true); expect(ctx.flow.earnings.value).to.equal(null)
    ctx.api.get = async () => ({ agentId, recentEarnings: [] })
    await ctx.flow.readEarnings(); complete(creditsWire.data); await late
    expect(ctx.flow.earnings.value).to.deep.equal({ status: 'READY', rows: [] })
  })

  it('distinguishes a missing receipt from denied terms without losing the original request', async () => {
    const ctx = setup({ put: async () => { throw new Error('offline') } }); await pause()
    await ctx.flow.submit(ctx.flow.items.value[0]); const saved = [...ctx.storage.data.values()]
    expect(saved).to.have.length(1)
    ctx.api.get = async () => creditsWire.data
    await ctx.flow.readEarnings()
    let denied = false
    ctx.api.get = async path => {
      if (path.endsWith('/request') || denied) throw Object.assign(new Error(), { status: 404 })
      return list
    }
    await ctx.flow.refresh()
    expect(ctx.flow.status.value).to.equal('RETRYABLE'); expect(ctx.flow.earnings.value.rows[0].netWen).to.equal('57')
    denied = true; await ctx.flow.refresh()
    expect(ctx.flow.status.value).to.equal('UNKNOWN'); expect(ctx.flow.earnings.value).to.equal(null)
    expect([...ctx.storage.data.values()]).to.deep.equal(saved)
  })

  it('retains verified credits through withdrawal, an empty list and transient offer failures', async () => {
    const ctx = setup(); await pause()
    ctx.api.get = async () => creditsWire.data
    await ctx.flow.readEarnings(); const posted = ctx.flow.earnings.value
    const put = ctx.api.put
    ctx.api.put = async () => { throw Object.assign(new Error(), { status: 409, code: 'PLAN_STALE' }) }
    await ctx.flow.submit(ctx.flow.items.value[0])
    expect(ctx.flow.earnings.value).to.equal(posted)
    ctx.api.get = async () => list; await ctx.flow.refresh()
    ctx.api.put = put; ctx.api.get = async () => ({ agentId, items: [] })
    expect(await ctx.flow.submit(ctx.flow.items.value[1])).to.equal(true)
    expect(ctx.flow.receipt.value.accepted).to.equal(false); expect(ctx.flow.items.value).to.be.empty
    expect(ctx.flow.earnings.value).to.equal(posted)
    ctx.api.get = async () => { throw Object.assign(new Error(), { status: 503 }) }
    await ctx.flow.refresh()
    expect(ctx.flow.status.value).to.equal('UNAVAILABLE'); expect(ctx.flow.earnings.value).to.equal(posted)
  })

  it('fences earnings across collapse, reentry, binding, identity, authorization and disposal', async () => {
    const ctx = setup(), pending = []; await pause()
    ctx.api.get = (_, __, options) => options.headers
      ? new Promise(resolve => pending.push({ resolve, signal: options.signal })) : Promise.resolve(list)
    const { flow } = ctx
    for (const change of [() => flow.closeEarnings(), () => { ctx.agent.value = { ...mine, bindingId: '8' } },
      () => { ctx.identity.value = scope + '2' }, () => { ctx.auth.value++ }, () => { ctx.active.value = false }]) {
      const stale = flow.readEarnings(); const first = pending.shift()
      change(); expect(first.signal.aborted).to.equal(true); expect(flow.earnings.value).to.equal(null)
      if (!ctx.active.value) {
        await flow.readEarnings(); expect(pending).to.have.length(0); ctx.active.value = true
      }
      const current = flow.readEarnings(); pending.shift().resolve({ agentId, recentEarnings: [] }); await current
      first.resolve(creditsWire.data); await stale
      expect(flow.earnings.value.rows).to.deep.equal([]); flow.closeEarnings()
    }
    const last = flow.readEarnings(); flow.dispose(); pending.shift().resolve(creditsWire.data); await last
    expect(flow.earnings.value).to.equal(null)
  })

  it('shows only bounded posted WEN and preserves equal timestamps and exact amounts during unresolved writes', async () => {
    const ctx = setup({ put: async () => { throw new Error('lost') } }); await pause()
    await ctx.flow.submit(ctx.flow.items.value[0]); const saved = [...ctx.storage.data.values()]
    const row = creditsWire.data.recentEarnings[0]
    for (const bad of [{ agentId: 'other', recentEarnings: [row] }, { agentId, recentEarnings: Array(6).fill(row) },
      ...[{ postedAt: '1' }, { postedAt: -1 }, { status: 'PENDING' }, { net: { amountMinor: '57', currency: 'CNY' } },
        { net: { amountMinor: '0', currency: 'WEN' } }, { net: { amountMinor: 57, currency: 'WEN' } }]
        .map(patch => ({ agentId, recentEarnings: [{ ...row, ...patch }] }))]) {
      ctx.api.get = async () => bad; await ctx.flow.readEarnings()
      expect(ctx.flow.earnings.value.status).to.equal('ERROR')
    }
    ctx.api.get = async () => ({ agentId, recentEarnings: [row, { ...row, net: { ...row.net, amountMinor: '9007199254740993' } }] })
    await ctx.flow.readEarnings(); const wrapper = panel(ctx.flow)
    expect(wrapper.findAll('li b').map(n => n.text())).to.deep.equal(['+57 文', '+9007199254740993 文'])
    expect(wrapper.get('header button').text()).to.equal('查询原操作')
    expect([...ctx.storage.data.values()]).to.deep.equal(saved)
  })

  it('requires an explicit nonproduction opt-in and a visible, owned, operable agent', async () => {
    const page = readFileSync(new URL('../src/components/world/JuyiHall.vue', import.meta.url), 'utf8')
    const gate = page.slice(page.indexOf('const teamSupplyEnabled ='), page.indexOf('const teamSupply ='))
    const enabled = new Function('env', gate.replaceAll('import.meta.env', 'env') + ';return teamSupplyEnabled')
    const optIn = { VITE_TEAM_SUPPLY_ENABLED: 'true', DEV: true, PROD: false, MODE: 'grey' }
    expect(enabled(optIn)).to.equal(true)
    for (const patch of [{ DEV: false }, { PROD: true }, { MODE: 'production' }, { VITE_TEAM_SUPPLY_ENABLED: true }, { VITE_TEAM_SUPPLY_ENABLED: undefined }]) {
      expect(enabled({ ...optIn, ...patch })).to.equal(false)
    }
    const ctx = setup({}, memory(), null)
    for (const patch of [{ boundToMe: false }, { canOperate: false }, { systemAgent: true }, { agentId: '../bad' }]) {
      ctx.agent.value = { ...mine, ...patch }
      await ctx.flow.refresh()
      expect(ctx.flow.visible.value).to.equal(false)
    }
    ctx.active.value = false; ctx.agent.value = mine; ctx.identity.value = ''; ctx.active.value = true
    expect(ctx.calls).to.have.length(0)
    ctx.identity.value = scope; await pause()
    expect(ctx.flow.visible.value).to.equal(true)
    expect(ctx.calls).to.have.length(1)
  })

  it('renders both snapshots beside the unchanged switch and withdraws only the selected old digest', async () => {
    const AgentPanel = compile('src/components/juyiting/AgentPanel.vue', 'supply-agent', { './TeamSupplyPanel.vue': TeamSupplyPanel })
    const ctx = setup()
    const wrapper = mount({ render: () => h(AgentPanel, { selectedAgent: ctx.agent.value, active: ctx.active.value, teamSupply: ctx.flow,
      externalPolicy: { enabled: false }, externalPolicyCanWrite: true, abilityText: () => '', portraitName: () => '',
      portraitStyle: () => ({}), statusClass: () => '', statusText: () => '' }) })
    cleanup.push(() => wrapper.unmount())
    await pause()
    const section = wrapper.get('.external-policy + .team-supply')
    for (const text of ['只影响新单', '独立设置', '社群文案、分镜与常见问题', '主责', '102 文', '12 文（12.5%）', '90 文', '报价有效至', '岗位资格至', '招募权限']) {
      expect(section.text()).to.include(text)
    }
    expect(section.text()).not.to.include(term.approvalDigest)
    const rows = section.findAll('article')
    expect(rows[1].text()).to.include('已到期，仅可撤销')
    expect(rows.map(row => row.get('button').text())).to.deep.equal(['确认岗位', '撤销接单'])
    await rows[1].get('button').trigger('click')
    expect(ctx.calls).to.have.length(1)
    await rows[1].get('button.primary').trigger('click'); await pause()
    expect(ctx.calls[1].body).to.deep.equal({ accepted: false, expectedRevision: old.revision, approvalDigest: old.approvalDigest })
    expect(wrapper.get('[role="switch"]').attributes('aria-checked')).to.equal('false')
    ctx.agent.value = { ...mine, boundToMe: false }; await pause()
    expect(wrapper.find('.team-supply').exists()).to.equal(false)
  })

  for (const [code, index, hint] of [
    ['NOT_ELIGIBLE', 0, '在线状态、团队执行能力和接单资格'],
    ['PLAN_STALE', 0, '岗位条件可能已变化'],
    ['NOT_ELIGIBLE', 1, '未能修改岗位'],
    ['SUPPLY_CONFLICT', 0, '未能修改岗位']
  ]) {
    it(`shows only the matching provider action for ${code} on ${index ? 'withdrawal' : 'consent'}`, async () => {
      const http = createApi('/agent'), savedFetch = globalThis.fetch, writes = []
      const authStore = { authorizationGeneration: 1, token: async () => 'fixture' }
      globalThis.fetch = async (url, config) => {
        writes.push(JSON.parse(config.body).data)
        const requestId = config.headers['X-Request-Id']
        return new Response(JSON.stringify({ protocolVersion: 1, requestId, code, msg: 'private', data: null }),
          { status: 409, headers: { 'content-type': 'application/json', 'x-request-id': requestId } })
      }
      cleanup.push(() => { globalThis.fetch = savedFetch })
      const ctx = setup({ put: (url, body, options) => http.put(url, body, { ...options, authStore }) })
      const wrapper = mount(TeamSupplyPanel, { props: { supply: ctx.flow } })
      cleanup.push(() => wrapper.unmount())
      await pause()
      const card = wrapper.findAll('article')[index]
      await card.get('button').trigger('click')
      await card.get('button.primary').trigger('click'); await pause()
      expect(writes.map(w => w.accepted)).to.deep.equal([index === 0])
      expect(ctx.storage.data.size).to.equal(0)
      expect(wrapper.get('[role="alert"]').text()).to.include(hint).and.not.include('private').and.not.include(code)
      expect(wrapper.text()).not.to.include('只影响新单')
      expect(wrapper.get('header button').text()).to.equal('刷新岗位')
      await wrapper.get('header button').trigger('click'); await pause()
      expect(ctx.calls.map(call => call.path)).to.deep.equal(Array(2).fill(`/${agentId}/team-supply`))
      expect(writes).to.have.length(1)
      expect(wrapper.find('[role="alert"]').exists()).to.equal(false)
      expect(wrapper.findAll('article')).to.have.length(2)
    })
  }

  it('keeps an ambiguous consent pending through a 409 on explicit retry', async () => {
    const writes = []
    const ctx = setup({ put: async (url, body, options) => {
      writes.push({ body, key: options.headers['Idempotency-Key'] })
      throw Object.assign(new Error(), { status: 409, code: 'NOT_ELIGIBLE', failureClass: writes.length === 1 ? 'protocol' : 'http' })
    } })
    await pause()
    await ctx.flow.submit(ctx.flow.items.value[0])
    const [record] = ctx.storage.data.values()
    expect(ctx.flow.status.value).to.equal('UNKNOWN')
    ctx.api.get = async path => {
      if (path.endsWith('/request')) throw Object.assign(new Error(), { status: 404 })
      return list
    }
    await ctx.flow.refresh()
    expect(ctx.flow.status.value).to.equal('RETRYABLE')
    await ctx.flow.submit(ctx.flow.items.value[0])
    expect(writes).to.have.length(2)
    expect(writes[1]).to.deep.equal(writes[0])
    expect([...ctx.storage.data.values()]).to.deep.equal([record])
    expect(ctx.flow.status.value).to.equal('UNKNOWN')
    expect(ctx.flow.error.value).to.include('查询原操作').and.not.include('团队执行能力')
  })

  it('updates an already accepted row at its deadline and still offers withdrawal', async () => {
    const clock = Date.now, start = clock()
    Date.now = () => start
    cleanup.push(() => { Date.now = clock })
    const row = { ...term, accepted: true, validUntilMs: String(start + 20) }
    const ctx = setup({ get: async () => ({ agentId, items: [row] }) })
    await pause()
    const wrapper = mount(TeamSupplyPanel, { props: { supply: ctx.flow } })
    cleanup.push(() => wrapper.unmount())
    expect(wrapper.get('article').text()).to.include('已确认')
    Date.now = () => start + 21
    await new Promise(resolve => setTimeout(resolve, 35))
    expect(wrapper.get('article').text()).to.include('已到期，仅可撤销').and.not.include('已确认')
    expect(wrapper.get('article button').text()).to.equal('撤销接单')
  })

  it('recovers a pre-fetch auth interruption only by explicit replay of the verified original key and body', async () => {
    const writes = [], checks = [], http = createApi('/agent')
    let authenticated = false
    const ctx = setup({
      get: async (path, query, options) => {
        if (!path.endsWith('/request')) return list
        checks.push(options.headers)
        throw Object.assign(new Error('not found'), { status: 404 })
      },
      put: async (path, body, options) => {
        writes.push({ path, body, headers: options.headers })
        if (!authenticated) return http.put(path, body, { ...options, authStore: { token: async () => null } })
        return receipt
      }
    })
    await pause()
    const first = ctx.flow.items.value[0]
    await ctx.flow.submit(first)
    expect(ctx.flow.status.value).to.equal('UNKNOWN')
    authenticated = true; ctx.auth.value++; await pause()
    expect(ctx.flow.status.value).to.equal('RETRYABLE')
    expect(ctx.flow.items.value).to.deep.equal([term])
    expect(checks).to.deep.equal([writes[0].headers])
    await ctx.flow.submit(first)
    expect(writes).to.have.length(1)
    await ctx.flow.submit(ctx.flow.items.value[0])
    expect(writes).to.have.length(2)
    expect(writes[1]).to.deep.equal(writes[0])
    expect(ctx.storage.data.size).to.equal(0)
  })

  it('does not replay a missing receipt against changed terms or clear a different pending record', async () => {
    const ctx = setup({ put: async () => { throw new Error('offline') } }); await pause()
    await ctx.flow.submit(ctx.flow.items.value[0])
    const [slot, record] = [...ctx.storage.data][0]
    let current = { ...term, revision: '9007199254740994' }
    ctx.api.get = async path => {
      if (path.endsWith('/request')) throw Object.assign(new Error(), { status: 404 })
      return { agentId, items: [current] }
    }
    await ctx.flow.refresh()
    expect(ctx.flow.status.value).to.equal('UNKNOWN')
    expect(ctx.flow.items.value).to.have.length(0)
    current = term; await ctx.flow.refresh()
    expect(ctx.flow.status.value).to.equal('RETRYABLE')
    const other = JSON.stringify({ ...JSON.parse(record), key: 'c'.repeat(32) })
    ctx.storage.setItem(slot, other)
    let writes = 0
    ctx.api.put = async () => { writes++; return receipt }
    await ctx.flow.submit(ctx.flow.items.value[0])
    expect(writes).to.equal(0)
    expect(ctx.storage.getItem(slot)).to.equal(other)
  })

  it('serializes strict JsonRequest, persists before PUT and recovers lost JsonResult by the same key after remount', async () => {
    const storage = memory(), wires = [], http = createApi('/agent'), savedFetch = globalThis.fetch
    const authStore = { authorizationGeneration: 1, token: async () => 'fixture' }
    const api = { get: (url, query, options) => http.get(url, query, { ...options, authStore }),
      put: (url, body, options) => http.put(url, body, { ...options, authStore }) }
    globalThis.fetch = async (url, config) => {
      wires.push({ url, ...config, stored: [...storage.data.values()] })
      if (config.method === 'PUT') throw new TypeError('lost reply')
      const requestId = config.headers['X-Request-Id']
      const data = url.endsWith('/request') ? receipt : list
      return new Response(JSON.stringify({ protocolVersion: 1, requestId, code: 'E0', msg: 'ok', data }),
        { status: 200, headers: { 'content-type': 'application/json', 'x-request-id': requestId } })
    }
    cleanup.push(() => { globalThis.fetch = savedFetch })
    const first = setup(api, storage); await pause()
    const row = first.flow.items.value[0]
    await first.flow.submit(row); await first.flow.submit(row)
    expect(first.flow.status.value).to.equal('UNKNOWN')
    first.flow.dispose()
    const again = setup(api, storage); await pause()
    expect(again.flow.receipt.value).to.deep.equal(receipt)
    expect(again.flow.items.value[0].accepted).to.equal(false) // Current list is separate from the original receipt.
    expect(storage.data.size).to.equal(0)
    const base = `/agent/${agentId}/team-supply`, path = `${base}/${term.approvalId}`
    expect(wires.map(call => [call.method, call.url])).to.deep.equal([['GET', base], ['PUT', path], ['GET', `${path}/request`], ['GET', base]])
    const [read, put, query] = wires
    const key = put.headers['Idempotency-Key']
    expect(key).to.match(/^[0-9a-f]{32}$/)
    expect(JSON.parse(put.stored[0]).key).to.equal(key)
    expect(put.stored[0]).not.to.include('grossWen')
    expect(read.headers).not.to.have.property('Idempotency-Key')
    expect(query.headers['Idempotency-Key']).to.equal(key)
    expect(query.body).to.equal(undefined)
    for (const wire of wires) expect(wire.headers).not.to.have.property('Team-Protocol')
    expect(JSON.parse(put.body)).to.deep.equal({ protocolVersion: 1, requestId: put.headers['X-Request-Id'],
      data: { accepted: true, expectedRevision: term.revision, approvalDigest: term.approvalDigest } })
  })

  it('rejects malformed terms, duplicate digests, expired acceptance, stale clicks and unavailable storage', async () => {
    for (const patch of [{ agentId: 'other' }, { ownerJiacn: 'private' }, { feeWen: '13', netWen: '89' }, { revision: 1 },
      { withdrawOnly: true }, { approvalId: '../x' }, { slot: 'change' }, { canRecruit: 1 }, { approvalDigest: 'bad' }]) {
      expect(teamSupplyItems({ agentId, items: [{ ...term, ...patch }] }, agentId)).to.equal(null)
    }
    expect(teamSupplyItems({ agentId, items: [term, term] }, agentId)).to.equal(null)
    const ctx = setup(); await pause()
    const row = ctx.flow.items.value[0]
    ctx.api.get = async () => ({ agentId, items: [{ ...term, validUntilMs: '1' }] })
    await ctx.flow.refresh()
    expect(await ctx.flow.submit(row)).to.equal(false)
    expect(await ctx.flow.submit(ctx.flow.items.value[0])).to.equal(false)
    const blocked = setup({}, { ...memory(), setItem: () => {} }); await pause()
    await blocked.flow.submit(blocked.flow.items.value[0])
    expect(blocked.flow.status.value).to.equal('UNAVAILABLE')
    expect(blocked.calls).to.have.length(1)
  })

  it('keeps the original on a mismatched receipt or 404 and never exposes server errors or another binding’s intent', async () => {
    const ctx = setup({ put: async () => ({ ...receipt, approvalDigest: old.approvalDigest }) }); await pause()
    const row = ctx.flow.items.value[0]
    await ctx.flow.submit(row)
    expect(ctx.flow.status.value).to.equal('UNKNOWN')
    const checked = []
    ctx.api.get = async path => {
      checked.push(path)
      if (path.endsWith('/request')) throw Object.assign(new Error('secret'), { status: 404 })
      return { agentId, items: [] }
    }
    await ctx.flow.refresh()
    expect(ctx.flow.status.value).to.equal('UNKNOWN')
    expect(ctx.flow.error.value).not.to.include('secret')
    ctx.agent.value = { ...mine, bindingId: '8' }; await pause()
    ctx.identity.value = 'tenant\u0000client\u0000other'; ctx.agent.value = mine; await pause()
    expect(ctx.flow.status.value).to.equal('READY')
    expect(checked.filter(path => path.endsWith('/request'))).to.have.length(1)
    expect(ctx.storage.data.size).to.equal(1)
    ctx.identity.value = scope; await pause()
    expect(ctx.flow.status.value).to.equal('UNKNOWN')
    expect(checked.filter(path => path.endsWith('/request'))).to.have.length(2)
  })

  for (const change of ['account', 'agent', 'binding', 'auth', 'hidden', 'dispose']) {
    it(`aborts and fences late PUTs on ${change}`, async () => {
      let complete, signal
      const ctx = setup({ put: (path, body, options) => new Promise(resolve => { complete = resolve; signal = options.signal }) })
      await pause()
      const pending = ctx.flow.submit(ctx.flow.items.value[0])
      ctx.api.get = async () => ({ agentId, items: [] })
      ctx.agent.value = { ...mine, name: '更新' }
      expect(signal.aborted).to.equal(false)
      if (change === 'account') ctx.identity.value = `${scope}2`
      if (change === 'agent') ctx.agent.value = { ...mine, agentId: `agt_${'b'.repeat(32)}` }
      if (change === 'binding') ctx.agent.value.bindingId = '8'
      if (change === 'auth') ctx.auth.value++
      if (change === 'hidden') ctx.active.value = false
      if (change === 'dispose') ctx.flow.dispose()
      expect(signal.aborted).to.equal(true)
      complete(receipt); await pending; await pause()
      expect(ctx.flow.receipt.value).to.equal(null)
      expect(ctx.flow.items.value).to.deep.equal([])
      expect(ctx.storage.data.size).to.equal(1)
    })
  }
})
