import { expect } from 'chai'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import * as Vue from 'vue'
import { compileScript, parse } from '@vue/compiler-sfc'
import { flushPromises, mount } from '@vue/test-utils'
import * as wire from '../src/composables/juyiting/hallTeamDelivery.js'
import { readTeamResults } from '../src/composables/juyiting/hallTeamResults.js'

function load (name, children) {
  const filename = `${name}.vue`
  const { descriptor } = parse(readFileSync(new URL(`../src/components/juyiting/${filename}`, import.meta.url), 'utf8'), { filename })
  const script = compileScript(descriptor, { id: name, inlineTemplate: true }).content
    .replace(/^import\s*\{([^}]+)\} from .*$/gm, (_, keys) => `const {${keys.replace(/ as /g, ': ')}} = deps`)
    .replace(/^import (\w+) from .*$/gm, 'const $1 = deps.$1').replace('export default', 'return')
  return new Function('deps', script)({ ...Vue, ...wire, readTeamResults, ...children })
}
const taskId = '任务/a?#', deliveryId = 'd:/一?x'
const item = (artifactId, text) => ({ artifactId, artifactVersion: '1', purpose: `成果${artifactId}`, text,
  contentHash: createHash('sha256').update(text).digest('hex') })
const first = item('a', ' <b>正文</b>\n第二行\r\n'), second = item('b', '说明')
const response = { schema: 'team-2', taskId, deliveryId, items: [second, first] }
const expected = [first, second].map(({ artifactId, artifactVersion, purpose, contentHash }) => ({ artifactId, artifactVersion, purpose, contentHash }))
const read = (data, rows) => readTeamResults({ execute: async () => data }, { taskId, deliveryId, expected: rows }, new AbortController().signal)
async function rejects (data, rows) {
  const result = await read(data, rows).then(() => 'accepted', () => 'rejected')
  expect(result).to.equal('rejected')
}

describe('team-2 formal results', () => {
  it('uses the exact authenticated, encoded, query-free GET and returns the entire checked batch in review order', async () => {
    const { signal } = new AbortController()
    const api = { execute: async request => {
      expect(request).to.deep.equal({ method: 'GET', url: `/tasks/${encodeURIComponent(taskId)}/team/deliveries/${encodeURIComponent(deliveryId)}/results`,
        headers: { 'Team-Protocol': 'team-2' }, needAuth: true, autoLoading: false, signal })
      return response
    } }
    const results = await readTeamResults(api, { taskId, deliveryId, expected }, signal)
    expect(results.map(r => r.text)).to.deep.equal([first.text, second.text])
  })
  it('rejects foreign, empty, missing, extra, duplicate, manifest, substituted and damaged results atomically', async () => {
    for (const patch of [{ schema: 'team-1' }, { taskId: 'other' }, { deliveryId: 'other' }, { items: [] }, { items: [first] },
      { items: [first, second, item('c', 'extra')] }, { items: [first, first] }]) await rejects({ ...response, ...patch }, expected)
    for (const patch of [{ artifactId: 'other' }, { artifactVersion: 1 }, { artifactVersion: '2' }, { purpose: '不同' },
      { contentHash: second.contentHash }, { text: '不同' }, { displayRole: 'MANIFEST' }, item('a', '重算摘要')]) {
      await rejects({ ...response, items: [{ ...first, ...patch }, second] }, expected)
    }
    await rejects(response, [expected[0], expected[0]])
    await rejects(response, [])
    for (const items of [[first, first], [{ ...first, purpose: 'manifest' }], [{ ...first, text: '错' }], [item('a', '')]]) {
      await rejects({ ...response, items })
    }
  })
  it('measures exact UTF-8 bytes rather than code units even outside review', async () => {
    const limit = '🍵'.repeat(8192)
    expect((await read({ ...response, items: [item('a', limit)] }))[0].text).to.equal(limit)
    await rejects({ ...response, items: [item('a', limit + 'x')] })
  })
  it('reads HELD and CAPTURED only on demand, discards stale replies and copies/downloads literal text', async () => {
    const requests = []
    const agentApi = { execute: req => new Promise((resolve, reject) => requests.push({ req, resolve, reject })) }
    const Progress = load('HallTeamProgress', { HallTeamTerms: { render: () => null }, HallTeamResults: load('HallTeamResults', { agentApi }) })
    const team = Vue.reactive({ snapshot: { taskId, holdState: 'HELD', deliveryRef: { deliveryId, deliveryVersion: '1' },
      plan: { template: 'notice:1', nodes: [] }, nodes: [], allowedActions: [] } })
    const wrapper = mount(Progress, { props: { team } })
    const toggle = () => wrapper.get('button[aria-expanded]').trigger('click')
    const original = [navigator.clipboard, URL.createObjectURL, URL.revokeObjectURL, window.HTMLAnchorElement.prototype.click]
    let copied, blob, revoked, filename
    try {
      expect(requests).to.be.empty
      await toggle()
      expect(requests[0].req.url).to.include(encodeURIComponent(deliveryId))
      await toggle()
      expect(requests[0].req.signal.aborted).to.equal(true)
      await toggle()
      team.snapshot = { ...team.snapshot, holdState: 'CAPTURED', deliveryRef: { deliveryId: 'new', deliveryVersion: '2' } }
      await Vue.nextTick()
      expect(requests[1].req.signal.aborted).to.equal(true)
      expect(requests).to.have.length(2)
      await toggle()
      expect(requests[2].req.url).to.include('/deliveries/new/results')
      requests[1].resolve(response)
      requests[2].reject(new Error('private diagnostic'))
      await flushPromises()
      expect(wrapper.text()).not.to.include('private diagnostic')
      expect(wrapper.find('pre').exists()).to.equal(false)
      await wrapper.get('.team-results button').trigger('click')
      requests[3].resolve({ ...response, deliveryId: 'new', items: [first] })
      for (let i = 0; i < 100 && !wrapper.find('pre').exists(); i++) await new Promise(resolve => setTimeout(resolve, 1))
      expect(wrapper.get('pre').element.textContent).to.equal(first.text)
      expect(wrapper.find('pre b').exists()).to.equal(false)
      navigator.clipboard = { writeText: async value => { copied = value } }
      URL.createObjectURL = value => { blob = value; return 'blob:test' }
      URL.revokeObjectURL = value => { revoked = value }
      window.HTMLAnchorElement.prototype.click = function () { filename = this.download }
      const buttons = wrapper.findAll('article button')
      await buttons[0].trigger('click')
      await buttons[1].trigger('click')
      expect(copied).to.equal(first.text)
      expect(await blob.text()).to.equal(first.text)
      expect(blob.type).to.equal('text/plain;charset=utf-8')
      expect(filename).to.match(/\.txt$/)
      expect(revoked).to.equal('blob:test')
      team.snapshot.holdState = 'RELEASED'
      await Vue.nextTick()
      expect(wrapper.find('pre').exists()).to.equal(false)
      expect(wrapper.find('button[aria-expanded]').exists()).to.equal(false)
      expect(requests[3].req.signal.aborted).to.equal(true)
    } finally {
      wrapper.unmount()
      ;[navigator.clipboard, URL.createObjectURL, URL.revokeObjectURL, window.HTMLAnchorElement.prototype.click] = original
    }
  })
})
