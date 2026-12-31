import * as recommendationHelpers from '../src/composables/juyiting/hallAssigneeRecommendation.js'
import * as assigneeCandidates from '../src/composables/juyiting/hallAssigneeCandidates.js'
import * as taskPresentation from '../src/composables/juyiting/hallTaskPresentation.js'
import { expect } from 'chai'
import { readFileSync } from 'node:fs'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { mount } from '@vue/test-utils'
import * as Vue from 'vue'
import * as silver from '../src/utils/wenAmount.js'
import * as cancellation from '../src/composables/juyiting/useHallOrdinaryCancellation.js'
import { taskStatusText, taskStateClass } from '../src/constants/juyiting.js'

const read = name => readFileSync(new URL(`../src/components/${name}.vue`, import.meta.url), 'utf8')
const hall = read('world/JuyiHall')
const Empty = Vue.defineComponent({ render: () => Vue.h('span') })
const compile = (name, overrides = {}) => {
  const { descriptor } = parse(read(name))
  const imports = new Proxy({ vue: Vue, '@/utils/wenAmount': silver,
    './HallRequirementEditor.vue': Vue.defineComponent({ name: 'HallRequirementEditor', render: () => Vue.h('span') }),
    './HallTaskResources.vue': Vue.defineComponent({ name: 'HallTaskResources', props: ['resultCount'], render: () => Vue.h('section') }),
    '../../composables/juyiting/hallAssigneeRecommendation.js': recommendationHelpers, '@/composables/juyiting/hallAssigneeCandidates.js': assigneeCandidates, '../../composables/juyiting/hallTaskPresentation.js': taskPresentation, '../../composables/juyiting/useHallOrdinaryCancellation.js': cancellation, ...overrides }, { get: (target, key) => target[key] || Empty })
  const code = compileScript(descriptor, { id: 'flow-ui-test', inlineTemplate: true }).content
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?\s*$/gm, (_, names, path) => `const { ${names.replace(/\s+as\s+/g, ': ')} } = imports[${JSON.stringify(path)}]`)
    .replace(/^import\s+(\w+)\s+from\s+['"]([^'"]+)['"];?\s*$/gm, (_, name, path) => `const ${name} = imports[${JSON.stringify(path)}]`)
    .replace('export default', 'return')
  return new Function('imports', code)(imports)
}
const Dialog = Vue.defineComponent({ props: ['show', 'message'], emits: ['update:show', 'confirm', 'cancel', 'close'], render: () => null })
const compilePanel = overrides => ({ ...compile('juyiting/BountyPanel', overrides), components: { VarDialog: Dialog } })
const Panel = compilePanel()
const Catalog = compile('juyiting/PersonaCatalogPanel')
const baseProps = { embeddedHall: true, detailAllowed: true, identityScope: 'owner-a',
  abilityText: () => '', canAssign: () => true, formatTime: () => '', portraitName: () => '', portraitStyle: () => ({}),
  taskAgentMatchScore: () => 0, taskStateClass, taskStatusCount: () => '0', taskStatusText,
  operableAgents: [{ agentId: 'old-agent', name: '林冲', canOperate: true, status: 'online' }] }

describe('flow gap actual UI consumers', () => {
  it('requires explicit initial delivery, retries identical PUT and reads current binding after a replay', async () => {
    const stamp='a'.repeat(64),props={taskId:'task/1',taskVersion:'2',agentId:'agent/one'}
    const header={taskVersion:'2',agentId:props.agentId,selectionVersion:stamp};let current=null,reads=0;const writes=[]
    const api={get:async path=>{expect(path).to.equal('/tasks/task%2F1/initial-actions/agent%2Fone');reads++;return {...header,choice:current}},
      put:async(path,body,cfg)=>{writes.push([path,body,cfg.headers]);if(writes.length===1)throw new Error('lost response');return {...header,choice:body.choice}}}
    const panel=mount(compile('juyiting/HallInitialAction',{'../../composables/useHttp.js':{agentApi:api},'../../composables/useRequestRum.js':{resolveRequestId:()=> 'original-key'}}),{props})
    try {
      expect(reads).to.equal(0);await panel.get('button').trigger('click');await Vue.nextTick();expect(panel.text()).to.include('未选择');expect(writes).to.be.empty
      await panel.findAll('button')[1].trigger('click');await Vue.nextTick();expect(panel.text()).to.include('重试原选择');current='OTHER_FIXED'
      await panel.get('button').trigger('click');await Vue.nextTick();await Vue.nextTick();expect(writes).to.have.length(2);expect(writes[1]).to.deep.equal(writes[0]);
      expect(writes[0]).to.deep.equal(['/tasks/task%2F1/initial-actions/agent%2Fone',{selectionVersion:stamp,choice:'LOCAL_TEXT_FILE'},{'Idempotency-Key':'original-key'}]);
      expect(reads).to.equal(2);expect(panel.text()).to.include('其他已固定方式');expect(panel.find('button').exists()).to.equal(false)
    } finally {panel.unmount()}
  })

  it('does not pick a skill or infer an image request; explicitly pins the selected option and output', async () => {
    const props={taskId:'task',taskVersion:'2',agentId:'agent'}, ref='b'.repeat(64), stamp='a'.repeat(64), writes=[]
    const header={taskVersion:'2',agentId:'agent',selectionVersion:stamp};let current=null
    const api={get:async path=>path.endsWith('/skill-options')?[{ref,title:'绘图'}]:{...header,choice:current},
      put:async(path,body)=>{writes.push(body);current=body.choice;return {...header,choice:current}}}
    const panel=mount(compile('juyiting/HallInitialAction',{'../../composables/useHttp.js':{agentApi:api},'../../composables/useRequestRum.js':{resolveRequestId:()=> 'key'}}),{props})
    try {
      await panel.get('button').trigger('click');await Vue.nextTick()
      await panel.findAll('button').find(b=>b.text()==='查看可选技能').trigger('click');await Vue.nextTick()
      const submit=panel.findAll('button').find(b=>b.text()==='固定技能及交付格式');expect(submit.element.disabled).to.equal(true)
      await panel.get('select').setValue(ref);expect(submit.element.disabled).to.equal(true);expect(writes).to.be.empty
      await panel.get('input').setValue('image/png');await submit.trigger('click');await Vue.nextTick();await Vue.nextTick()
      expect(writes).to.deep.equal([{selectionVersion:stamp,choice:'INSTALLED_SKILL',optionRef:ref,mimeType:'image/png'}]);expect(panel.text()).to.include('已固定')
    } finally {panel.unmount()}
  })

  it('shows scope feedback next to its trigger only for the current task version and identity', async () => {
    const Editor = Vue.defineComponent({ emits: ['scope-notice'], setup (_props, { expose, emit }) {
      expose({ open: field => { expect(field).to.equal('scope'); emit('scope-notice', '暂无可选的交付内容。') } })
      return () => null
    } })
    const Component = compilePanel({ './HallRequirementEditor.vue': Editor })
    const task = { id: 'scope-task', title: '核对通知', description: '需求', status: 'open', taskVersion: '1', assignedAgentIds: [] }
    const wrapper = mount(Component, { props: { ...baseProps, tasks: [task], selectedTask: task } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      const updated = { ...task, taskVersion: '2' }
      for (const change of [{ tasks: [updated], selectedTask: updated }, { identityScope: 'next' }]) {
        await wrapper.get('.matter-scope-trigger').trigger('click')
        expect(wrapper.get('.matter-scope-trigger + [role=status]').text()).to.equal('暂无可选的交付内容。')
        await wrapper.setProps(change)
        expect(wrapper.find('.matter-scope-notice').exists()).to.equal(false)
      }
      expect(wrapper.emitted('requirement-saved')).to.equal(undefined)
    } finally { wrapper.unmount() }
  })
  it('resolves the material action from its current ref after a task version remount', async () => {
    let resolver
    const Resources = Vue.defineComponent({ name: 'HallTaskResources', setup (_props, { slots }) { return () => Vue.h('section', slots.actions?.()) } })
    const Editor = Vue.defineComponent({ setup (_props, { expose }) { expose({ open: (field, resolveFocus) => { expect(field).to.equal('files'); resolver = resolveFocus } }); return () => null } })
    const Component = compilePanel({ './HallTaskResources.vue': Resources, './HallRequirementEditor.vue': Editor })
    const task = { id: 'focus-task', title: '待承办', description: '需求', status: 'open', taskVersion: '1', assignedAgentIds: [] }
    const wrapper = mount(Component, { props: { ...baseProps, tasks: [task], selectedTask: task } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      const before = wrapper.get('button[aria-label="选择资料"]').element
      await wrapper.get('button[aria-label="选择资料"]').trigger('click')
      expect(resolver).to.be.a('function')
      expect(resolver()).to.equal(before)
      const updated = { ...task, taskVersion: '2' }
      await wrapper.setProps({ tasks: [updated], selectedTask: updated }); await Vue.nextTick()
      const after = wrapper.get('button[aria-label="选择资料"]').element
      expect(after).not.to.equal(before)
      expect(resolver()).to.equal(after)
    } finally { wrapper.unmount() }
  })
  it('pending acceptance has exactly one review CTA and a readonly resource card on the shared PC/mobile detail', async () => {
    const task = { id: 'a', title: '待验收', status: 'reviewing', taskVersion: '3', assignedAgentIds: ['old-agent'], assignedTarget: { agentId: 'old-agent', displayName: '林冲', providerDisplayName: null, isMine: true, availability: 'online' } }
    const wrapper = mount(Panel, { props: { ...baseProps, tasks: [task], selectedTask: task } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      const buttons = wrapper.findAll('button').filter(b => /成果.*验收/.test(b.text()))
      expect(buttons).to.have.length(1)
      expect(buttons[0].text()).to.equal('查看成果并验收')
      expect(wrapper.find('.matter-results-action').exists()).to.equal(false)
      await buttons[0].trigger('click')
      expect(wrapper.emitted('review-delivery')[0][0].id).to.equal('a')
      expect(wrapper.emitted('open-formal-results')).to.equal(undefined)
      const context = { taskId: 'a', taskVersion: '3', taskState: 'REVIEWING', currentDelivery: { items: [{ displayRole: 'RESULT' }, { displayRole: 'MANIFEST' }] } }
      await wrapper.setProps({ resourceReviewContext: context })
      expect(wrapper.findComponent({ name: 'HallTaskResources' }).props('resultCount')).to.equal(1)
      await wrapper.setProps({ resourceReviewContext: { ...context, taskVersion: '2' } })
      expect(wrapper.findComponent({ name: 'HallTaskResources' }).props('resultCount')).to.equal(null)
      await wrapper.setProps({ resourcesActive: false })
      expect(wrapper.findAll('button').some(b => b.text() === '继续议事')).to.equal(true)
    } finally { wrapper.unmount() }
  })
  for (const assignedAgentIds of [[], ['old-agent']]) it(`renders cancelled with ${assignedAgentIds.length} historical assignee(s) without executable CTA; retains history entry`, async () => {
    const task = { id: 'a', title: '普通事项', status: 'cancelled', taskVersion: '3', assignedAgentIds }
    const wrapper = mount(Panel, { props: { ...baseProps, tasks: [task], selectedTask: task } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      expect(wrapper.get('.matter-advice-heading').text()).to.include('已取消')
      expect(wrapper.find('.ordinary-cancellation').exists()).to.equal(false)
      expect(wrapper.find('.matter-primary-action').exists()).to.equal(false)
      expect(wrapper.find('.task-operation-grid').exists()).to.equal(false)
      expect(wrapper.find('.deliberation-execution-route').exists()).to.equal(false)
      await wrapper.get('.matter-results-action').trigger('click')
      expect(wrapper.emitted('open-formal-results').at(-1)[0].id).to.equal('a')
      expect(wrapper.emitted('discuss-task')).to.equal(undefined)
      const refreshed = { ...task }; await wrapper.setProps({ selectedTask: refreshed }); await Vue.nextTick()
      expect(wrapper.get('.matter-advice-heading').text()).to.include('已取消')
      expect(task.assignedAgentIds).to.deep.equal(assignedAgentIds)
    } finally { wrapper.unmount() }
  })
  for (const embeddedHall of [true, false]) for (const status of ['open', 'assigned', 'reviewing', 'completed']) {
    it(`keeps authoritative UNKNOWN read-only for ${status} (embedded=${embeddedHall})`, async () => {
      const task = { id: 'unknown', title: '待核对事项', status, phase: 'UNKNOWN', taskVersion: '3', assignedAgentIds: ['old-agent'] }
      const wrapper = mount(Panel, { props: { ...baseProps, embeddedHall, tasks: [task], selectedTask: task,
        recommendedAgents: baseProps.operableAgents } })
      try {
        wrapper.vm.openTask(task); await Vue.nextTick()
        for (const selector of ['.matter-agent-actions', '.matter-primary-action', '.matter-archive-action', '.ordinary-cancellation', '.task-operation-grid', '.modal-agent-scroll', '.deliberation-execution-route']) expect(wrapper.find(selector).exists(), selector).to.equal(false)
        const results = wrapper.find('.matter-results-action')
        if (results.exists()) {
          await results.trigger('click')
          expect(wrapper.emitted('open-formal-results')[0][0].id).to.equal('unknown')
        }
        for (const event of ['assign-task', 'discuss-task', 'review-delivery', 'archive-task', 'cancel-task']) expect(wrapper.emitted(event), event).to.equal(undefined)
      } finally { wrapper.unmount() }
    })
  }
  it('confirms assigned pre-start cancellation with the original version; busy prevents another click', async () => {
    const task = { id: 'a', title: '普通事项', status: 'assigned', taskVersion: '2', funding: null, assignedAgentIds: ['old-agent'] }
    const wrapper = mount(Panel, { props: { ...baseProps, tasks: [task], selectedTask: task } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      const button = wrapper.get('.ordinary-cancellation button')
      await button.trigger('click'); expect(wrapper.emitted('cancel-task')).to.equal(undefined)
      const dialog = wrapper.getComponent(Dialog)
      expect(dialog.props('show')).to.equal(true)
      expect(dialog.props('message')).to.include(task.title)
      dialog.vm.$emit('cancel'); await Vue.nextTick()
      expect(dialog.props('show')).to.equal(false)
      expect(wrapper.emitted('cancel-task')).to.equal(undefined)
      await button.trigger('click')
      expect(dialog.props('show')).to.equal(true)
      dialog.vm.$emit('update:show', false)
      dialog.vm.$emit('confirm'); await Vue.nextTick()
      expect(dialog.props('show')).to.equal(false)
      expect(wrapper.emitted('cancel-task')).to.have.length(1)
      expect(wrapper.emitted('cancel-task')[0][0]).to.include({ id: 'a', taskVersion: '2' })
      await wrapper.setProps({ cancellationBusy: true }); await button.trigger('click')
      expect(button.attributes('disabled')).to.equal(''); expect(wrapper.emitted('cancel-task')).to.have.length(1)
      await wrapper.setProps({ cancellationBusy: false, cancellationState: { taskId: 'a', status: 'unresolved' } })
      expect(button.text()).to.equal('核对原取消结果')
    } finally { wrapper.unmount() }
  })
  it('historical funded tasks expose read-only settlement without refund or assignment', async () => {
    const task = { id: 'a', status: 'open', version: '2', funding: { mode: 'FUNDED_SINGLE_AGENT', fundingStatus: 'FUNDS_HELD', remainingWen: '100' } }
    const wrapper = mount(Panel, { props: { ...baseProps, tasks: [task], selectedTask: task } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      expect(wrapper.find('.ordinary-cancellation').exists()).to.equal(false)
      expect(wrapper.findAll('.funding-summary').every(row => row.text().includes(silver.formatWen('100')))).to.equal(true)
      expect(wrapper.get('.funded-preview-details').text()).to.include('旧资金榜仅供查阅')
      await wrapper.get('.funded-preview-details .funded-detail-button').trigger('click')
      expect(wrapper.emitted('load-settlement')[0]).to.deep.equal([task])
      expect(wrapper.emitted('cancel-funding')).to.equal(undefined)
      expect(wrapper.findAll('button').some(button => button.text().includes('退款'))).to.equal(false)
    }
    finally { wrapper.unmount() }
  })
  it('catalog requests parent confirmation, never emits an immediate unbind, and respects busy', async () => {
    const persona = { personaCode: 'gss', agentId: 'old-agent', boundToMe: true, name: '公孙胜' }
    const wrapper = mount(Catalog, { props: { personas: [persona], portraitName: () => '', portraitStyle: () => ({}) }, global: { stubs: { 'var-icon': true } } })
    try {
      const button = wrapper.findAll('button').find(item => item.text() === '移除好汉')
      await button.trigger('click'); expect(wrapper.emitted('request-unbind-persona')).to.have.length(1)
      expect(wrapper.emitted('unbind-persona')).to.equal(undefined)
      await wrapper.setProps({ unbindBusy: true }); await button.trigger('click')
      expect(wrapper.emitted('request-unbind-persona')).to.have.length(1)
    } finally { wrapper.unmount() }
  })
  it('all touched SFCs compile without a production build', () => {
    for (const name of ['juyiting/BountyPanel', 'juyiting/PersonaCatalogPanel', 'world/JuyiHall']) {
      const { descriptor, errors } = parse(read(name)); expect(errors).to.deep.equal([])
      compileScript(descriptor, { id: name })
      expect(compileTemplate({ source: descriptor.template.content, filename: `${name}.vue`, id: name }).errors).to.deep.equal([])
    }
  })
  it('completed and accepted still route to the existing acceptance receipt panel, not the new cancellation history', () => {
    const template = parse(hall).descriptor.template.content
    const history = template.match(/<section\s+v-if="([^"]+)"\s+(?:ref="[^"]+"\s+)?class="terminal-task-history"/)[1]
    const acceptance = template.match(/<BountyAcceptancePanel\s+v-else-if="([^"]+)"/)[1]
    const evaluate = (condition, status) => new Function('renderedPanel', 'formalTaskRef', 'hallIdentityScope',
      'multimediaDeliberationUiEnabled', 'taskReviewRef', `return Boolean(${condition})`)('tasks', { id: 'a', status }, 'owner', true, null)
    for (const status of ['completed', 'accepted']) {
      expect(evaluate(history, status)).to.equal(false)
      expect(evaluate(acceptance, status)).to.equal(true)
    }
    expect(template).to.include(":task-completed=\"formalTaskRef.status === 'completed'\"")
  })
  it('groups history reload controls with responsive styling and preserves both read handlers', async () => {
    const template = hall.match(/<div class="terminal-history-actions"[\s\S]*?<\/div>/)[0]
    const compiled = compileTemplate({ source: template, filename: 'history-actions.vue', id: 'history-actions',
      compilerOptions: { mode: 'function' } })
    expect(compiled.errors).to.deep.equal([])
    const calls = []
    const wrapper = mount(Vue.defineComponent({
      setup: () => ({ refreshTerminalHistory: () => calls.push('history'),
        terminalTextHistory: { refresh: () => calls.push('text') } }),
      render: new Function('Vue', compiled.code)(Vue)
    }))
    try {
      expect(wrapper.attributes('role')).to.equal('group')
      const buttons = wrapper.findAll('button')
      expect(buttons.map(button => button.text())).to.deep.equal(['重新读取历史成果', '重新读取议事文字成果'])
      for (const button of buttons) {
        expect(button.attributes('type')).to.equal('button')
        await button.trigger('click')
      }
      expect(calls).to.deep.equal(['history', 'text'])
    } finally { wrapper.unmount() }
    const css = parse(hall).descriptor.styles.map(style => style.content).join('\n')
    const actions = css.match(/\.terminal-history-actions \{([^}]+)\}/)[1]
    expect(actions).to.include('flex-wrap: wrap').and.include('gap: 12px').and.include('margin: 16px 0')
    const button = css.match(/\.terminal-history-actions button \{([^}]+)\}/)[1]
    for (const rule of ['min-height: 44px', 'font: inherit', 'white-space: normal', 'max-width: 100%', 'border: 1px solid']) {
      expect(button).to.include(rule)
    }
    expect(css).to.include('.terminal-history-actions button:focus-visible')
    expect(css).to.match(/@media \(max-width: 600px\) \{\s*\.terminal-history-actions \{ flex-direction: column; \}\s*\.terminal-history-actions button \{ width: 100%; \}/)
  })
  it('hides the workspace entry on every formal results page without removing the normal task entry', async () => {
    const template = hall.match(/<button\s+v-if="[^"]+"\s+class="panel-workspace-link"[\s\S]*?<\/button>/)[0]
    const compiled = compileTemplate({ source: template, filename: 'workspace-entry.vue', id: 'workspace-entry',
      compilerOptions: { mode: 'function' } })
    expect(compiled.errors).to.deep.equal([])
    const state = Vue.reactive({ taskWorkspaceEnabled: true, renderedPanel: 'tasks', formalTaskRef: null,
      taskWorkspaceSubject: { taskId: 'a', actorAgentId: 'agent-a' } })
    let opened = 0
    const wrapper = mount(Vue.defineComponent({
      setup: () => ({ ...Vue.toRefs(state), openTaskWorkspace: () => { opened += 1 } }),
      render: new Function('Vue', compiled.code)(Vue)
    }))
    try {
      await wrapper.get('button').trigger('click')
      expect(opened).to.equal(1)
      for (const status of ['open', 'assigned', 'running', 'completed', 'accepted', 'cancelled']) {
        state.formalTaskRef = { id: 'a', status }; await Vue.nextTick()
        expect(wrapper.find('button').exists(), status).to.equal(false)
      }
      state.formalTaskRef = null; await Vue.nextTick()
      expect(wrapper.get('button').text()).to.equal('协作工作台')
      state.taskWorkspaceSubject = null; await Vue.nextTick()
      expect(wrapper.find('button').exists()).to.equal(false)
      state.taskWorkspaceSubject = { taskId: 'a', actorAgentId: 'agent-a' }
      state.taskWorkspaceEnabled = false; await Vue.nextTick()
      expect(wrapper.find('button').exists()).to.equal(false)
      state.taskWorkspaceEnabled = true; state.renderedPanel = 'chat'; await Vue.nextTick()
      expect(wrapper.find('button').exists()).to.equal(false)
    } finally { wrapper.unmount() }
    expect(hall).to.include("if (renderedPanel.value === 'tasks' && formalTaskRef.value) { formalTaskRef.value = null; return true }")
    expect(hall).to.include('<TaskWorkspacePanel')
  })
  it('terminal history is a separate read adapter with preview/download, not acceptance or continuation', () => {
    const section = hall.match(/<section\s+v-if="renderedPanel[^>]+class="terminal-task-history"[\s\S]*?<\/section>/)?.[0]
    expect(section).to.include("formalTaskRef?.status === 'cancelled'")
    expect(section).to.include('terminalHistory.preview'); expect(section).to.include('downloadTerminalOutput(item)')
    expect(section).not.to.include('BountyAcceptancePanel'); expect(section).not.to.include('continue-modification')
    expect(hall).to.include('const terminalHistory = useOutputs(')
    expect(hall).to.include("{ type: 'task', id: formalTaskRef.value.id }")
    expect(hall.match(/const openFormalResults = task => \{[\s\S]*?\n\}/)[0]).not.to.include('isTerminalMatter')
    expect(hall).to.include("if (catalogError.value || rosterError.value || mapError.value) throw new Error('名册投影刷新待完成')")
  })
})

const handlerSource = hall.match(/const handleUnbindPersona = async \(persona\) => \{[\s\S]*?\n\}/)[0].replace('const handleUnbindPersona =', 'return')
const confirmationHarness = (action = 'confirm') => {
  const persona = { personaCode: 'gss', agentId: 'old-agent', boundToMe: true, name: '公孙胜' }
  const dialogs = []; const deleted = []; const toasts = []
  const deps = { personaUnbindBusy: Vue.ref(false), hallIdentityScope: Vue.ref('owner-a'), apiStore: { authorizationGeneration: 1 },
    panelSessionGeneration: Vue.ref(1), panelDisposed: false, renderedPanel: Vue.ref('catalog'),
    portraitShortName: item => item.name, Dialog: async options => { dialogs.push(options); return typeof action === 'function' ? action() : action },
    personaCatalog: Vue.ref([persona]), preparePersonaRemoval: async item => Object.freeze({ agentId: item.agentId, personaCode: item.personaCode, leaseId: 'confirmed-lease' }),
    unbindPersona: async (item, removal) => { deleted.push({ item, removal }); return true },
    selectedAgent: Vue.ref(null), personaSetupResult: Vue.ref(null), syncAfterPersonaChanged() {}, playSuccess() {}, playError() {},
    showToast: message => toasts.push(message), log: { warn() {} } }
  const keys = Object.keys(deps)
  return { persona, deps, dialogs, deleted, toasts, run: new Function(...keys, handlerSource)(...keys.map(key => deps[key])) }
}
describe('actual JuyiHall destructive confirmation handler', () => {
  for (const action of ['cancel', 'close']) it(`${action} cannot delete the binding`, async () => {
    const h = confirmationHarness(action); expect(await h.run(h.persona)).to.equal(false); expect(h.deleted).to.have.length(0)
    expect(h.dialogs[0].message).to.include('停止自动续费')
    expect(h.dialogs[0].message).to.include('当期不退款')
    expect(h.dialogs[0].message).to.include('已有事项仍可继续')
    expect(h.dialogs[0].message).to.include('不能重新邀请')
  })
  it('deletes once only after explicit confirmation', async () => {
    const h = confirmationHarness(); expect(await h.run(h.persona)).to.equal(true)
    expect(h.deleted).to.have.length(1); expect(h.deps.personaUnbindBusy.value).to.equal(false)
    expect(h.deleted[0].removal.leaseId).to.equal('confirmed-lease')
  })
  for (const boundary of ['identity', 'epoch', 'panel', 'binding']) it(`does not delete after ${boundary} changed during confirmation`, async () => {
    const h = confirmationHarness(() => {
      if (boundary === 'identity') h.deps.hallIdentityScope.value = 'owner-b'
      if (boundary === 'epoch') h.deps.apiStore.authorizationGeneration++
      if (boundary === 'panel') h.deps.renderedPanel.value = 'tasks'
      if (boundary === 'binding') h.deps.personaCatalog.value = [{ ...h.persona, agentId: 'new-agent' }]
      return 'confirm'
    })
    expect(await h.run(h.persona)).to.equal(false); expect(h.deleted).to.have.length(0)
  })
  it('suppresses repeated clicks while awaiting confirmation', async () => {
    let resolve; const wait = new Promise(done => { resolve = done }); const h = confirmationHarness(() => wait)
    const pending = h.run(h.persona); expect(await h.run(h.persona)).to.equal(false)
    resolve('confirm'); expect(await pending).to.equal(true); expect(h.dialogs).to.have.length(1); expect(h.deleted).to.have.length(1)
  })
})


describe('model recommendation actual matter UI', () => {
  it('nonembedded detail also exposes model failure and explicit retry', async () => {
    const task = { id: 'recommend', title: '写说明', status: 'open', taskVersion: '1' }
    const wrapper = mount(Panel, { props: { ...baseProps, embeddedHall: false, tasks: [task], selectedTask: task,
      recommendationState: { state: 'ERROR', result: null }, recommendedAgents: [] } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      expect(wrapper.get('.modal-agent-scroll .matter-recommendation').text()).to.include('暂不可用')
      await wrapper.get('.modal-agent-scroll .matter-recommendation button').trigger('click')
      expect(wrapper.emitted('refresh-recommendation')).to.have.length(1)
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
    } finally { wrapper.unmount() }
  })

  it('shows candidate reason without summary panels; only explicit confirmation dispatches', async () => {
    const task = { id: 'recommend', title: '写说明', status: 'open', taskVersion: '1' }
    const agent = { ...baseProps.operableAgents[0], taskQuote: { state: 'AVAILABLE', quoteId: 'fixture-quote', recommendationId: 'fixture-rec', amount: { amountMinor: '13', currency: 'WEN' }, unavailableReason: null }, recommendationReason: '已登记写作本领',
      recommendationEvidence: [{ id: 'ability:0', label: '写作', description: '登记声明' }], recommendationGaps: ['确认受众'] }
    const wrapper = mount(Panel, { props: { ...baseProps, tasks: [task], selectedTask: task, recommendedAgents: [agent],
      recommendationState: { state: 'READY', result: { retrievalMode: 'HYBRID' } } } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      expect(wrapper.find('.matter-recommendation').exists()).to.equal(false)
      expect(wrapper.get('.matter-candidate-card').text()).to.include('写作')
      expect(wrapper.emitted('request-budgets').at(-1)).to.deep.equal([task, [agent.agentId]])
      await wrapper.get('.matter-candidate-card').trigger('click')
      expect(wrapper.get('.matter-selected-reason').text()).to.include('已登记写作本领')
      expect(wrapper.text()).not.to.include('评分明细')
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
      expect(wrapper.emitted('refresh-recommendation')).to.equal(undefined)
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      await wrapper.setProps({ taskBudget: { taskId: task.id, taskVersion: task.taskVersion, scope: `${wrapper.props('authorizationGeneration')}\u0000${wrapper.props('identityScope')}`, idsKey: JSON.stringify([agent.agentId]), state: 'READY', quotesByAgentId: new Map([[agent.agentId, agent.taskQuote]]) } })
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
      await wrapper.get('.matter-primary-action').trigger('click')
      expect(wrapper.emitted('assign-task')).to.have.length(1)
    } finally { wrapper.unmount() }
  })
  it('model failure permits inspecting manual candidates but never confirms without a quote', async () => {
    const task = { id: 'recommend', title: '写说明', status: 'open', taskVersion: '1' }
    const wrapper = mount(Panel, { props: { ...baseProps, tasks: [task], selectedTask: task,
      assigneeCandidates: [{ agentId: 'old-agent', displayName: '林冲', isMine: true, availability: 'online', providerDisplayName: null }],
      recommendationState: { state: 'ERROR', result: null }, recommendedAgents: [] } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      expect(wrapper.get('.matter-recommendation').text()).to.include('暂不可用')
      expect(wrapper.get('.matter-primary-action').attributes('disabled')).not.to.equal(undefined)
      await wrapper.get('.matter-candidates button').trigger('click')
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
      expect(wrapper.get('.matter-primary-action').attributes('disabled')).not.to.equal(undefined)
      expect(wrapper.get('.matter-quote').text()).to.include('尚未取得报价')
      await wrapper.get('.matter-primary-action').trigger('click')
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
    } finally { wrapper.unmount() }
  })
})

describe('matters list scroll boundary', () => {
  it('loads once at the list end, pauses on error/hidden views and disconnects on unmount', async () => {
    const previous = globalThis.IntersectionObserver
    const observers = []
    globalThis.IntersectionObserver = class {
      constructor (callback) { this.callback = callback; observers.push(this) }
      observe () {}
      disconnect () { this.disconnected = true }
    }
    let wrapper
    try {
      wrapper = mount(Panel, { props: { ...baseProps, tasks: [{ id: 'one', title: '事项', status: 'open' }], hasMore: true } })
      await Vue.nextTick()
      const first = observers.at(-1)
      first.callback([{ isIntersecting: false }])
      expect(wrapper.emitted('load-more-tasks')).to.equal(undefined)
      first.callback([{ isIntersecting: true }]); first.callback([{ isIntersecting: true }])
      expect(wrapper.emitted('load-more-tasks')).to.have.length(1)
      const sentinel = wrapper.get('.task-page-sentinel')
      expect(sentinel.text()).to.equal('')
      expect(sentinel.find('.task-page-spinner').exists()).to.equal(false)
      await wrapper.setProps({ loading: true })
      expect(sentinel.find('.task-page-spinner').exists()).to.equal(true)
      expect(sentinel.text()).to.equal('')
      expect(wrapper.get('.task-panel-body').attributes('aria-busy')).to.equal('true')
      await wrapper.setProps({ loading: false, errorMessage: 'offline' })
      const count = observers.length
      expect(wrapper.find('.task-pagination-status button').text()).to.equal('重试加载')
      await wrapper.get('.task-pagination-status button').trigger('click')
      expect(wrapper.emitted('load-more-tasks')).to.have.length(2)
      expect(observers).to.have.length(count)
      await wrapper.setProps({ errorMessage: '', resourcesActive: false })
      expect(observers).to.have.length(count)
      await wrapper.setProps({ resourcesActive: true })
      expect(observers.length).to.be.greaterThan(count)
      await wrapper.setProps({ hasMore: false })
      expect(wrapper.get('.task-pagination-status').text()).to.equal('已显示全部事项')
      wrapper.unmount(); wrapper = null
      expect(observers.every(observer => observer.disconnected)).to.equal(true)
      expect(hall).to.include(':has-more="tasksHasMore"')
      expect(hall).to.include('@load-more-tasks="loadMoreTasks"')
    } finally {
      wrapper?.unmount()
      if (previous === undefined) delete globalThis.IntersectionObserver
      else globalThis.IntersectionObserver = previous
    }
  })
})
