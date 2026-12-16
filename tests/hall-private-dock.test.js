import { expect } from 'chai'
import { ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { Dock } from './helpers/private-dock-probe.js'
import * as sessions from '../src/composables/juyiting/usePrivateDockSession.js'
import { currentChatStreamMock } from './fixtures/current-chat-stream-mock.js'
import { getHallCapabilities } from './fixtures/hall-current-protocol.js'

const roster = ['林冲', '吴用'].map((name, i) => ({ agentId: `a${i}`, name, boundToMe: true, canOperate: true }))
const services = api => ({ apiStore: { token: async () => '', authorizationGeneration: 1 }, globalStore: { user: {} },
  chatApi: currentChatStreamMock({ get: getHallCapabilities, list: async () => ({ items: [] }), ...api }),
  portraitShortName: a => a.name, portraitStyle: () => ({}), showToast () {}, log: { warn () {}, error () {} } })
const session = (api, blocked = ref(false), occupied = ref(false)) => sessions.usePrivateDockSession({ agents: ref(roster),
  identityScope: ref('user'), services: services(api), blocked, occupied })
describe('Hall private dock', () => {
  const installed = []
  before(() => {
    for (const key of ['Element', 'HTMLElement', 'SVGElement', 'Node']) if (!globalThis[key]) {
      installed.push(key); Object.defineProperty(globalThis, key, { value: window[key], configurable: true })
    }
  })
  after(() => { for (const key of installed) delete globalThis[key] })
  it('refreshes an authoritative snapshot after pin and never reads from a summary', async () => {
    const writes = []
    const state = { pins: [], threads: [{ agentId: 'a1', conversationId: '42', title: '工具说明', generation: '1', messageId: '95', throughSequence: '2', unreadCount: '2' }] }
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: services({
      get: async path => path === '/capabilities' ? { privateInbox: true } : state,
      post: async (path, body) => { writes.push([path, body]); state.pins = [{ agentId: 'a1', pinned: true, revision: '1' }] }
    }) } })
    const hidden = Object.getOwnPropertyDescriptor(document, 'hidden')
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    try {
      await w.get('.pm-launch').trigger('click'); await flushPromises()
      expect(w.get('.pm-launch .pm-count').text()).to.equal('2')
      await w.get('[aria-label="查看吴用的未读话头"]').trigger('click')
      expect(w.get('.pm-unread').text()).to.include('工具说明')
      await w.get('[aria-label="置顶吴用"]').trigger('click'); await flushPromises()
      expect(writes).to.deep.equal([['/private/pin', { agentId: 'a1', expectedRevision: '0', pinned: true }]])
      expect(w.get('.pm-row').text()).to.include('吴用')
      await w.setProps({ roster: [roster[0]] }); await flushPromises()
      expect(w.find('.pm-count').exists()).to.equal(false)
    } finally { w.unmount(); if (hidden) Object.defineProperty(document, 'hidden', hidden); else delete document.hidden }
  })
  it('keeps author-approved execution in a separate conversation and checks the persisted revision', async () => {
    const f = ideaFixture(), calls = []
    const previous = Object.getOwnPropertyDescriptor(document, 'hidden')
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    const network = services({ get: async (path, query) => {
      if (path === '/capabilities') return { privateDraft: true, privateInbox: false }
      if (path === '/private/context') return { ...query, conversationId: '42', generation: '1', messageId: '76', content: '建议', state: 'RESULT_COMMITTED' }
    }, post: async (path, body, options) => {
      calls.push({ path, body, key: options.headers['Idempotency-Key'] })
      return { requestId: body.requestId, conversationId: '42', generation: '1' }
    } })
    network.draftSource = f.source
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: network } })
    const click = async text => { await w.findAll('.pm-linked button').find(b => b.text().includes(text)).trigger('click'); await flushPromises() }
    try {
      await flushPromises(); await w.vm.prefillTool('a0', f.ref.text, undefined, f.ref); await flushPromises()
      await w.get('.pm-linked textarea').setValue('请直接修改')
      await click('发给林冲'); await click('查询本次结果')
      expect(w.get('.pm-linked').text()).to.include('建议')
      expect(calls[0].body.intent).to.deep.equal({ kind: 'DISCUSS' })
      expect(calls[0].key).to.equal(calls[0].body.requestId); expect(calls[0].body.conversationId).to.equal(null)
      await w.get('.pm-linked textarea').setValue('周末出发'); await click('预览补入'); await click('请好汉按此修改')
      expect(calls[1].body.intent).to.deep.equal({ kind: 'EDIT_DESCRIPTION', description: '两天一夜\n周末出发' })
      expect(calls[1].body.conversationId).to.equal('42'); expect(calls.map(c => c.path)).to.deep.equal(['/private/context', '/private/context'])
      f.draft.revision++; f.draft.draftSha = 'b'.repeat(64); f.draft.document.description = calls[1].body.intent.description
      await click('查询本次结果'); expect(w.get('.pm-linked').text()).to.include('已核对第 8 版简介')
      expect(f.writes).to.be.empty; expect(f.confirmed).to.have.length(1)
    } finally { w.unmount(); if (previous) Object.defineProperty(document, 'hidden', previous); else delete document.hidden }
  })
  it('only retries a missing admission on explicit action with the same request and key', async () => {
    const f = ideaFixture(), posts = []
    const previous = Object.getOwnPropertyDescriptor(document, 'hidden')
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    const network = services({ get: async path => {
      if (path === '/capabilities') return { privateDraft: true }
      throw Object.assign(Error('missing'), { status: 404 })
    }, post: async (path, body, options) => {
      posts.push([path, JSON.stringify(body), options.headers['Idempotency-Key']])
      if (posts.length === 1) throw Error('timeout')
      return { requestId: body.requestId, conversationId: '42', generation: '1' }
    } })
    network.draftSource = f.source
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: network } })
    const click = async text => { await w.findAll('.pm-linked button').find(b => b.text().includes(text)).trigger('click'); await flushPromises() }
    try {
      await flushPromises(); await w.vm.prefillTool('a0', f.ref.text, undefined, f.ref); await flushPromises()
      await w.get('.pm-linked textarea').setValue('周末出发'); await click('预览补入'); await click('请好汉按此修改')
      await click('查询本次结果'); expect(posts).to.have.length(1)
      await click('用原请求重试'); expect(posts).to.have.length(2); expect(posts[1]).to.deep.equal(posts[0])
      expect(w.get('.pm-linked').text()).not.to.include('用原请求重试'); expect(f.writes).to.be.empty
    } finally { w.unmount(); if (previous) Object.defineProperty(document, 'hidden', previous); else delete document.hidden }
  })
  it('discards a scoped reply from another agent, request, generation, thread or object', async () => {
    const request = sessions.draftTurn(ideaFixture().ref, 'a0', '42', '讨论')
    for (const wrong of [{ agentId: 'a1' }, { objectId: 'other' }, { requestId: 'other' }, { generation: '2' }, { conversationId: '99' }]) {
      let error
      try { await sessions.readTurn({ get: async (_, q) => ({ ...q, state: 'RUNNING', conversationId: '42', generation: '1', ...wrong }) }, request, { conversationId: '42', generation: '1' }) } catch (e) { error = e }
      expect(error).to.exist
    }
  })
  it('previews manual changes, commits the exact idea once, and never sends the supplement', async () => {
    const f = ideaFixture(), network = services()
    network.draftSource = f.source
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: network } })
    try {
      expect(await w.vm.prefillTool('a0', f.ref.text, undefined, f.ref)).to.equal(true)
      await w.get('textarea').setValue('周末出发')
      await w.get('.pm-append').trigger('click'); await flushPromises()
      expect(w.get('.pm-review textarea').element.value).to.equal('两天一夜\n周末出发')
      expect(f.writes).to.be.empty
      await w.get('.pm-review textarea').setValue('周六早上出发')
      await w.get('[aria-label="收起密议"]').trigger('click')
      await w.get('.pm-launch').trigger('click'); await flushPromises()
      expect(w.get('.pm-review textarea').element.value).to.equal('周六早上出发')
      await w.get('.pm-review button:last-child').trigger('click'); await flushPromises()
      expect(f.writes).to.deep.equal([[`/my-tools/${f.ref.code}/basics`, { revision: 7, title: '出游助手', description: '周六早上出发' }]])
      expect(w.get('.pm-tool-card').text()).to.include('第 8 版')
      expect(w.get('textarea').element.value).to.equal('')
      expect(w.find('.pm-review').exists()).to.equal(false)
    } finally { w.unmount() }
  })
  it('explicit append uses author-only save without leaking the command into chat', async () => {
    const f = ideaFixture(), sends = []
    const network = { ...services({ create: (...args) => sends.push(args) }), draftSource: f.source }
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: network } })
    try {
      await w.vm.prefillTool('a0', f.ref.text, undefined, f.ref)
      await w.get('textarea').setValue('补入草稿：')
      expect(w.get('.pm-append').attributes('disabled')).to.exist
      await w.get('textarea').setValue('补入草稿：周末出发')
      expect(w.get('.pm-append').text()).to.equal('仅补入草稿')
      await w.get('.probe-send').trigger('click'); await flushPromises()
      expect(sends).to.be.empty; expect(f.writes).to.be.empty
      await w.get('.pm-append').trigger('click'); await flushPromises()
      expect(f.writes[0][1].description).to.equal('两天一夜\n周末出发')
      expect(f.writes).to.have.length(1); expect(sends).to.be.empty
      expect(w.get('.pm-tool-card').text()).to.include('第 8 版')
    } finally { w.unmount() }
  })
  it('a stale review requires an explicit reread and new confirmation, never reapplies the old edit', async () => {
    const f = ideaFixture(), network = { ...services(), draftSource: f.source }
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: network } })
    try {
      await w.vm.prefillTool('a0', f.ref.text, undefined, f.ref)
      await w.get('textarea').setValue('周末出发'); await w.get('.pm-append').trigger('click'); await flushPromises()
      await w.get('.pm-review textarea').setValue('之前的手工编辑')
      f.draft.revision = 8; f.draft.document.description = '新版简介'; f.draft.draftSha = 'c'.repeat(64)
      await w.get('.pm-review button:last-child').trigger('click'); await flushPromises()
      expect(w.get('.pm-conflict').text()).to.include('核对新版')
      await w.get('.pm-conflict button').trigger('click'); await flushPromises()
      expect(f.writes).to.be.empty; expect(w.find('.pm-conflict').exists()).to.equal(false)
      expect(w.get('.pm-review').text()).to.include('之前的手工编辑')
      expect(w.get('.pm-review textarea').element.value).to.equal('新版简介\n周末出发')
      await w.get('.pm-review button:last-child').trigger('click'); await flushPromises()
      expect(f.writes[0][1].revision).to.equal(8)
      expect(w.get('.pm-tool-card').text()).to.include('第 9 版')
    } finally { w.unmount() }
  })
  it('keeps note and blocks sending when the server draft changed', async () => {
    const f = ideaFixture(), notes = [], requests = []
    const network = { ...services({ create: (...args) => requests.push(args) }), draftSource: f.source, showToast: m => notes.push(m) }
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: network } })
    try {
      await w.vm.prefillTool('a0', f.ref.text, undefined, f.ref)
      await w.get('textarea').setValue('我的补充'); f.draft.revision++
      await w.get('.probe-send').trigger('click'); await flushPromises()
      expect(requests).to.be.empty; expect(f.writes).to.be.empty
      expect(notes.at(-1)).to.include('已有变化')
      expect(w.get('textarea').element.value).to.equal('我的补充')
    } finally { w.unmount() }
  })
  it('does not read on list, filters ACL, searches, pins, preserves text while closed and resets on revocation', async () => {
    let reads = 0
    const invalid = [{ systemAgent: true }, { canOperate: false }, { boundToMe: false }, { agentId: ' ' }]
    const w = mount(Dock, { props: { identityScope: 'user', roster: [...roster, ...invalid.map(x => ({ ...roster[0], ...x }))],
      services: services({ list: async () => { reads++; return { items: [] } } }) } })
    try {
      await w.get('.pm-launch').trigger('click')
      expect(w.findAll('.pm-row')).to.have.length(2)
      await w.get('[aria-label="置顶吴用"]').trigger('click')
      expect(w.get('.pm-row').text()).to.equal('吴用')
      await w.get('input').setValue('林')
      expect(w.findAll('.pm-row')).to.have.length(1)
      expect(reads).to.equal(0)
      await w.get('.pm-row button').trigger('click'); await flushPromises()
      await w.get('textarea').setValue('单独的密议')
      await w.get('[aria-label="全屏密议"]').trigger('click')
      await w.get('.pm-sheet').trigger('keydown', { key: 'Escape' })
      expect(w.get('.pm-sheet').classes()).not.to.include('full')
      expect(w.get('.pm-shade').attributes('style') || '').not.to.include('display: none')
      await w.get('.pm-sheet').trigger('keydown', { key: 'Escape' })
      expect(w.get('.pm-shade').attributes('style')).to.include('display: none')
      await w.get('.pm-launch').trigger('click')
      expect(w.get('textarea').element.value).to.equal('单独的密议')
      expect(reads).to.equal(1)
      await w.setProps({ error: true, roster: [] }); expect(w.get('textarea').element.value).to.equal('单独的密议')
      await w.setProps({ error: false, roster: [roster[1]] }); expect(w.find('textarea').exists()).to.equal(false)
      await w.setProps({ roster }); await w.findAll('.pm-row')[1].get('button').trigger('click'); await flushPromises()
      expect(w.get('textarea').element.value).to.equal('')
    } finally { w.unmount() }
  })
  it('keeps other agents and their attachment-only drafts when an inactive subject loses access', async () => {
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: services() } })
    const choose = async i => { await w.findAll('.pm-row')[i].get('button').trigger('click'); await flushPromises() }
    const back = () => w.get('[aria-label="返回好汉列表"]').trigger('click')
    const files = [{ fileId: '44', version: '2' }]
    try {
      await w.get('.pm-launch').trigger('click'); await choose(0)
      w.vm.$refs.panel.attach(files); await back(); await choose(1)
      expect(w.vm.$refs.panel.materialDraft().inputs).to.deep.equal([])
      await w.get('textarea').setValue('乙'); await back()
      expect(w.get('.pm-row').text()).to.include('草稿'); await choose(0)
      expect(w.vm.$refs.panel.materialDraft().inputs).to.deep.equal(files)
      await w.setProps({ roster: [roster[0]] }); await w.setProps({ roster }); await back(); await choose(1)
      expect(w.get('textarea').element.value).to.equal(''); await back(); await choose(0)
      expect(w.vm.$refs.panel.materialDraft().inputs).to.deep.equal(files)
    } finally { w.unmount() }
  })
  it('ignores a revoked read even after immediate reauthorization of the same agent', async () => {
    const reads = []
    const s = session({ list: () => new Promise(resolve => reads.push(resolve)) })
    try {
      s.choose('a0'); s.revoke('a0'); s.choose('a0')
      reads[0]({ items: [] }); await flushPromises(); expect(s.loading.value).to.equal(true)
      reads[1]({ items: [] }); await flushPromises(); expect(s.loading.value).to.equal(false)
    } finally { s.dispose() }
  })
  it('shares a named entry with the launcher and asks before replacing text or fixed inputs', async () => {
    let reads = 0, sends = 0
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: services({
      list: async () => { reads++; return { items: [] } }, create: () => { sends++ } }) } })
    const confirm = globalThis.confirm
    try {
      expect(w.vm.openFor('not-mine')).to.equal(false)
      expect(w.vm.openFor('a1')).to.equal(true); await flushPromises()
      await w.get('textarea').setValue('原稿')
      const files = [{ fileId: '44', version: '2' }]
      w.vm.$refs.panel.attach(files)
      await w.get('[aria-label="收起密议"]').trigger('click'); await w.get('.pm-launch').trigger('click')
      expect(w.get('textarea').element.value).to.equal('原稿')
      globalThis.confirm = () => false
      expect(await w.vm.prefillTool('a1', '工具说明')).to.equal(false)
      expect(w.vm.$refs.panel.materialDraft().inputs).to.deep.equal(files)
      expect(w.get('textarea').element.value).to.equal('原稿')
      globalThis.confirm = () => true
      expect(await w.vm.prefillTool('a1', '工具说明')).to.equal(true)
      expect(w.vm.$refs.panel.materialDraft().inputs).to.deep.equal([])
      expect(w.get('textarea').element.value).to.equal('工具说明')
      expect(reads).to.equal(1); expect(sends).to.equal(0)
    } finally { globalThis.confirm = confirm; w.unmount() }
  })
  it('isolates a draft card by agent and history slot, keeps notes on removal and clears it on revocation', async () => {
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: services({
      list: async (_, { search }) => ({ items: [{ ...search, id: '101' }] }),
      getById: async (_, id, opts) => opts.onSuccess([]) }) } })
    const tool = { title: '聚餐分账', code: 't_' + 'a'.repeat(22), revision: 7 }
    const add = () => w.vm.prefillTool('a0', '第 7 版说明', undefined, tool)
    try {
      expect(await add()).to.equal(true)
      expect(w.get('.pm-tool-card summary').text()).to.include(tool.title)
      expect(w.get('textarea').element.value).to.equal('')
      await w.get('textarea').setValue('按人数分摊'); expect(await add()).to.equal(true)
      await w.get('.probe-new').trigger('click'); expect(w.find('.pm-tool-card').exists()).to.equal(false)
      await w.get('.probe-history').trigger('click'); await flushPromises()
      expect(w.get('.pm-tool-card details div').text()).to.equal('第 7 版说明')
      w.vm.openFor('a1'); await flushPromises(); expect(w.find('.pm-tool-card').exists()).to.equal(false)
      w.vm.openFor('a0'); await flushPromises(); await w.get('[aria-label="移除工具草稿"]').trigger('click')
      expect(w.find('.pm-tool-card').exists()).to.equal(false)
      expect(w.get('textarea').element.value).to.equal('按人数分摊')
      await w.get('textarea').setValue(''); await add()
      await w.setProps({ roster: [roster[1]] }); await w.setProps({ roster }); w.vm.openFor('a0'); await flushPromises()
      expect(w.find('.pm-tool-card').exists()).to.equal(false); expect(w.get('textarea').element.value).to.equal('')
    } finally { w.unmount() }
  })
  it('sends one ordinary message with the exact instruction and optional note, without UI metadata', async () => {
    const payloads = []
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: services({
      create: async (_, body, opts) => { payloads.push(body); opts.onStream({ conversationId: '102' }); opts.onStreamEnd() } }) } })
    try {
      const instruction = '原说明\n含换行'
      await w.vm.prefillTool('a1', instruction, undefined, { title: '测试', code: 't_' + 'a'.repeat(22), revision: 7 })
      await w.get('textarea').setValue('补充'); expect(payloads).to.have.length(0)
      await w.get('.probe-send').trigger('click'); await flushPromises()
      expect(payloads).to.have.length(1)
      expect(payloads[0]).to.deep.include({ targetAgentId: 'a1', content: instruction + '\n补充' })
      expect(payloads[0].metadata).not.to.have.property('reference')
      expect(w.find('.pm-tool-card').exists()).to.equal(false)
    } finally { w.unmount() }
  })
  it('rejects closed, stale and superseded tool prefills while loading the named conversation', async () => {
    let finish
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: services({
      list: () => new Promise(resolve => { finish = resolve }) }) } })
    try {
      const first = w.vm.prefillTool('a0', '第一份')
      const second = w.vm.prefillTool('a0', '第二份')
      finish({ items: [] }); expect(await first).to.equal(false); expect(await second).to.equal(true)
      expect(w.get('textarea').element.value).to.equal('第二份')
      const late = w.vm.prefillTool('a1', '第三份'); await w.get('[aria-label="收起密议"]').trigger('click')
      finish({ items: [] }); expect(await late).to.equal(false)
      expect(await w.vm.prefillTool('a1', '原页面已离开', () => false)).to.equal(false)
      expect(w.get('textarea').element.value).to.equal('')
    } finally { w.unmount() }
  })
  it('distinguishes unavailable, empty and sole-agent direct entry', async () => {
    const w = mount(Dock, { props: { identityScope: 'user', roster: [], services: services(), error: true } })
    try {
      await w.get('.pm-launch').trigger('click'); await w.get('p button').trigger('click')
      expect(w.emitted('retry')).to.have.length(1)
      await w.setProps({ error: false }); expect(w.text()).to.include('前往名册')
      await w.setProps({ roster: [roster[1]] }); expect(w.get('header').text()).to.equal('吴用')
    } finally { w.unmount() }
  })
  it('restores exact old and empty thread drafts separately, never retargets missing history', async () => {
    let old = '101'
    const s = session({ list: async (_, { search }) => ({ items: [{ ...search, id: search.conversationScopeKey === 'agent:a0' ? old : '102' }] }),
      getById: async (_, id, opts) => opts.onSuccess([]) })
    const choose = async id => { expect(s.choose(id)).to.equal(true); await flushPromises() }
    try {
      await choose('a0'); expect(s.chat.conversationId.value).to.equal('101')
      s.chat.setDraft('甲旧'); s.start(); s.chat.setDraft('甲新')
      await choose('a1'); expect(s.chat.draft.value).to.equal(''); s.chat.setDraft('乙')
      await choose('a0'); expect(s.chat.draft.value).to.equal('甲新')
      await s.select('101'); expect(s.chat.draft.value).to.equal('甲旧')
      await choose('a1'); expect(s.chat.draft.value).to.equal('乙')
      old = '103'; await choose('a0'); expect(s.failed.value).to.include('重选'); expect(s.send()).to.equal(false)
    } finally { s.dispose() }
  })
  it('discards only a successfully deleted thread and preserves its empty slot', async () => {
    let deny = true
    const s = session({ list: async (_, { search }) => ({ items: [{ ...search, id: '101' }] }),
      getById: async (_, id, opts) => opts.onSuccess([]), delete: async () => { if (deny) throw Error('offline') } })
    try {
      s.choose('a0'); await flushPromises(); s.chat.setDraft('旧稿'); s.start(); s.chat.setDraft('新稿')
      await s.select('101'); expect(await s.remove('101')).to.equal(false); expect(s.chat.draft.value).to.equal('旧稿')
      deny = false; expect(await s.remove('101')).to.equal(true); expect(s.chat.draft.value).to.equal('新稿')
      await s.select('101'); expect(s.chat.draft.value).to.equal(''); expect(s.hasDraft('a0')).to.equal(true)
    } finally { s.dispose() }
  })
  it('sends only the chosen subject and fences page work, attachments and overlapping sends', async () => {
    const blocked = ref(true), occupied = ref(true), payloads = []
    const s = session({ create: async (_, body, opts) => { payloads.push(body); opts.onStream({ conversationId: '102' }); opts.onStreamEnd() } }, blocked, occupied)
    try {
      occupied.value = false; s.choose('a1'); await flushPromises(); s.chat.setDraft('原页无关')
      expect(s.send()).to.equal(false); blocked.value = false; occupied.value = true
      expect(s.choose('a0')).to.equal(false); occupied.value = false
      const sent = s.send(); expect(s.send()).to.equal(false); expect(s.choose('a0')).to.equal(false); await sent
      expect(payloads).to.have.length(1)
      expect(payloads[0]).to.deep.include({ conversationScopeType: 'private', conversationScopeKey: 'agent:a1', targetAgentIds: ['a1'] })
      expect(payloads[0]).not.to.have.property('taskId')
    } finally { s.dispose() }
  })
  it('rejects late history after disposal and never sends on history failure', async () => {
    let resolve
    const s = session({ list: () => new Promise(done => { resolve = done }) })
    s.choose('a0'); s.dispose(); resolve({ items: [] }); await flushPromises(); expect(s.send()).to.equal(false)
    const failed = session({ list: async () => { throw Error('offline') } })
    try { failed.choose('a0'); await flushPromises(); expect(failed.failed.value).not.to.equal(''); expect(failed.send()).to.equal(false) }
    finally { failed.dispose() }
  })
})

import { parsePrivateInbox, privateTailVisible } from '../src/composables/juyiting/usePrivateInbox.js'
describe('Private inbox', () => {
  const t = { agentId: 'a1', conversationId: '42', title: '草稿说明', generation: '1', messageId: '9007199254740993', throughSequence: '2', unreadCount: '2' }
  it('keeps counts exact and only includes allowed subjects', () => {
    const data = parsePrivateInbox({ pins: [], threads: [t, { ...t, conversationId: '43' }, { ...t, agentId: 'other' }] }, roster)
    expect(data.total).to.equal('4')
    expect(data.threads.get('42').messageId).to.equal(t.messageId)
    for (const thread of [{ ...t, generation: '0' }, { ...t, throughSequence: 3 }, { ...t, unreadCount: '3' }]) {
      expect(() => parsePrivateInbox({ pins: [], threads: [thread] }, roster)).to.throw()
    }
  })
  it('does not acknowledge hidden, detached or unfocused content', () => {
    expect(privateTailVisible(null, t.messageId)).to.equal(false)
    expect(privateTailVisible(document.createElement('div'), t.messageId)).to.equal(false)
  })
})

import { armoryDraftSource } from '../src/components/tools/armoryDraftSource.js'
import { makerInstruction } from '../src/components/tools/armoryIdeas.js'
function ideaFixture () {
  const code = 't_' + 'a'.repeat(22), writes = [], confirmed = []
  const draft = { revision: 7, draftSha: 'a'.repeat(64), document: { title: '出游助手', description: '两天一夜', operation: 'idea' } }
  const ref = { code, title: draft.document.title, text: makerInstruction(code, draft), draftSha: draft.draftSha, revision: 7, idea: true }
  const api = {
    get: async path => path === `/my-tools/${code}/draft` ? structuredClone(draft) : { agentId: 'a0', skills: { status: 'AVAILABLE', items: [{ skillKey: 'tool-maker', installationVerified: true, runtimeState: 'RUNTIME_READY' }] } },
    post: async (path, body) => {
      writes.push([path, body]); draft.document.description = body.description; draft.revision++; draft.draftSha = 'b'.repeat(64)
      return { revision: draft.revision }
    }
  }
  return { draft, ref, api, writes, confirmed, source: armoryDraftSource(api, (...args) => confirmed.push(args)) }
}
describe('Armory explicit basics action', () => {
  for (const mode of ['conflict', 'timeout', 'revoked', 'newer', 'aborted']) it(`does not report a successful save on ${mode}`, async () => {
    const f = ideaFixture(), ctrl = new AbortController()
    if (mode === 'aborted') ctrl.abort()
    if (mode === 'revoked') f.api.get = async () => { throw new Error('revoked') }
    f.api.post = async () => {
      f.writes.push(1)
      if (mode === 'newer') { f.draft.revision = 9; return { revision: 8 } }
      throw Object.assign(new Error(), { status: mode === 'conflict' ? 409 : 504 })
    }
    let error
    try { await f.source.save(f.ref, roster[0], ctrl.signal, '补充说明') } catch (e) { error = e }
    expect(error).to.exist; expect(f.confirmed).to.be.empty
    expect(f.writes).to.have.length(['aborted', 'revoked'].includes(mode) ? 0 : 1)
  })
})
