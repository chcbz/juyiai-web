import { expect } from 'chai'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import * as Vue from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import * as scopeHelpers from '../src/composables/juyiting/requirementScope.js'
import { useHallRequirementEdit, requirementPickerMaterials } from '../src/composables/juyiting/useHallRequirementEdit.js'

const wire = JSON.parse(readFileSync(new URL('./fixtures/matter-requirement-scope-v1.json', import.meta.url)))
const fresh = value => JSON.parse(JSON.stringify(value))
function compile (name, dependencies) {
  const { descriptor } = parse(readFileSync(new URL(`../src/components/juyiting/${name}.vue`, import.meta.url), 'utf8'))
  const code = compileScript(descriptor, { id: name, inlineTemplate: true }).content
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"]vue['"];?\s*$/gm, (_line, names) => `var { ${names.replace(/\s+as\s+/g, ': ')} } = Vue`)
    .replace(/^import .*$/gm, '').replace('export default', 'return')
  return new Function('Vue', ...Object.keys(dependencies), code)(Vue, ...Object.values(dependencies))
}
const ScopeFields = compile('HallRequirementScopeFields', scopeHelpers)
const initial = () => fresh(wire.read.response.data)
const payload = () => fresh(wire.save.body.data.scopeConfirmation)
const draft = () => ({ ...scopeHelpers.scopeDraft(payload()), confirmed: true })

describe('published delivery scope form and actual edit consumer', () => {
  let wrapper
  before(() => {
    window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
    window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  })
  afterEach(() => { wrapper?.unmount(); wrapper = null; document.body.innerHTML = '' })
  it('renders declaration-driven controls, requires explicit consent, and saves through the original editor', async () => {
    const calls = [], reads = []
    const api = { get: async (_url, params) => { reads.push(params); return initial() }, put: async (url, body, options) => {
      calls.push({ url, body: fresh(body), options }); return { ...wire.save.response.data, confirmedScope: fresh(body.scopeConfirmation) }
    } }
    const Editor = compile('HallRequirementEditor', { ...scopeHelpers, agentApi: api, useHallRequirementEdit, requirementPickerMaterials,
      HallMaterialPicker: { render: () => null }, HallRequirementScopeFields: ScopeFields })
    wrapper = mount(Editor, { props: { task: { id: '1' }, enabled: true }, attachTo: document.body })
    await wrapper.vm.open('scope'); await flushPromises()
    expect(reads).to.deep.equal([{ includeScopeOptions: true }]); expect(calls).to.have.length(0)
    const root = document.querySelector('dialog')
    const button = text => [...root.querySelectorAll('button')].find(b => b.textContent === text)
    button('添加交付项').click(); await Vue.nextTick()
    const select = root.querySelector('fieldset select'); select.value = scopeHelpers.scopeOptionKey(initial().scopeOptions[0]); select.dispatchEvent(new window.Event('change')); await Vue.nextTick()
    const quantity = root.querySelector('fieldset input:not([type=checkbox])'); quantity.value = '800'; quantity.dispatchEvent(new window.Event('input')); await Vue.nextTick()
    const file = root.querySelector('fieldset input[type=checkbox]'); file.checked = true; file.dispatchEvent(new window.Event('change')); await Vue.nextTick()
    const acceptance = root.querySelector('.requirement-scope > label textarea'); acceptance.value = payload().acceptanceText; acceptance.dispatchEvent(new window.Event('input')); await Vue.nextTick()
    const consent = root.querySelector('.requirement-scope > .scope-check input'); expect(consent.checked).to.equal(false)
    consent.checked = true; consent.dispatchEvent(new window.Event('change')); await Vue.nextTick()
    button('保存').click(); await flushPromises()
    expect(calls).to.have.length(1); expect(calls[0].url).to.equal('/tasks/1/requirements/edit')
    const expected = fresh(wire.save.body.data); expected.scopeConfirmation.workItems[0].itemId = calls[0].body.scopeConfirmation.workItems[0].itemId
    expect(calls[0].body).to.deep.equal(expected)
    expect(wrapper.emitted('saved')).to.have.length(1); expect(document.querySelector('dialog')).to.equal(null)
  })
  it('retains declarations and clears consent on edits/removal, never inserts quantities or dependencies', async () => {
    let model = draft()
    wrapper = mount(ScopeFields, { props: { modelValue: model, options: initial().scopeOptions, attachments: initial().attachments,
      'onUpdate:modelValue': value => { model = value; wrapper.setProps({ modelValue: value }) } } })
    await wrapper.get('fieldset input:not([type=checkbox])').setValue('900')
    expect(model.confirmed).to.equal(false)
    await wrapper.findAll('button').find(b => b.text() === '添加交付项').trigger('click')
    expect(model.items[1].values).to.deep.equal({}); expect(model.items[1].dependsOn).to.deep.equal([])
    expect(model.items[1].inputRefs).to.deep.equal([])
  })
  it('removes dependencies when their earlier item is removed and clears explicit consent', async () => {
    let model = draft()
    model.items.push({ ...fresh(model.items[0]), itemId: 'second', dependsOn: [model.items[0].itemId] })
    wrapper = mount(ScopeFields, { props: { modelValue: model, options: initial().scopeOptions, attachments: initial().attachments,
      'onUpdate:modelValue': value => { model = value; wrapper.setProps({ modelValue: value }) } } })
    await wrapper.findAll('button').find(b => b.text() === '移除此项').trigger('click')
    expect(model.items).to.have.length(1)
    expect(model.items[0].itemId).to.equal('second')
    expect(model.items[0].dependsOn).to.deep.equal([])
    expect(model.confirmed).to.equal(false)
  })
  it('does not mistake a different confirmed scope for recovery of the pending save', async () => {
    const saved = [], life = Vue.effectScope()
    let read = initial()
    const api = { get: async () => fresh(read), put: async () => { throw new Error('response lost') } }
    const editor = life.run(() => useHallRequirementEdit({ agentApi: api, task: () => ({ id: '1' }), identity: () => 'owner', enabled: () => true, onSaved: v => saved.push(v) }))
    try {
      await editor.load(true)
      expect(await editor.save({ ...initial(), scopeConfirmation: payload() })).to.equal(false)
      const original = fresh(editor.pending.value)
      read = fresh(wire.save.response.data)
      read.confirmedScope.workItems[0].deliverables.words.value = '900'
      expect(await editor.check()).to.equal(false)
      expect(editor.pending.value).to.deep.equal(original)
      expect(saved).to.have.length(0)
      read = fresh(wire.save.response.data)
      expect(await editor.check()).to.equal(true)
      expect(editor.pending.value).to.equal(null)
      expect(saved).to.have.length(1)
    } finally { life.stop() }
  })
  it('uses no declared capability fallback when discovery is empty, and can still edit ordinary text', () => {
    wrapper = mount(ScopeFields, { props: { modelValue: scopeHelpers.scopeDraft(), options: [] } })
    expect(wrapper.text()).to.include('暂未提供可确认的交付能力')
    expect(wrapper.get('button').attributes('disabled')).not.to.equal(undefined)
    expect(scopeHelpers.buildScopeConfirmation(scopeHelpers.scopeDraft(), [], [])).to.equal(undefined)
    expect(() => scopeHelpers.buildScopeConfirmation(draft(), [], [])).to.throw('不可用')
  })
  it('rejects changed fixed materials, absent acceptance, missing required quantity and invalid dependency before sending', () => {
    expect(() => scopeHelpers.buildScopeConfirmation(draft(), initial().scopeOptions, [])).to.throw('资料已变化')
    const absent = draft(); absent.acceptanceText = ''
    expect(() => scopeHelpers.buildScopeConfirmation(absent, initial().scopeOptions, initial().attachments)).to.throw('不完整')
    const missing = draft(); missing.items[0].values = {}
    expect(() => scopeHelpers.buildScopeConfirmation(missing, initial().scopeOptions, initial().attachments)).to.throw('请填写')
    const forward = draft(); forward.items[0].dependsOn = ['unknown']
    expect(() => scopeHelpers.buildScopeConfirmation(forward, initial().scopeOptions, initial().attachments)).to.throw('先前')
  })
  it('preserves all declared scalar kinds and distinguishes empty text from an absent required field', () => {
    const options = initial().scopeOptions
    Object.assign(options[0].fields, {
      'parameters.note': { type: 'TEXT', unit: 'unit/text', required: true, maxLength: 10 },
      'parameters.ratio': { type: 'DECIMAL', unit: 'unit/ratio', required: true, min: '0', max: '2' },
      'parameters.flag': { type: 'BOOLEAN', unit: 'unit/boolean', required: true },
      'parameters.mode': { type: 'ENUM', unit: 'unit/mode', required: true, values: ['review'] }
    })
    const model = draft()
    Object.assign(model.items[0].values, { 'parameters.ratio': '1.200', 'parameters.flag': 'false', 'parameters.mode': 'review' })
    expect(() => scopeHelpers.buildScopeConfirmation(model, options, initial().attachments)).to.throw('请填写note')
    model.items[0].values['parameters.note'] = ''
    const parameters = scopeHelpers.buildScopeConfirmation(model, options, initial().attachments).workItems[0].parameters
    expect(parameters.note).to.deep.equal({ type: 'TEXT', unit: 'unit/text', value: '' })
    expect(parameters.ratio.value).to.equal('1.2')
    expect(parameters.flag.value).to.equal('false')
    expect(parameters.mode.value).to.equal('review')
    model.items[0].values['parameters.mode'] = 'undeclared'
    expect(() => scopeHelpers.buildScopeConfirmation(model, options, initial().attachments)).to.throw('有效取值')
  })
  it('canonicalizes declared scalars without floating-point rounding and replays scope only after matching result', async () => {
    expect(scopeHelpers.scopeScalar('DECIMAL', 'unit/m', '12345678901234567890.1200').value).to.equal('12345678901234567890.12')
    expect(scopeHelpers.scopeScalar('INTEGER', 'unit/items', '9007199254740993').value).to.equal('9007199254740993')
    expect(() => scopeHelpers.scopeScalar('INTEGER', 'unit/items', 800)).to.throw()
    let first = true; const calls = [], saved = [], life = Vue.effectScope()
    const api = { get: async () => initial(), put: async (_url, body, options) => {
      calls.push({ body: fresh(body), key: options.headers['Idempotency-Key'] })
      if (first) { first = false; return { ...wire.save.response.data, confirmedScope: null } }
      return fresh(wire.save.response.data)
    } }
    const editor = life.run(() => useHallRequirementEdit({ agentApi: api, task: () => ({ id: '1' }), identity: () => 'owner', enabled: () => true, onSaved: v => saved.push(v) }))
    try {
      await editor.load(true)
      expect(await editor.save({ ...initial(), scopeConfirmation: payload() })).to.equal(false)
      expect(saved).to.have.length(0); expect(editor.pending.value).not.to.equal(null)
      expect(await editor.save({ ...initial(), title: '不能改变原请求', scopeConfirmation: null })).to.equal(true)
      expect(calls[1]).to.deep.equal(calls[0]); expect(saved).to.have.length(1)
    } finally { life.stop() }
  })
})
