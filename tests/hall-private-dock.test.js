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
      await w.setProps({ error: true, roster: [] }); expect(w.emitted('revoked')).to.equal(undefined)
      await w.setProps({ error: false, roster: [roster[1]] }); expect(w.emitted('revoked')).to.have.length(1)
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
