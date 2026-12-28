import { expect } from 'chai'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import * as Vue from 'vue'
import { compileScript, parse } from '@vue/compiler-sfc'
import { flushPromises, mount } from '@vue/test-utils'
import * as wire from '../src/composables/juyiting/hallTeamDelivery.js'
import * as results from '../src/composables/juyiting/hallTeamResults.js'

const { readTeamResults } = results

function load (name, children) {
  const filename = `${name}.vue`
  const { descriptor } = parse(readFileSync(new URL(`../src/components/juyiting/${filename}`, import.meta.url), 'utf8'), { filename })
  const script = compileScript(descriptor, { id: name, inlineTemplate: true }).content
    .replace(/^import\s*\{([^}]+)\} from .*$/gm, (_, keys) => `const {${keys.replace(/ as /g, ': ')}} = deps`)
    .replace(/^import (\w+) from .*$/gm, 'const $1 = deps.$1').replace('export default', 'return')
  return new Function('deps', script)({ ...Vue, ...wire, ...results, ...children })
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

const shot = { caption: '5月6日预告', endMs: 15000, startMs: 0, visual: '特写：折叠水杯展开' }
const nextShot = { startMs: 15000, endMs: 30001, visual: '<b>轻便水杯</b>', caption: '  预约\n见群公告  ' }
const timeline = ` ${JSON.stringify([shot, nextShot], null, 2)}\r\n`
async function showResults (items) {
  const agentApi = { execute: async () => ({ ...response, items }) }
  const wrapper = mount(load('HallTeamResults', { agentApi }), { props: { target: { taskId, deliveryId } } })
  for (let i = 0; i < 100 && !wrapper.find('pre').exists(); i++) await new Promise(resolve => setTimeout(resolve, 1))
  return wrapper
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
  it('names only exact final purposes and never guesses a shot list from content', async () => {
    const purposes = ['faq', 'shots', 'social', 'notice', 'basis', 'SHOTS', 'timeline', 'constructor', '__proto__']
    const wrapper = await showResults(purposes.map(purpose => ({ ...item(purpose, timeline), purpose })))
    try {
      expect(wrapper.findAll('h3').map(h => h.text().split(' · ')[1])).to.deep.equal([
        '常见问题', '分镜脚本', '社群文案', '通知正文', '依据', ...purposes.slice(5)
      ])
      expect(wrapper.findAll('details')).to.have.length(1)
      expect(wrapper.findAll('pre').map(p => p.element.textContent)).to.deep.equal(purposes.map(() => timeline))
    } finally { wrapper.unmount() }
  })
  it('keeps the whole original visible on ambiguous, lossy or nonstandard shots without changing verification', async () => {
    const row = JSON.stringify(shot)
    const bad = ['not JSON', '{}', '[]', '[null]', `[${row},]`, `[${row},{}]`,
      `[{"visual":"丢失",${row.slice(1)}]`, `[{"cap\\u0074ion":"丢失",${row.slice(1)}]`,
      ...['-0', '0.00000000000000000001', '0e1'].map(value => `[${row.replace('"startMs":0', `"startMs":${value}`)}]`),
      ...[{ caption: undefined }, { extra: '不得隐藏' }, { visual: null }, { caption: '  ' }, { visual: 1 },
        { visual: '\u0000' }, { caption: '\ud800' }, { startMs: '0' }, { startMs: -1 }, { endMs: 0 },
        { endMs: 2.25 }, { endMs: Number.MAX_SAFE_INTEGER + 1 }].map(patch => JSON.stringify([{ ...shot, ...patch }])),
      ...[{ startMs: 14999 }, { startMs: 15001 }, { endMs: 14000 }, { caption: false }]
        .map(patch => JSON.stringify([shot, { ...nextShot, ...patch }]))]
    const wrapper = await showResults(bad.map((text, i) => ({ ...item(String(i), text), purpose: 'shots' })))
    try {
      expect(wrapper.emitted('verified').at(-1)[0]).to.deep.equal({ taskId, deliveryId })
      expect(wrapper.findAll('article > pre').map(p => p.element.textContent)).to.deep.equal(bad)
      expect(wrapper.find('details, ol').exists()).to.equal(false)
    } finally { wrapper.unmount() }
  })
  it('falls back to the original for invisible or forbidden shot text in either field', () => {
    for (const field of ['caption', 'visual']) {
      for (const value of ['\u200b', ' \t\n', '\u200d\ufe0f\u{e0100}', ' \u2060\t\u00ad ', '字\u202e', '字\u0000']) {
        const text = JSON.stringify([shot, { ...nextShot, [field]: value }])
        expect(results.presentTeamResult({ purpose: 'shots', text })).to.include({ text, shots: null })
      }
    }
  })
  it('preserves visible shot text and joined emoji verbatim', () => {
    const visual = ' \u200b特写\u2060 ', caption = '👩\u200d💻'
    const text = JSON.stringify([{ ...shot, visual, caption }])
    expect(results.presentTeamResult({ purpose: 'shots', text }).shots[0]).to.include({ visual, caption })
  })
  it('formats shots as plain text, keeps the closed original in the DOM, exports it verbatim and clears both on switch', async () => {
    const wrapper = await showResults([{ ...item('a', timeline), purpose: 'shots' }])
    const original = [navigator.clipboard, URL.createObjectURL, URL.revokeObjectURL, window.HTMLAnchorElement.prototype.click]
    let copied, blob, finishCopy
    try {
      expect(wrapper.text()).to.include('排版预览')
      const shots = wrapper.findAll('ol li')
      expect(shots).to.have.length(2)
      for (const [i, range] of ['0–15 秒', '15–30.001 秒'].entries()) {
        expect(shots[i].text()).to.include(`第 ${i + 1} 镜`).and.include(range).and.include('画面').and.include('字幕')
        const { visual, caption } = [shot, nextShot][i]
        expect(shots[i].element.textContent).to.include(visual).and.include(caption)
      }
      expect(wrapper.find('b').exists()).to.equal(false)
      expect(wrapper.get('details').element.open).to.equal(false)
      expect(wrapper.get('summary').text()).to.include('原文')
      expect(wrapper.get('details pre').element.textContent).to.equal(timeline)
      navigator.clipboard = { writeText: value => new Promise(resolve => { copied = value; finishCopy = resolve }) }
      URL.createObjectURL = value => { blob = value; return 'blob:test' }
      URL.revokeObjectURL = () => {}
      window.HTMLAnchorElement.prototype.click = () => {}
      const buttons = wrapper.findAll('article button')
      expect(buttons.map(b => b.text())).to.deep.equal(['复制原文', '下载原文'])
      await buttons[0].trigger('click')
      await buttons[1].trigger('click')
      expect(copied).to.equal(timeline)
      expect(await blob.text()).to.equal(timeline)
      await wrapper.setProps({ target: { taskId: 'other', deliveryId } })
      finishCopy()
      await flushPromises()
      expect(wrapper.find('article').exists()).to.equal(false)
      expect(wrapper.text()).not.to.include('已复制')
      expect(wrapper.emitted('verified').at(-1)[0]).to.equal(null)
    } finally {
      wrapper.unmount()
      ;[navigator.clipboard, URL.createObjectURL, URL.revokeObjectURL, window.HTMLAnchorElement.prototype.click] = original
    }
  })
  for (const [holdState, paused, visible] of [
    ['HELD', true, true], ['HELD', false, false], ['CAPTURED', true, false], ['RELEASED', true, false]
  ]) {
    it(`shows the pause notice only for paused HELD tasks (${holdState}, paused=${paused})`, () => {
      const Progress = load('HallTeamProgress', { HallTeamTerms: { render: () => null } })
      const team = { snapshot: { taskId, holdState, paused, plan: { template: 'notice:1', nodes: [] }, nodes: [], allowedActions: [] } }
      const wrapper = mount(Progress, { props: { team } })
      try {
        expect(wrapper.text().includes('已暂停新步骤，在途仍可完成')).to.equal(visible)
      } finally { wrapper.unmount() }
    })
  }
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
