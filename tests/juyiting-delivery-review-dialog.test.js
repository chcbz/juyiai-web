import { expect } from 'chai'
import { reviewItemTitle } from '../src/composables/juyiting/completedReviewRecords.js'
import { readFileSync } from 'node:fs'
import * as Vue from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createHash } from 'node:crypto'
import { presentTeamResult, readTeamResults } from '../src/composables/juyiting/hallTeamResults.js'

function load (name, dependencies) {
  const filename = `${name}.vue`
  const descriptor = parse(readFileSync(new URL(`../src/components/juyiting/${filename}`, import.meta.url), 'utf8'), { filename }).descriptor
  const source = compileScript(descriptor, { id: name, inlineTemplate: true }).content
    .replace(/^import\s+\{([^}]+)\}\s+from.*$/gm, (_, names) => `var { ${names.replace(/\s+as\s+/g, ': ')} } = deps`)
    .replace(/^import (\w+) from .*$/gm, 'const $1 = deps.$1').replace('export default', 'return')
  return new Function('deps', source)({ ...Vue, ...dependencies })
}
async function until (ready) {
  for (let i = 0; i < 100 && !ready(); i++) await new Promise(resolve => setTimeout(resolve, 1))
  expect(ready()).to.equal(true)
}
const agentApi = {}
const Dialog = load('HallDeliveryReviewDialog', { reviewItemTitle, HallTeamResults: load('HallTeamResults', { agentApi, presentTeamResult, readTeamResults }) })
const batch = { summary: '固定成果', items: [
  { artifactId: 'result', artifactVersion: '1', displayRole: 'RESULT', purpose: '正文', unavailableReason: null },
  { artifactId: 'manifest', artifactVersion: '1', displayRole: 'MANIFEST', purpose: 'manifest', unavailableReason: null }
] }
describe('shared delivery review modal interaction', () => {
  let prototype, oldShow, oldClose
  const installed = []
  before(() => {
    for (const name of ['Element', 'HTMLElement', 'SVGElement', 'Node']) if (!globalThis[name]) {
      installed.push(name); Object.defineProperty(globalThis, name, { value: window[name], configurable: true })
    }
    prototype = Object.getPrototypeOf(document.createElement('dialog'))
    oldShow = Object.getOwnPropertyDescriptor(prototype, 'showModal'); oldClose = Object.getOwnPropertyDescriptor(prototype, 'close')
    Object.defineProperty(prototype, 'showModal', { configurable: true, value () { this.open = true } })
    Object.defineProperty(prototype, 'close', { configurable: true, value () { this.open = false; this.dispatchEvent(new window.Event('close')) } })
  })
  after(() => {
    for (const [name, original] of [['showModal', oldShow], ['close', oldClose]]) {
      if (original) Object.defineProperty(prototype, name, original); else delete prototype[name]
    }
    for (const name of installed) delete globalThis[name]
  })
  it('presents one captured ordinary text result without exposing manifest or source identifiers', async () => {
    const { submitted } = JSON.parse(readFileSync(new URL('./fixtures/juyiting/hall-text-review.json', import.meta.url), 'utf8'))
    const frozenBatch = submitted.currentDelivery
    const result = frozenBatch.items.find(item => item.displayRole === 'RESULT')
    const wrapper = mount(Dialog, { props: { open: true, context: submitted, frozenBatch }, attachTo: document.body })
    try {
      await flushPromises()
      expect(wrapper.findAll('.review-preview')).to.have.length(1)
      expect(wrapper.text()).to.include('本次验收包含 1 项成果').and.not.include(result.purpose)
      expect(wrapper.get('li strong').text()).to.equal(result.display.title)
      expect(wrapper.get('.review-preview').attributes('aria-label')).to.include(result.display.title)
      for (const hidden of [frozenBatch.deliveryId, frozenBatch.batchSha256, result.source.requestId, ...frozenBatch.items.map(item => item.artifactId)]) {
        expect(wrapper.text()).not.to.include(hidden)
      }
      await wrapper.get('.review-preview').trigger('click')
      expect(wrapper.emitted('preview')).to.deep.equal([[result]])
      expect(wrapper.emitted('confirm')).to.equal(undefined)
      await wrapper.get('.review-confirm').trigger('click')
      expect(wrapper.emitted('confirm')).to.have.length(1)
      await wrapper.setProps({ pending: true })
      expect(wrapper.get('.review-confirm').element.disabled).to.equal(true)
    } finally { wrapper.unmount() }
  })
  it('numbers only visible results and does not substitute identifiers or unavailable titles', async () => {
    const [result, manifest] = batch.items
    const titled = { ...result, display: { title: '说明'.repeat(100) } }
    const hidden = { ...result, artifactId: 'hidden', display: { title: 'private-name', unavailableReason: 'METADATA_UNAVAILABLE' } }
    const anonymous = { ...result, artifactId: 'anonymous', source: { outputId: 'output-1' }, display: { title: ' output-1 ' } }
    const missing = { ...result, artifactId: 'missing', unavailableReason: 'VERSION_UNAVAILABLE' }
    const frozenBatch = { ...batch, items: [manifest, titled, hidden, anonymous, missing] }
    const wrapper = mount(Dialog, { props: { open: true, frozenBatch }, attachTo: document.body })
    try {
      expect(wrapper.findAll('li strong').map(node => node.text())).to.deep.equal([titled.display.title, '成果 2', '成果 3', '成果 4'])
      expect(wrapper.findAll('.review-preview')[3].element.disabled).to.equal(true)
      expect(wrapper.emitted('confirm')).to.equal(undefined)
    } finally { wrapper.unmount() }
  })
  it('requires the verified frozen team batch, never mounts generic preview, retries and drops late reads', async () => {
    const text = '<img src=x> 正式成果\n第二行'
    const result = { artifactId: 'result', artifactVersion: '1', purpose: '正文', contentHash: createHash('sha256').update(text).digest('hex') }
    const frozenBatch = { ...batch, deliveryId: 'd', items: [{ ...result, displayRole: 'RESULT' }, batch.items[1]] }
    const context = { schemaVersion: 3, taskId: 't', currentDelivery: frozenBatch }
    const response = { schema: 'team-2', taskId: 't', deliveryId: 'd', items: [{ ...result, text }] }
    const reads = []
    agentApi.execute = req => new Promise(resolve => reads.push({ req, resolve }))
    const wrapper = mount(Dialog, { props: { open: true, context, frozenBatch }, slots: { preview: '通用预览' } })
    const confirm = () => wrapper.get('.review-confirm')
    try {
      expect(wrapper.text()).not.to.include('通用预览')
      expect(wrapper.find('.review-preview').exists()).to.equal(false)
      expect(confirm().element.disabled).to.equal(true)
      reads[0].resolve({ ...response, items: [{ ...result, text: '被篡改' }] })
      await until(() => wrapper.find('[role="alert"]').exists())
      expect(wrapper.text()).not.to.include('被篡改')
      await confirm().trigger('click')
      expect(wrapper.emitted('confirm')).to.equal(undefined)
      await wrapper.get('.team-results button').trigger('click')
      reads[1].resolve(response)
      await until(() => !confirm().element.disabled)
      expect(wrapper.get('pre').element.textContent).to.equal(text)
      expect(wrapper.find('img').exists()).to.equal(false)
      await confirm().trigger('click')
      expect(wrapper.emitted('confirm')).to.have.length(1)
      await wrapper.setProps({ context: { ...context, taskVersion: '2' } })
      expect(confirm().element.disabled).to.equal(true)
      expect(wrapper.find('pre').exists()).to.equal(false)
      await wrapper.setProps({ open: false })
      expect(reads[2].req.signal.aborted).to.equal(true)
      await wrapper.setProps({ open: true })
      reads[2].resolve(response)
      await flushPromises()
      expect(confirm().element.disabled).to.equal(true)
      expect(wrapper.find('pre').exists()).to.equal(false)
      await wrapper.setProps({ frozenBatch: { ...frozenBatch, deliveryId: 'other' } })
      expect(reads[3].req.signal.aborted).to.equal(true)
      expect(confirm().element.disabled).to.equal(true)
      await wrapper.setProps({ selectionMode: true, selectedKeys: ['old'], choices: [{ key: 'old' }] })
      expect(confirm().element.disabled).to.equal(true)
      expect(wrapper.find('.review-selection-preview').exists()).to.equal(false)
      expect(reads).to.have.length(4)
    } finally { wrapper.unmount(); delete agentApi.execute }
  })
  it('uses the stored filename rather than a technical output ID in the selection list', async () => {
    const wrapper = mount(Dialog, { props: { open: true, selectionMode: true, choices: [{ key: 'result-key', outputId: 'output-internal-id', filename: 'roles.txt' }], selectedKeys: [] }, attachTo: document.body })
    try {
      await flushPromises()
      expect(wrapper.get('li strong').text()).to.equal('roles.txt')
      expect(wrapper.get('.review-selection-preview').attributes('aria-label')).to.include('roles.txt')
      expect(wrapper.emitted('confirm')).to.equal(undefined)
    } finally { wrapper.unmount() }
  })
  it('shows only result rows, provides one back control and emits user intent without deciding on mount', async () => {
    const wrapper = mount(Dialog, { props: { open: true, frozenBatch: batch }, attachTo: document.body })
    try {
      await flushPromises()
      expect(wrapper.element.open).to.equal(true); expect(wrapper.findAll('li')).to.have.length(1)
      expect(wrapper.get('header').findAll('button')).to.have.length(1)
      expect(wrapper.emitted('confirm')).to.equal(undefined)
      expect(wrapper.text()).to.include('将确认整个提交批次')
      expect(wrapper.text()).not.to.include('仅验收所选')
      await wrapper.get('.review-preview').trigger('click'); expect(wrapper.emitted('preview')[0][0]).to.deep.equal(batch.items[0])
      await wrapper.get('.review-confirm').trigger('click'); expect(wrapper.emitted('confirm')).to.have.length(1)
      await wrapper.setProps({ pending: true })
      expect(wrapper.findAll('button').every(button => button.element.disabled)).to.equal(true)
      await wrapper.get('dialog').trigger('cancel'); expect(wrapper.emitted('back')).to.equal(undefined)
      await wrapper.setProps({ pending: false }); await wrapper.get('dialog').trigger('cancel')
      expect(wrapper.emitted('back')).to.have.length(1)
    } finally { wrapper.unmount() }
  })
  it('selection mode lists historical versions, starts unselected and emits no writes before confirmation', async () => {
    const choices = [{ key: 'old', title: '第1稿' }, { key: 'new', title: '第2稿' }]
    const wrapper = mount(Dialog, { props: { open: true, selectionMode: true, choices, selectedKeys: [] }, attachTo: document.body })
    try {
      await flushPromises(); expect(wrapper.findAll('input')).to.have.length(2)
      expect(wrapper.get('.review-confirm').element.disabled).to.equal(true)
      await wrapper.findAll('input')[0].setValue(true); expect(wrapper.emitted('toggle')[0]).to.deep.equal(['old'])
      expect(wrapper.emitted('confirm')).to.equal(undefined)
      await wrapper.setProps({ selectedKeys: ['old'] }); expect(wrapper.get('.review-confirm').element.disabled).to.equal(false)
      expect(wrapper.get('.review-selection-summary p').text()).to.equal('成果 1 · 第1稿')
      expect(wrapper.text()).to.include('事项随即完成，不再继续办理')
      expect(wrapper.text()).to.include('也可以选择历史版本')
      expect(wrapper.text()).not.to.include('将确认整个提交批次')
      await wrapper.get('.review-confirm').trigger('click'); expect(wrapper.emitted('confirm')).to.have.length(1)
      await wrapper.setProps({ selectionLocked: true }); expect(wrapper.findAll('input').every(input => input.element.disabled)).to.equal(true)
      expect(wrapper.text()).not.to.include('下载')
    } finally { wrapper.unmount() }
  })
  it('reads back only checked candidates, distinguishing identical filenames by their original row', async () => {
    const filename = 'same-name-'.repeat(20) + '.svg'
    const choices = ['old', 'new'].map(key => ({ key, filename }))
    const wrapper = mount(Dialog, { props: { open: true, selectionMode: true, choices } })
    try {
      const summary = () => wrapper.get('.review-selection-summary')
      const names = () => summary().findAll('p').map(p => p.text())
      expect(summary().text()).to.equal('尚未选择成果')
      await wrapper.setProps({ selectedKeys: ['new'] })
      await wrapper.findAll('.review-selection-preview')[0].trigger('click')
      expect(names()).to.deep.equal([`成果 2 · ${filename}`])
      expect(wrapper.emitted('confirm')).to.equal(undefined)
      expect(wrapper.emitted('toggle')).to.equal(undefined)
      await wrapper.setProps({ selectedKeys: ['new', 'old'] })
      expect(names()).to.deep.equal([`成果 1 · ${filename}`, `成果 2 · ${filename}`])
      await wrapper.setProps({ selectedKeys: [] })
      expect(names()).to.deep.equal([])
      expect(wrapper.get('.review-confirm').element.disabled).to.equal(true)
      await wrapper.setProps({ selectedKeys: ['new'], selectionLocked: true })
      expect(wrapper.find('.review-selection-summary').exists()).to.equal(false)
      expect(wrapper.text()).to.include('本次提交的成果已固定')
    } finally { wrapper.unmount() }
  })
  it('anchors one preview under its exact row, marks the active button and never toggles selection', async () => {
    const choices = [{ key: 'request-1:old', title: 'output_1' }, { key: 'request-2:new', title: 'output_1' }]
    const wrapper = mount(Dialog, { props: { open: true, selectionMode: true, choices, selectedKeys: ['request-1:old'] },
      slots: { 'selection-preview': ({ item }) => Vue.h('p', { class: 'preview-content' }, item.key) }, attachTo: document.body })
    try {
      await flushPromises()
      const rows = wrapper.findAll('li'); const buttons = wrapper.findAll('.review-selection-preview')
      expect(wrapper.find('.review-inline-preview').exists()).to.equal(false)
      await buttons[0].trigger('click')
      expect(rows[0].get('.preview-content').text()).to.equal(choices[0].key)
      expect(rows[0].get('h3').text()).to.include('成果 1 · output_1')
      expect(buttons[0].attributes('aria-expanded')).to.equal('true')
      expect(buttons[0].attributes('aria-controls')).to.equal(rows[0].get('.review-inline-preview').attributes('id'))
      expect(buttons[0].text()).to.equal('收起预览')
      await buttons[1].trigger('click')
      expect(rows[0].find('.review-inline-preview').exists()).to.equal(false)
      expect(rows[1].get('.preview-content').text()).to.equal(choices[1].key)
      expect(rows[1].get('h3').text()).to.include('成果 2')
      expect(wrapper.findAll('.review-inline-preview')).to.have.length(1)
      expect(wrapper.emitted('toggle')).to.equal(undefined)
      expect(wrapper.emitted('confirm')).to.equal(undefined)
      expect(wrapper.findAll('input').map(input => input.element.checked)).to.deep.equal([true, false])
      await buttons[1].trigger('click')
      expect(wrapper.find('.review-inline-preview').exists()).to.equal(false)
      expect(wrapper.emitted('preview-selection').at(-1)).to.deep.equal([null])
    } finally { wrapper.unmount() }
  })
  for (const change of ['closed', 'context', 'removed', 'mode']) it(`clears active preview when ${change}`, async () => {
    const wrapper = mount(Dialog, { props: { open: true, selectionMode: true, choices: [{ key: 'a', title: '旧稿' }] }, attachTo: document.body })
    try {
      await flushPromises(); await wrapper.get('.review-selection-preview').trigger('click')
      if (change === 'closed') await wrapper.setProps({ open: false })
      if (change === 'context') await wrapper.setProps({ context: { taskId: 'new-task' } })
      if (change === 'removed') await wrapper.setProps({ choices: [] })
      if (change === 'mode') await wrapper.setProps({ selectionMode: false })
      await flushPromises()
      expect(wrapper.find('.review-inline-preview').exists()).to.equal(false)
      expect(wrapper.emitted('preview-selection').at(-1)).to.deep.equal([null])
      if (change === 'closed') { await wrapper.setProps({ open: true }); await flushPromises(); expect(wrapper.find('.review-inline-preview').exists()).to.equal(false) }
    } finally { wrapper.unmount() }
  })
  it('traps forward and reverse Tab and restores the opening control when closed', async () => {
    const trigger = document.createElement('button'); document.body.append(trigger); trigger.focus()
    const wrapper = mount(Dialog, { props: { open: true, frozenBatch: batch }, attachTo: document.body })
    try {
      await flushPromises()
      const controls = wrapper.findAll('button')
      for (const control of controls) control.element.getClientRects = () => [{}]
      const first = controls[0]; const last = controls.at(-1)
      expect(document.activeElement).to.equal(first.element)
      await first.trigger('keydown', { key: 'Tab', shiftKey: true }); expect(document.activeElement).to.equal(last.element)
      await last.trigger('keydown', { key: 'Tab' }); expect(document.activeElement).to.equal(first.element)
      await wrapper.setProps({ open: false }); await flushPromises()
      expect(wrapper.element.open).to.equal(false); expect(document.activeElement).to.equal(trigger)
    } finally { wrapper.unmount(); trigger.remove() }
  })
})
