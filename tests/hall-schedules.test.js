import { expect } from 'chai'
import { mount, flushPromises } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'


import * as params from '../src/components/tools/resultParameters.js'
import * as rules from '../src/components/tools/scheduleRule.js'
const config=compile('src/components/tools/ScheduleConfig.vue','config',{'./scheduleRule.js':rules})
const resultFields=compile('src/components/tools/ToolResultFields.vue','resultFields',{})

function host(agentApi){return compile('src/components/tools/ScheduleTool.vue','host',{'./ScheduleConfig.vue':config,'./scheduleRule.js':rules,'./ToolResultFields.vue':resultFields,'./resultParameters.js':params,'../../composables/useHttp.js':{agentApi:{post:(path,...args)=>path==='/my-schedules/preview'?Promise.resolve({times:['2099-01-01T09:00+08:00']}):agentApi.post(path,...args)}}})}
const global = { stubs: { 'var-icon': true } }
const tool = { code: 't_' + 'x'.repeat(22), title: '国际消息订阅', inputLabel: '人物或事件', publicationSha: 'a'.repeat(64) }
const fields = { input: '气候大会', period: 'DAILY', endDate: '2099-12-31', parameters: { channel: 'WECHAT', account: 'news_friend' } }
function fixture (agentApi) {
  const component = compile('src/components/juyiting/HallSchedules.vue', 'schedules', { '../tools/scheduleRule.js':rules,'../tools/ScheduleTool.vue':host(agentApi), '../../composables/useHttp.js': { agentApi } })
  const wrapper = mount(component, { global })
  const dialog = wrapper.get('dialog').element
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new window.Event('close')) }
  return wrapper
}

describe('个人定时任务', () => {
  it('loads scoped occurrences on demand, pages without duplicates and opens only linked matters', async () => {
    const pages = [], item = { ...tool, ...fields, id: 'a', state: 'PAUSED' }
    const accepted = { id: 'r1', input: '旧版要求', scheduledAt: 1787000000000, taskId: 'task-1', decision: 'CREATED', acceptanceStatus: 'ACCEPTED' }
    const w = fixture({ get: async (url, query) => {
      if (url === '/my-schedules') return { items: [item] }
      pages.push([url, query])
      return query.cursor ? { items: [accepted, { id: 'r0', input: '前期', scheduledAt: 1786000000000, decision: 'REJECTED', reason: 'UNBOUND' }], hasMore: false }
        : { items: [accepted], hasMore: true, nextCursor: 'r1' }
    } })
    try {
      await flushPromises()
      expect(pages).to.be.empty
      const d = w.get('.run-history')
      d.element.showModal = () => { d.element.open = true }
      d.element.close = () => { d.element.open = false }
      await w.get('.history-link').trigger('click'); await flushPromises()
      expect(d.text()).to.include('旧版要求').and.include('事项已验收')
      await d.get('button:last-child:not(header button):not(li button)').trigger('click'); await flushPromises()
      expect(pages).to.deep.equal([['/my-schedules/plans/t_a/runs', {}], ['/my-schedules/plans/t_a/runs', { cursor: 'r1' }]])
      expect(d.findAll('li')).to.have.length(2)
      expect(d.text()).to.include('好汉已解绑')
      expect(d.findAll('li button')).to.have.length(1)
      await d.get('li button').trigger('click')
      expect(w.emitted('open-task')).to.deep.equal([[{ id: 'task-1' }]])
    } finally { w.unmount() }
  })
  it('cancels deletion locally and only submits the selected revision on explicit delete', async () => {
    const calls = [], items = [{ ...tool, ...fields, id: 'a', revision: 7, state: 'ENDED' }]
    const w = fixture({ get: async () => ({ items }), post: async (url, body) => { calls.push([url, body]) } })
    try {
      await flushPromises()
      const d = w.get('dialog.removal'), open = () => w.get('article footer button:last-child').trigger('click')
      d.element.showModal = () => { d.element.open = true }; d.element.close = () => { d.element.open = false }
      await open(); expect(d.text()).to.include(fields.input)
      expect(d.findAll('button').map(b => b.text())).to.deep.equal(['取消', '删除'])
      await d.get('button').trigger('click'); expect(d.element.open).to.equal(false)
      await open()
      const escape = new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      let bubbled = false
      const parent = d.element.parentNode, onKey = () => { bubbled = true }
      parent.addEventListener('keydown', onKey)
      d.get('button').element.dispatchEvent(escape)
      parent.removeEventListener('keydown', onKey)
      expect(bubbled).to.equal(false); expect(escape.defaultPrevented).to.equal(false)
      await d.trigger('cancel'); d.element.close(); expect(calls).to.be.empty
      await open(); await d.get('.danger').trigger('click'); await flushPromises()
      expect(calls).to.deep.equal([['/my-schedules/subscriptions/a/delete', { revision: 7 }]])
    } finally { w.unmount() }
  })
  it('places the authenticated entry between library and reminders', async () => {
    const wrapper = mount(compile('src/components/juyiting/HallMinePage.vue', 'mine', {}), { global })
    const buttons = wrapper.findAll('button')
    const i = buttons.findIndex(button => button.text().includes('定时任务'))
    expect(buttons[i - 1].text()).to.include('典籍阁')
    expect(buttons[i + 1].text()).to.include('待办提醒')
    expect(buttons[i].get('var-icon-stub').attributes('name')).to.equal('calendar-month-outline')
    await buttons[i].trigger('click')
    expect(wrapper.emitted('open')).to.deep.equal([['schedules']])
    wrapper.unmount()
  })

  it('excludes ordinary reminders from both the tool list and its empty state', async () => {
    const reminders = [{ id: 'birthday', title: '生日提醒', status: 1, period: 1 }]
    const items = [{ ...tool, ...fields, id: 'a', state: 'ACTIVE' }]
    const wrapper = fixture({ get: async () => ({ items: [...items], reminders }) })
    await flushPromises()
    expect(wrapper.findAll('article')).to.have.length(1)
    expect(wrapper.text()).to.include(fields.input)
    expect(wrapper.text()).not.to.match(/生日提醒|取消提醒/)
    items.pop()
    await wrapper.get('header button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('article')).to.be.empty
    expect(wrapper.text()).to.include('支持定时执行的工具页面').and.not.to.include('密议')
    wrapper.unmount()
  })

  it('only dispatches schedule RPC through the current frame with a real activation',async()=>{
    const calls=[], replies=[], port={postMessage:m=>replies.push(m),close(){}}
    let ticket
    const component=compile('src/components/tools/CodeToolFrame.vue','bridge',{'./toolBundle.js':{buildToolDocument:(_,t)=>{ticket=t;return 'tool'}}})
    const w=mount(component,{attachTo:document.body,props:{files:{},schedule:async data=>{calls.push(data);return {created:true}}}})
    const activation=Object.getOwnPropertyDescriptor(navigator,'userActivation')
    try {
      const proof=crypto.randomUUID(),event=new window.Event('message')
      Object.assign(event,{source:w.get('iframe').element.contentWindow,origin:'null',data:{kind:'tool-ready',ticket,proof},ports:[port]})
      window.dispatchEvent(event)
      Object.defineProperty(navigator,'userActivation',{value:{isActive:false},configurable:true})
      const rpc=(id,method='schedules.create')=>port.onmessage({data:{proof,id,method,args:fields}})
      await rpc(1);expect(replies.at(-1).ok).to.equal(false)
      navigator.userActivation.isActive=true
      await rpc(2,'tasks.submit');expect(calls).to.be.empty
      await rpc(3);await rpc(3);expect(calls).to.deep.equal([fields]);expect(replies.at(-1).ok).to.equal(true)
    }finally{if(activation)Object.defineProperty(navigator,'userActivation',activation);else delete navigator.userActivation;w.unmount()}
  })
  const doc = {...tool,operation:'task',schedulePersona:'agent',files:{'index.html':'旧周期'},resultSkill:'message-send'}
  async function submit(w) {
    await w.get('.consent input').setValue(true)
    await w.get('form').trigger('submit');await flushPromises()
  }
  it('shows a single form on launch, clears the old account and retries the same intent',async()=>{
    const writes=[]
    const w=mount(host({
      post:async(path,body,opts)=>{writes.push({path,body,auth:opts.needAuth});if(writes.length===1)throw Error('network');return {id:body.id}}}),{props:{page:doc,code:tool.code}})
    await flushPromises()
    expect(w.find('iframe').exists()).to.equal(false);expect(w.findAll('form')).to.have.length(1)
    expect(w.get('.rule select').element.value).to.equal('CALENDAR')
    await w.get('textarea').setValue(fields.input)
    await w.get('input[type=email]').setValue('a@example.org')
    await w.get('fieldset:not(.rule):not(.schedule-body) select').setValue('WECHAT')
    const account=w.get('input[autocomplete=off]');expect(account.element.value).to.equal('');expect(w.text()).to.include('zi_xxx_yue')
    await account.setValue(fields.parameters.account);await w.get('form').trigger('submit');expect(writes).to.be.empty
    await submit(w);expect(w.text()).to.include('未确认');await submit(w)
    expect(writes).to.have.length(2);expect(writes[0]).to.deep.equal(writes[1]);expect(writes[0].auth).to.equal(true)
    expect(writes[0].body).to.deep.equal({id:writes[0].body.id,schedulePersona:doc.schedulePersona,code:tool.code,publicationSha:tool.publicationSha,fields:{input:fields.input,parameters:fields.parameters,rule:rules.initialRule({})},autoConsent:true})
    expect(()=>params.resultParameters('message-send',{channel:'SMS',account:'123'})).to.throw();w.unmount()
  })
  it('requires publication consent but never collects or forwards an account MID',async()=>{
    const writes=[]
    const page={...doc,resultSkill:'bilibili-publish'}
    const w=mount(host({post:async(path,body)=>{writes.push(body);return {id:body.id}}}),{props:{page,code:tool.code}})
    await flushPromises();await w.get('textarea').setValue('示例')
    await w.get('input[type=email]').setValue('test@example.org')
    expect(w.find('input[maxlength="19"]').exists()).to.equal(false)
    expect(w.text()).to.include('已绑定的 B 站账号')
    await submit(w);expect(writes).to.be.empty
    await w.get('.publication input').setValue(true);await submit(w)
    const expected={channel:'EMAIL',account:'test@example.org',publish:'PUBLIC'}
    expect(writes[0].fields.parameters).to.deep.equal(expected)
    expect(params.resultParameters(page.resultSkill,{...expected,mid:'345'})).to.deep.equal(expected)
    w.unmount()
  })
  it('rejects replacement publications, missing identity, malformed rules and draft submissions',async()=>{
    for(const publicationSha of [undefined,'b'.repeat(64)]) {
      const item={...tool,...fields,id:'a',state:'ACTIVE',revision:1,publicationSha,resultSkill:'message-send',parametersJson:JSON.stringify(fields.parameters)}
      const w=fixture({get:async path=>path==='/my-schedules'?{items:[item]}:doc})
      await flushPromises();await w.findAll('footer button')[0].trigger('click');await flushPromises()
      expect(w.find('form').exists()).to.equal(false);expect(w.text()).to.include('改版');w.unmount()
    }
    const writes=[];const api={post:async(...args)=>writes.push(args)}
    const preview=mount(host(api),{props:{page:doc,draft:true,code:tool.code}})
    await flushPromises();await preview.get('form').trigger('submit');expect(writes).to.be.empty;preview.unmount()
    const invalid=mount(host(api),{props:{page:{...doc,resultSkill:null},editing:{ruleJson:'{'}}})
    expect(invalid.find('form').exists()).to.equal(false);invalid.unmount()
  })
  it('uses only the previewed rule on public tools without a recipient',async()=>{
    const calls=[]
    const api={post:async(path,body)=>{calls.push({path,body});return path.endsWith('/preview') ? {times:['2099-01-01T09:00+08:00']} : {id:body.id}}}
    const component=compile('src/components/tools/ScheduleTool.vue','newSchedule',{'./ScheduleConfig.vue':config,'./scheduleRule.js':rules,'./ToolResultFields.vue':resultFields,'./resultParameters.js':params,'../../composables/useHttp.js':{agentApi:api}})
    const w=mount(component,{props:{page:{...doc,resultSkill:null,title:'读书计划',inputLabel:'书名'},code:tool.code}})
    await flushPromises();expect(w.text()).not.to.match(/接收|发送|投递/)
    await w.get('textarea').setValue('论语');await w.get('.rule select').setValue('INTERVAL')
    await submit(w);expect(calls).to.have.length(1)
    await new Promise(resolve=>setTimeout(resolve,350));const preview=calls.at(-1)
    expect(preview.body.rule).to.include({mode:'INTERVAL',unit:'MINUTES',every:90})
    await submit(w);expect(calls.at(-1).body.fields).to.deep.equal({input:'论语',rule:preview.body.rule})
    expect(calls.at(-1).body.schedulePersona).to.equal('agent');w.unmount()
  })
  it('restores rich rules, completed counts and a numeric timestamp without using a placeholder date',async()=>{
    const rule={mode:'CALENDAR',unit:'WEEKS',start:'2099-01-01T00:00',times:['09:00','18:30'],days:[1,3],count:10,misfire:'SKIP',zone:'Asia/Shanghai'}
    const item={...tool,id:'a',revision:3,nextAt:'4070908800000',period:'RULE',state:'ACTIVE',input:'阅读',ruleJson:JSON.stringify(rule),completed:'2'}
    const writes=[];const w=fixture({get:async path=>path==='/my-schedules'?{items:[item]}:{...doc,resultSkill:null},post:async(path,body)=>{writes.push(body);return {id:'a'}}})
    await flushPromises();expect(w.text()).not.to.include('Invalid Date');await w.findAll('footer button')[0].trigger('click');await flushPromises()
    expect(w.get('.rule input[type=number]').attributes('min')).to.equal('3');expect(w.text()).not.to.include('接收账号')
    await submit(w);expect(writes[0].fields.rule).to.deep.equal(rule);w.unmount()
  })
  it('hides private parameters, reports task acceptance and uses current revisions for maintenance', async () => {
    const item = { ...tool, ...fields, id: 'a', taskId: 'task1', lastAt: '2026-12-12T01:00:00Z', resultSkill:'message-send',parametersJson:JSON.stringify(fields.parameters),outcome:'ACCEPTED', state: 'ACTIVE', revision: 1 }
    const writes = []
    const wrapper = fixture({
      get: async path => path==='/my-schedules' ? { items: [{ ...item }], reminders: [] } : doc,
      post: async (path, body) => {
        writes.push([path, body]); item.revision++; item.state = 'PAUSED'; return { id: item.id }
      }
    })
    await flushPromises()
    expect(wrapper.text()).not.to.include(fields.parameters.account)
    expect(wrapper.text()).to.include('事项已验收')
    expect(wrapper.text()).not.to.include('已送达')
    await wrapper.get('article > button').trigger('click')
    expect(wrapper.emitted('open-task')).to.deep.equal([[{ id: 'task1' }]])
    await wrapper.findAll('footer button')[1].trigger('click'); await flushPromises()
    expect(wrapper.text()).to.include('已暂停')
    await wrapper.findAll('footer button')[0].trigger('click'); await flushPromises()
    expect(wrapper.get('textarea').element.value).to.equal(fields.input)
    expect(wrapper.get('input[autocomplete=off]').element.value).to.equal(fields.parameters.account)
    expect(wrapper.get('.rule input[type=date]').element.value).to.equal(fields.endDate)
    expect(wrapper.text()).to.include('保存后仍为暂停状态').and.not.include('联网检索')
    await wrapper.get('textarea').setValue('联合国');await submit(wrapper)
    expect(writes).to.deep.equal([['/my-schedules/subscriptions/a/pause',{revision:1}],
      ['/my-schedules/subscriptions/a/edit',{revision:2,autoConsent:true,fields:{input:'联合国',parameters:fields.parameters,rule:rules.initialRule(fields)}}]])
    wrapper.unmount()
  })
})
