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
  const optionalScope = () => {
    const view = initial()
    Object.assign(view.scopeOptions[0].fields, {
      'deliverables.copies': { type: 'INTEGER', unit: 'unit/copies', required: false, min: '1', max: '3' },
      'parameters.note': { type: 'TEXT', unit: 'unit/text', required: false, maxLength: 100 },
      'parameters.flag': { type: 'BOOLEAN', unit: 'unit/boolean', required: false }
    })
    return view
  }
  it('folds untouched optional fields without changing the confirmed payload or consent', async () => {
    const view = optionalScope(), before = draft()
    let model = fresh(before)
    wrapper = mount(ScopeFields, { props: { modelValue: model, options: view.scopeOptions,
      'onUpdate:modelValue': value => { model = value; wrapper.setProps({ modelValue: value }) } } })
    const more = wrapper.get('.scope-more')
    expect(more.attributes('aria-expanded')).to.equal('false')
    expect(wrapper.findAll('fieldset label')).to.have.length(1)
    expect(wrapper.get('fieldset label').text()).to.include('words')
    await more.trigger('click')
    expect(more.attributes('aria-expanded')).to.equal('true')
    expect(wrapper.findAll('fieldset label')).to.have.length(4)
    expect(wrapper.findAll('fieldset label')[0].text()).to.include('words')
    await more.trigger('click')
    expect(wrapper.emitted('update:modelValue')).to.equal(undefined)
    expect(model).to.deep.equal(before)
    expect(scopeHelpers.buildScopeConfirmation(model, view.scopeOptions, view.attachments)).to.deep.equal(payload())
  })
  it('keeps edited optional values visible on collapse, including false and explicit empty text', async () => {
    const view = optionalScope()
    let model = draft()
    Object.assign(model.items[0].values, { 'parameters.note': '', 'parameters.flag': 'false' })
    wrapper = mount(ScopeFields, { props: { modelValue: model, options: view.scopeOptions,
      'onUpdate:modelValue': value => { model = value; wrapper.setProps({ modelValue: value }) } } })
    expect(wrapper.get('fieldset textarea').element.value).to.equal('')
    expect(wrapper.get('fieldset select').element.value).to.equal('false')
    await wrapper.get('.scope-more').trigger('click')
    await wrapper.get('fieldset textarea').setValue('保留标题')
    expect(model.confirmed).to.equal(false)
    await wrapper.get('.scope-more').trigger('click')
    expect(wrapper.get('fieldset textarea').element.value).to.equal('保留标题')
    expect(wrapper.text()).not.to.include('copies')
    await wrapper.get('.requirement-scope > .scope-check input').setValue(true)
    const item = scopeHelpers.buildScopeConfirmation(model, view.scopeOptions, view.attachments).workItems[0]
    expect(item.parameters.note.value).to.equal('保留标题'); expect(item.parameters.flag.value).to.equal('false')
    expect(item.deliverables).not.to.have.property('copies')
  })
  it('isolates optional controls by work item and resets them on a change of capability', async () => {
    const view = optionalScope()
    let model = draft()
    model.items.push({ ...fresh(model.items[0]), itemId: 'second' })
    wrapper = mount(ScopeFields, { props: { modelValue: model, options: view.scopeOptions,
      'onUpdate:modelValue': value => { model = value; wrapper.setProps({ modelValue: value }) } } })
    const [first, second] = wrapper.findAll('fieldset')
    await first.get('.scope-more').trigger('click')
    expect(first.text()).to.include('copies'); expect(second.text()).not.to.include('copies')
    await first.get('.scope-only button').trigger('click'); await first.get('.scope-only button').trigger('click')
    expect(first.get('.scope-more').attributes('aria-expanded')).to.equal('false')
    await wrapper.setProps({ issue: { itemId: 'second', path: 'deliverables.copies', message: '请核对份数' } })
    expect(second.get('[role=alert]').text()).to.equal('请核对份数')
    expect(first.text()).not.to.include('copies')
  })
  it('focuses a folded optional value that needs correction before saving the original edit', async () => {
    const writes = [], view = optionalScope()
    const api = { get: async () => view, put: async (_, body) => {
      writes.push(fresh(body)); return { ...wire.save.response.data, confirmedScope: fresh(body.scopeConfirmation) }
    } }
    const Editor = compile('HallRequirementEditor', { ...scopeHelpers, agentApi: api, useHallRequirementEdit, requirementPickerMaterials,
      HallMaterialPicker: { render: () => null }, HallRequirementScopeFields: ScopeFields })
    wrapper = mount(Editor, { props: { task: { id: '1' }, enabled: true }, attachTo: document.body })
    await wrapper.vm.open('scope'); await flushPromises()
    const root = document.querySelector('dialog')
    const click = async selector => { root.querySelector(selector).click(); await Vue.nextTick() }
    const fill = async (input, value) => { input.value = value; input.dispatchEvent(new window.Event('input')); await Vue.nextTick() }
    await click('.scope-only button'); await click('.scope-more')
    const [words, copies] = root.querySelectorAll('fieldset input[inputmode=numeric]')
    await fill(words, '800'); await fill(copies, '4'); await click('.scope-more')
    expect(root.querySelector('fieldset textarea')).to.equal(null)
    const consent = '.requirement-scope > .scope-check input'
    await click(consent); await click('.requirement-edit-save'); await flushPromises()
    expect(writes).to.be.empty; expect(document.activeElement).to.equal(copies)
    expect(copies.getAttribute('aria-invalid')).to.equal('true')
    await fill(copies, '2'); expect(root.querySelector(consent).checked).to.equal(false)
    await click(consent); await click('.requirement-edit-save'); await flushPromises()
    expect(writes).to.have.length(1)
    const [item] = writes[0].scopeConfirmation.workItems
    expect(item.parameters).to.deep.equal({}); expect(item.deliverables.copies.value).to.equal('2')
    expect(item.deliverables.words.value).to.equal('800')
    expect(wrapper.emitted('saved')).to.have.length(1)
  })
  it('renders declaration-driven controls, requires explicit consent, and saves through the original editor', async () => {
    const calls = [], reads = []
    const api = { get: async (_url, params) => { reads.push(params); return initial() }, put: async (url, body, options) => {
      calls.push({ url, body: fresh(body), options }); return { ...wire.save.response.data, confirmedScope: fresh(body.scopeConfirmation) }
    } }
    const Editor = compile('HallRequirementEditor', { ...scopeHelpers, agentApi: api, useHallRequirementEdit, requirementPickerMaterials,
      HallMaterialPicker: { render: () => null }, HallRequirementScopeFields: ScopeFields })
    wrapper = mount(Editor, { props: { task: { id: '1' }, enabled: true, resourceNames: [
      { fileId: 'file', version: '1', displayName: '通知初稿' }, { fileId: 'file', version: '2', displayName: '另一版本' },
      { fileId: 'other', version: '1', displayName: '未选资料' }
    ] }, attachTo: document.body })
    await wrapper.vm.open('scope'); await flushPromises()
    expect(reads).to.deep.equal([{ includeScopeOptions: true }]); expect(calls).to.have.length(0)
    const root = document.querySelector('dialog')
    const button = text => [...root.querySelectorAll('button')].find(b => b.textContent === text)
    expect(root.getAttribute('aria-label')).to.equal('确认交付范围')
    expect(document.activeElement).to.equal(root.querySelector('.scope-only button'))
    expect(root.querySelector('textarea, input')).to.equal(null)
    expect(button('确认并保存').disabled).to.equal(true)
    const choice = root.querySelector('.scope-only button')
    expect(choice.textContent).to.equal('text.summary · 版本 1')
    choice.click(); await Vue.nextTick()
    expect(root.textContent).to.include('通知初稿').and.not.include('另一版本').and.not.include('未选资料')
    expect(root.querySelector('fieldset input[type=checkbox]').checked).to.equal(false)
    expect(root.querySelector('fieldset input:not([type=checkbox])').value).to.equal('')
    const quantity = root.querySelector('fieldset input:not([type=checkbox])'); quantity.value = '800'; quantity.dispatchEvent(new window.Event('input')); await Vue.nextTick()
    const file = root.querySelector('fieldset input[type=checkbox]'); file.checked = true; file.dispatchEvent(new window.Event('change')); await Vue.nextTick()
    const acceptance = root.querySelector('.requirement-scope > label textarea'); acceptance.value = payload().acceptanceText; acceptance.dispatchEvent(new window.Event('input')); await Vue.nextTick()
    const consent = root.querySelector('.requirement-scope > .scope-check input'); expect(consent.checked).to.equal(false)
    consent.checked = true; consent.dispatchEvent(new window.Event('change')); await Vue.nextTick()
    button('确认并保存').click(); await flushPromises()
    expect(calls).to.have.length(1); expect(calls[0].url).to.equal('/tasks/1/requirements/edit')
    const expected = fresh(wire.save.body.data); expected.scopeConfirmation.workItems[0].itemId = calls[0].body.scopeConfirmation.workItems[0].itemId
    expect(calls[0].body).to.deep.equal(expected)
    expect(wrapper.emitted('saved')).to.have.length(1); expect(document.querySelector('dialog')).to.equal(null)
  })
  it('uses the saved sentence only as an editable draft and sends no guessed scope or inputs', async () => {
    const text = '核对通知：读书会由周五改到周六'
    const view = { ...initial(), description: text, attachments: [], scopeOptions: [{ ...initial().scopeOptions[0], fields: {} }] }
    const writes = []
    const api = { get: async () => fresh(view), put: async (_, body) => {
      writes.push(fresh(body))
      return { ...view, taskVersion: '1', requirementRevision: '2', confirmedScope: fresh(body.scopeConfirmation) }
    } }
    const Editor = compile('HallRequirementEditor', { ...scopeHelpers, agentApi: api, useHallRequirementEdit, requirementPickerMaterials,
      HallMaterialPicker: { render: () => null }, HallRequirementScopeFields: ScopeFields })
    wrapper = mount(Editor, { props: { task: { id: '1', description: 'stale' }, enabled: true }, attachTo: document.body })
    await wrapper.vm.open('scope'); await flushPromises()
    const root = document.querySelector('dialog'), choice = root.querySelector('.scope-only button')
    expect(choice.getAttribute('aria-pressed')).to.equal('false')
    expect(root.querySelector('textarea')).to.equal(null)
    choice.click(); await Vue.nextTick()
    const acceptance = root.querySelector('textarea'), consent = root.querySelector('.scope-check input')
    expect(acceptance.value).to.equal(text)
    expect(consent.checked).to.equal(false)
    expect(root.querySelector('.requirement-edit-save').disabled).to.equal(true)
    expect(writes).to.be.empty
    consent.click(); await Vue.nextTick(); root.querySelector('.requirement-edit-save').click(); await flushPromises()
    expect(writes).to.have.length(1)
    expect(writes[0].scopeConfirmation.acceptanceText).to.equal(text)
    expect(writes[0].scopeConfirmation.workItems[0]).to.deep.include({ parameters: {}, deliverables: {}, inputRefs: [], dependsOn: [] })
    expect(wrapper.emitted('saved')).to.have.length(1)
  })
  it('keeps out-of-range input in focus without saving and requires consent after correction', async () => {
    const writes = []
    const Editor = compile('HallRequirementEditor', { ...scopeHelpers, agentApi: { get: async () => initial(), put: async (...args) => writes.push(args) },
      useHallRequirementEdit, requirementPickerMaterials, HallMaterialPicker: { render: () => null }, HallRequirementScopeFields: ScopeFields })
    wrapper = mount(Editor, { props: { task: { id: '1' }, enabled: true }, attachTo: document.body })
    await wrapper.vm.open('scope'); await flushPromises()
    const root = document.querySelector('dialog')
    root.querySelector('.scope-only button').click(); await Vue.nextTick()
    const quantity = root.querySelector('fieldset input:not([type=checkbox])')
    const consent = root.querySelector('.requirement-scope > .scope-check input')
    const save = root.querySelector('.requirement-edit-save')
    for (const value of ['0', '10001', '10000']) {
      quantity.value = value; quantity.dispatchEvent(new window.Event('input')); await Vue.nextTick()
      expect(consent.checked).to.equal(false)
      expect(save.disabled).to.equal(true)
      expect(root.querySelector('[role=alert]')).to.equal(null)
      expect(quantity.nextElementSibling.textContent).to.equal('允许范围：1 — 10000')
      if (value === '10000') break
      consent.click(); await Vue.nextTick(); save.click(); await flushPromises()
      expect(document.activeElement).to.equal(quantity)
      expect(quantity.getAttribute('aria-invalid')).to.equal('true')
      expect(quantity.value).to.equal(value)
      expect(quantity.nextElementSibling.textContent).to.equal('请填写 1 至 10000 之间的数值。')
      expect(quantity.parentElement.querySelector('small')).to.equal(null)
      expect(root.querySelector('textarea').value).to.equal(initial().description)
    }
    expect(writes).to.deep.equal([])
  })
  it('respects prior criteria, does not copy titles, truncate text or seed ordinary description edits', async () => {
    let view
    const Editor = compile('HallRequirementEditor', { ...scopeHelpers, agentApi: { get: async () => view }, useHallRequirementEdit, requirementPickerMaterials,
      HallMaterialPicker: { render: () => null }, HallRequirementScopeFields: ScopeFields })
    wrapper = mount(Editor, { props: { task: { id: '1' }, enabled: true }, attachTo: document.body })
    for (const [field, description, prior, expected] of [
      ['scope', '另外的正文', payload(), payload().acceptanceText], ['scope', null, null, ''], ['scope', '   ', null, ''],
      ['scope', '文'.repeat(20001), null, ''], ['description', '不自动同步', null, '']
    ]) {
      view = { ...initial(), description, confirmedScope: prior }
      await wrapper.vm.open(field); await flushPromises()
      const root = document.querySelector('dialog'), choice = root.querySelector('.scope-only button')
      expect(choice.getAttribute('aria-pressed')).to.equal(String(!!prior))
      if (!prior) { choice.click(); await Vue.nextTick() }
      expect(root.querySelector('.requirement-scope > label textarea').value).to.equal(expected)
      expect(root.querySelector('.requirement-scope > .scope-check input').checked).to.equal(false)
      root.querySelector('.requirement-edit-close').click(); await Vue.nextTick()
    }
  })
  it('focuses the incomplete field, clears its hint on edit, and requires fresh consent', async () => {
    const writes = []
    const Editor = compile('HallRequirementEditor', { ...scopeHelpers, agentApi: { get: async () => initial(), put: async (...args) => writes.push(args) },
      useHallRequirementEdit, requirementPickerMaterials, HallMaterialPicker: { render: () => null }, HallRequirementScopeFields: ScopeFields })
    wrapper = mount(Editor, { props: { task: { id: '1' }, enabled: true }, attachTo: document.body })
    await wrapper.vm.open('scope'); await flushPromises()
    const root = document.querySelector('dialog'), choice = root.querySelector('.scope-only button')
    choice.click(); await Vue.nextTick()
    const consent = root.querySelector('.requirement-scope > .scope-check input')
    const submit = root.querySelector('.requirement-edit-save')
    const criteria = root.querySelector('.requirement-scope > label textarea')
    expect(criteria.value).to.equal(initial().description)
    criteria.value = ''; criteria.dispatchEvent(new window.Event('input')); await Vue.nextTick()
    for (const [control, value, message] of [
      [root.querySelector('fieldset input:not([type=checkbox])'), '800', '请填写此项。'],
      [root.querySelector('.requirement-scope > label textarea'), '列出三条结论', '请填写验收要求。']
    ]) {
      consent.click(); await Vue.nextTick(); submit.click(); await flushPromises()
      expect(document.activeElement).to.equal(control)
      expect(control.getAttribute('aria-invalid')).to.equal('true')
      expect(control.nextElementSibling.textContent).to.equal(message)
      control.value = value; control.dispatchEvent(new window.Event('input')); await Vue.nextTick()
      expect(root.querySelector('[role=alert]')).to.equal(null)
      expect(consent.checked).to.equal(false)
      expect(submit.disabled).to.equal(true)
    }
    expect(writes).to.deep.equal([])
  })
  for (const options of [null, []]) it(`keeps plain editing available without a scope form (${options ? 'empty' : 'unavailable'})`, async () => {
    const writes = []
    const api = { get: async () => ({ ...initial(), scopeOptions: options }), put: async (_, body) => {
      writes.push(body); return { ...initial(), ...body, taskVersion: '1', requirementRevision: '2' }
    } }
    const Editor = compile('HallRequirementEditor', { ...scopeHelpers, agentApi: api, useHallRequirementEdit, requirementPickerMaterials,
      HallMaterialPicker: { render: () => null }, HallRequirementScopeFields: ScopeFields })
    wrapper = mount(Editor, { props: { task: { id: '1' }, enabled: true }, attachTo: document.body })
    await wrapper.vm.open('scope'); await flushPromises()
    expect(document.querySelector('dialog')).to.equal(null)
    expect(wrapper.emitted('scope-notice').at(-1)).to.deep.equal([options ? '暂无可选的交付内容。' : '交付内容暂时无法读取，请重试。'])
    expect(writes).to.be.empty
    await wrapper.vm.open('description'); await flushPromises()
    expect(wrapper.emitted('scope-notice').at(-1)).to.deep.equal([''])
    expect(document.querySelector('dialog details').open).to.equal(false)
    const text = document.querySelector('dialog textarea'); text.value = '核对通知'; text.dispatchEvent(new window.Event('input'))
    document.querySelector('.requirement-edit-save').click(); await flushPromises()
    expect(writes).to.have.length(1); expect(writes[0].description).to.equal('核对通知'); expect(writes[0]).not.to.have.property('scopeConfirmation')
  })
  it('retries optional declarations after a 503 without opening an empty dialog or taking focus back from another action', async () => {
    const reads = []
    const api = { get: async (_url, params) => {
      reads.push(params)
      if (reads.length === 1) throw Object.assign(new Error('unavailable'), { status: 503 })
      return params ? initial() : { ...initial(), scopeOptions: undefined }
    } }
    const Editor = compile('HallRequirementEditor', { ...scopeHelpers, agentApi: api, useHallRequirementEdit, requirementPickerMaterials,
      HallMaterialPicker: { render: () => null }, HallRequirementScopeFields: ScopeFields })
    wrapper = mount(Editor, { props: { task: { id: '1' }, enabled: true }, attachTo: document.body })
    const other = document.body.appendChild(document.createElement('button'))
    const opening = wrapper.vm.open('scope')
    other.focus(); await opening
    expect(document.activeElement).to.equal(other)
    expect(document.querySelector('dialog')).to.equal(null)
    expect(wrapper.emitted('scope-notice').at(-1)).to.deep.equal(['交付内容暂时无法读取，请重试。'])
    await wrapper.vm.open('scope')
    expect(reads).to.deep.equal([{ includeScopeOptions: true }, undefined, { includeScopeOptions: true }])
    expect(wrapper.emitted('scope-notice').at(-1)).to.deep.equal([''])
    expect(document.activeElement).to.equal(document.querySelector('dialog .scope-only button'))
    expect(wrapper.emitted('saved')).to.equal(undefined)
  })
  it('does not invent a quantity for a declaration without fields', async () => {
    const options = initial().scopeOptions; options[0].fields = {}
    let model = scopeHelpers.scopeDraft()
    wrapper = mount(ScopeFields, { props: { modelValue: model, options,
      'onUpdate:modelValue': value => { model = value; wrapper.setProps({ modelValue: value }) } } })
    expect(model.items).to.have.length(0)
    expect(wrapper.find('select').exists()).to.equal(false)
    await wrapper.get('.scope-only button').trigger('click')
    expect(model.items[0].optionKey).to.equal(scopeHelpers.scopeOptionKey(options[0]))
    expect(wrapper.find('fieldset input').exists()).to.equal(false)
    expect(wrapper.find('textarea').exists()).to.equal(true)
    expect(model.items[0].values).to.deep.equal({}); expect(model.confirmed).to.equal(false)
  })
  it('deselecting the only option clears consent without rewriting the acceptance draft', async () => {
    let model = draft()
    wrapper = mount(ScopeFields, { props: { modelValue: model, options: initial().scopeOptions,
      'onUpdate:modelValue': value => { model = value; wrapper.setProps({ modelValue: value }) } } })
    const choice = wrapper.get('.scope-only button')
    expect(choice.attributes('aria-pressed')).to.equal('true')
    await choice.trigger('click')
    expect(choice.attributes('aria-pressed')).to.equal('false')
    expect(model.confirmed).to.equal(false)
    expect(wrapper.find('textarea').exists()).to.equal(false)
    expect(scopeHelpers.buildScopeConfirmation(model, initial().scopeOptions, initial().attachments)).to.equal(undefined)
    await choice.trigger('click')
    expect(wrapper.get('textarea').element.value).to.equal(payload().acceptanceText)
    expect(wrapper.get('.scope-check input').element.checked).to.equal(false)
  })
  it('keeps the selector for several options or a withdrawn version and never substitutes its successor', async () => {
    const [original] = initial().scopeOptions, next = { ...original, capabilityVersion: '2' }
    let model = draft()
    wrapper = mount(ScopeFields, { props: { modelValue: model, options: [original, next],
      'onUpdate:modelValue': value => { model = value; wrapper.setProps({ modelValue: value }) } } })
    expect(wrapper.get('select').element.value).to.equal(scopeHelpers.scopeOptionKey(original))
    await wrapper.setProps({ options: [next] })
    expect(wrapper.find('.scope-only').exists()).to.equal(false)
    expect(wrapper.get('select').element.selectedOptions[0].textContent).to.include('原内容已不可用')
    expect(model.items[0].optionKey).to.equal(scopeHelpers.scopeOptionKey(original))
    await wrapper.get('select').setValue(scopeHelpers.scopeOptionKey(next))
    expect(wrapper.get('.scope-only button').text()).to.equal('text.summary · 版本 2')
    expect(model.items[0].values).to.deep.equal({})
    expect(model.confirmed).to.equal(false)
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
    expect(wrapper.get('[role=status]').text()).to.include('暂无可选的交付内容')
    expect(wrapper.find('select, button, input, textarea').exists()).to.equal(false)
    expect(scopeHelpers.buildScopeConfirmation(scopeHelpers.scopeDraft(), [], [])).to.equal(undefined)
    expect(() => scopeHelpers.buildScopeConfirmation(draft(), [], [])).to.throw('不可用')
  })
  it('rejects changed fixed materials, absent acceptance, missing required quantity and invalid dependency before sending', () => {
    expect(() => scopeHelpers.buildScopeConfirmation(draft(), initial().scopeOptions, [])).to.throw('资料已变化')
    const absent = draft(); absent.acceptanceText = ''
    expect(() => scopeHelpers.buildScopeConfirmation(absent, initial().scopeOptions, initial().attachments)).to.throw('请填写验收要求')
    const missing = draft(); missing.items[0].values = {}
    expect(() => scopeHelpers.buildScopeConfirmation(missing, initial().scopeOptions, initial().attachments)).to.throw('请填写')
    const forward = draft(); forward.items[0].dependsOn = ['unknown']
    expect(() => scopeHelpers.buildScopeConfirmation(forward, initial().scopeOptions, initial().attachments)).to.throw('先前')
  })
  it('checks inclusive published bounds without rounding integers or signed decimals', () => {
    const { scopeOptions, attachments } = initial()
    const model = draft(), path = 'parameters.quantity'
    const build = value => {
      model.items[0].values[path] = value
      return scopeHelpers.buildScopeConfirmation(model, scopeOptions, attachments)
    }
    for (const [type, min, max, below, above] of [
      ['INTEGER', '9007199254740993', '9007199254740996', '9007199254740992', '9007199254740997'],
      ['DECIMAL', '-0.12', '2.3', '-0.120000000000000001', '2.300000000000000001']
    ]) {
      scopeOptions[0].fields[path] = { type, unit: 'unit/items', required: false, min, max }
      for (const value of [below, above]) {
        expect(() => build(value)).to.throw(`请填写 ${min} 至 ${max} 之间的数值。`).that.includes({ itemId: model.items[0].itemId, path })
      }
      for (const value of [min, max]) expect(build(value).workItems[0].parameters.quantity.value).to.equal(value)
      expect(build('').workItems[0].parameters).not.to.have.property('quantity')
    }
    expect(build('-0.0100').workItems[0].parameters.quantity.value).to.equal('-0.01')
    model.confirmed = false
    expect(build('100')).to.equal(undefined)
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
    expect(() => scopeHelpers.buildScopeConfirmation(model, options, initial().attachments))
      .to.throw('请填写此项。').that.includes({ itemId: model.items[0].itemId, path: 'parameters.note' })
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
