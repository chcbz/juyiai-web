import { expect } from 'chai'
import { ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { contentKey, privateContentThreads } from '../src/composables/juyiting/privateContentThreads.js'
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
  let descriptor
  beforeEach(() => {
    descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    const map = new Map()
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => map.get(k), setItem: (k, v) => map.set(k, v) } })
  })
  afterEach(() => { if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor); else delete globalThis.localStorage })
  before(() => {
    for (const key of ['Element', 'HTMLElement', 'SVGElement', 'Node']) if (!globalThis[key]) {
      installed.push(key); Object.defineProperty(globalThis, key, { value: window[key], configurable: true })
    }
  })
  after(() => { for (const key of installed) delete globalThis[key] })
  it('moves one launcher into the header without dropping the sheet or bypassing suspension', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: services({}) } })
    try {
      const button = w.get('.pm-launch').element
      await w.setProps({ launcherHost: host })
      expect(host.querySelector('.pm-launch')).to.equal(button)
      expect(w.find('.pm-launch').exists()).to.equal(false)
      button.click(); await flushPromises()
      expect(button.style.display).to.equal('none')
      await w.setProps({ launcherHost: null })
      expect(w.get('.pm-launch').element).to.equal(button)
      expect(button.getAttribute('aria-expanded')).to.equal('true')
      await w.get('[aria-label="收起密议"]').trigger('click')
      await w.setProps({ launcherHost: host, suspended: true })
      expect(button.style.display).to.equal('none')
      await w.setProps({ suspended: false })
      expect(button.style.display).not.to.equal('none')
    } finally { w.unmount(); host.remove() }
  })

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
  it('uses ordinary private chat for a natural edit request even with the obsolete draft capability', async () => {
    const f = ideaFixture(), sends = [], posts = []
    const network = services({
      get: async path => path === '/capabilities' ? { ...await getHallCapabilities(path), privateDraft: true } : getHallCapabilities(path),
      post: async path => { posts.push(path) },
      create: async (_, body, opts) => { sends.push(body); opts.onStream({ conversationId: '102' }); opts.onStreamEnd() }
    })
    network.draftSource = f.source
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: network } })
    try {
      await flushPromises(); await w.vm.prefillTool('a0', f.ref.text, undefined, f.ref); await flushPromises()
      expect(w.find('.pm-linked').exists()).to.equal(false)
      expect(w.get('.pm-tool-card').text()).to.include('出游助手')
      await w.get('.pm-suggestions button').trigger('click')
      expect(w.get('textarea').element.value).to.include('梳理需求')
      expect(w.find('.pm-suggestions button').exists()).to.equal(false)
      expect(sends).to.be.empty
      const note = '请加上周末出发提醒'
      await w.get('textarea').setValue(note); expect(sends).to.be.empty
      await w.get('.probe-send').trigger('click'); await flushPromises()
      expect(sends).to.have.length(1)
      expect(sends[0]).to.deep.include({ targetAgentId: 'a0', conversationScopeType: 'private', content: f.ref.text + '\n' + note })
      expect(posts).not.to.include('/private/context'); expect(f.writes).to.be.empty
      expect(sends[0].content).to.include('仅提问或讨论时只给建议').and.to.include('不新建、不发布')
    } finally { w.unmount() }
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
  it('picks a verified maker inside the dock and switches only the tool, not personal notes', async () => {
    const w = mount(Dock, { props: { identityScope: 'user', roster, services: services({}) } })
    const intent = { makerIds: ['a0','a1'], instruction: '制作说明', reference: { title: '分账', code: 't_' + 'a'.repeat(22), revision: 2 } }
    try {
      await w.vm.openMaker(intent, () => true, id => id === 'a0'); await flushPromises()
      expect(w.findAll('.pm-makers button')).to.have.length(1)
      await w.setProps({ roster: [roster[1]] })
      expect(w.get('.pm-makers').text()).to.include('制作好汉已不可用')
      expect(w.find('textarea').exists()).to.equal(false)
      await w.setProps({ roster })
      await w.vm.openMaker(intent, () => true, () => true); await flushPromises()
      await w.get('.pm-makers button').trigger('click'); await flushPromises()
      expect(w.get('.pm-tool-card summary').text()).to.include('分账')
      await w.get('textarea').setValue('仅给林冲')
      await w.get('[aria-label="切换制作好汉"]').trigger('click')
      await w.findAll('.pm-makers button')[1].trigger('click'); await flushPromises()
      expect(w.get('header').text()).to.include('吴用')
      expect(w.get('.pm-tool-card summary').text()).to.include('分账')
      expect(w.get('textarea').element.value).to.equal('')
      await w.vm.openMaker({ ...intent, targetAgentId: 'a0' }, () => true, () => true); await flushPromises()
      expect(w.get('textarea').element.value).to.equal('仅给林冲')
    } finally { w.unmount() }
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
      expect(await add()).to.equal(true)
      expect(w.get('.pm-tool-card details div').text()).to.equal('第 7 版说明')
      w.vm.openFor('a1'); await flushPromises(); expect(w.find('.pm-tool-card').exists()).to.equal(false)
      await add(); await flushPromises(); await w.get('[aria-label="移除工具草稿"]').trigger('click')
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
  it('separates owner, agent and version, rejects lossy ids and tolerates denied storage', () => {
    const first = privateContentThreads('alice'), other = privateContentThreads('bob')
    const key = version => contentKey({ kind: 'WORKSPACE_VERSION', id: '77', version })
    first.remember('a0', key('1'), Number.MAX_SAFE_INTEGER + 1)
    expect(first.find('a0', key('1'))).to.equal(undefined)
    first.remember('a0', key('1'), '9007199254740999')
    expect(other.find('a0', key('1'))).to.equal(undefined)
    expect(first.find('a1', key('1'))).to.equal(undefined)
    expect(first.find('a0', key('2'))).to.equal(undefined)
    expect(privateContentThreads('alice').find('a0', key('1'))).to.equal('9007199254740999')
    first.revoke('a0'); expect(first.find('a0', key('1'))).to.equal(undefined)
    const offline = privateContentThreads('alice', () => { throw Error('disabled') })
    offline.remember('a0', key('1'), '1'); expect(offline.find('a0', key('1'))).to.equal('1')
    offline.remove('1'); expect(offline.find('a0', key('1'))).to.equal(undefined)
  })
  it('never applies a late author snapshot after switching tools', async () => {
    const f = ideaFixture(), network = services()
    network.draftSource = f.source
    let release
    f.api.get = () => new Promise(resolve => { release = resolve })
    const w = mount(Dock, { props: { identityScope: 'late', roster, services: network } })
    try {
      await w.vm.prefillTool('a0', f.ref.text, undefined, { ...f.ref, idea: false })
      await w.vm.prefillTool('a0', '工具乙', undefined, { ...f.ref, title: '乙', code: 't_' + 'e'.repeat(22) })
      release(f.draft); await flushPromises(); expect(f.confirmed).to.be.empty
      expect(w.get('.pm-tool-card').text()).to.include('乙')
    } finally { w.unmount() }
  })
  it('keeps unsent ordinary, separate tools and immutable file versions in disjoint slots', async () => {
    const w = mount(Dock, { props: { identityScope: 'separate', roster, services: services() } })
    const enter = id => w.vm.prefillTool('a0', id, undefined, { title: id, revision: 1, code: 't_' + id.repeat(22) })
    const file = version => w.vm.prefillContent('a0', { kind: 'WORKSPACE_VERSION', id: '77', version }, '读第' + version + '版', undefined, [{ fileId: '77', version }])
    try {
      w.vm.openFor('a0'); await flushPromises(); await w.get('textarea').setValue('日常')
      for (const id of ['a', 'b']) {
        expect(await enter(id)).to.equal(true); expect(w.get('textarea').element.value).to.equal('')
        await w.get('textarea').setValue('留言' + id)
      }
      for (const v of ['1', '2', '1']) {
        expect(await file(v)).to.equal(true)
        expect(w.vm.$refs.panel.materialDraft().inputs).to.deep.equal([{ fileId: '77', version: v }])
        expect(w.get('textarea').element.value).to.equal('读第' + v + '版')
      }
      await enter('a'); expect(w.get('textarea').element.value).to.equal('留言a')
      await w.get('.pm-subject button:last-child').trigger('click'); await flushPromises()
      expect(w.get('textarea').element.value).to.equal('日常')
      await enter('b'); expect(w.get('textarea').element.value).to.equal('留言b')
    } finally { w.unmount() }
  })
  it('binds only a server id, restores it on remount and keeps ordinary chat off linked history', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), map = new Map(), calls = []
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => map.get(k), setItem: (k, v) => map.set(k, v) } })
    const id = '9007199254740995', obj = { kind: 'TOOL_DRAFT', id: 't_' + 'c'.repeat(22) }
    let rows = [id, '98']
    const api = { list: async (_, { search }) => ({ items: rows.map(id => ({ ...search, id })) }),
      getById: async (_, id, opts) => { calls.push(id); opts.onSuccess([]) },
      create: async (_, body, opts) => { calls.push(body.conversationId); opts.onStream({ conversationId: id }); opts.onStreamEnd() } }
    let s = session(api)
    try {
      s.choose('a0', null, obj); s.chat.setDraft('不落盘'); expect(map.size).to.equal(0); await s.send()
      expect(calls).to.deep.equal([null]); expect([...map.values()].join()).not.to.include('不落盘')
      s.dispose(); s = session(api); s.choose('a0'); await flushPromises(); expect(s.chat.conversationId.value).to.equal('98')
      s.choose('a0', null, obj); await flushPromises(); expect(s.chat.conversationId.value).to.equal(id)
      expect(calls).to.deep.equal([null, '98', id]); s.dispose(); rows = ['98']; s = session(api)
      s.choose('a0', null, obj); await flushPromises(); expect(s.failed.value).not.to.equal(''); expect(s.send()).to.equal(false)
      expect(calls).to.deep.equal([null, '98', id])
    } finally { s.dispose(); if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor); else delete globalThis.localStorage }
  })
  it('reconciles an exact settled request with the author draft without generating another send or save', async () => {
    const f = ideaFixture(), sends = []
    let view
    const network = services({ get: async path => path.startsWith('/requests/') ? view : getHallCapabilities(path),
      create: async (_, body, opts) => {
        sends.push(body)
        const base = { requestId: body.requestId, requestRevision: '1', conversationId: '501', conversationGeneration: '1', stateVersion: '3' }
        view = { ...base, state: 'COMPLETED', turns: [{ ...base, targetAgentId: 'a0', turnId: 'turn', state: 'FINAL_PERSISTED', lastDeltaSeq: '0', finalMessageId: '56' }] }
        f.draft.document.title = '新版出游助手'; f.draft.revision++; f.draft.draftSha = 'd'.repeat(64)
        opts.onStream({ conversationId: '501' }); opts.onStreamEnd()
      } })
    network.draftSource = f.source
    const w = mount(Dock, { props: { identityScope: 'terminal', roster, services: network } })
    try {
      await w.vm.prefillTool('a0', f.ref.text, undefined, f.ref); await w.get('.probe-send').trigger('click')
      for (let i = 0; i < 15 && !f.confirmed.length; i++) await new Promise(resolve => setTimeout(resolve, 10))
      expect(f.confirmed).to.have.length(1); expect(w.get('.pm-subject').text()).to.include('新版出游助手 · 第 8 版')
      expect(sends).to.have.length(1); expect(f.writes).to.be.empty
    } finally { w.unmount() }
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
