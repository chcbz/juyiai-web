import { expect } from 'chai'
import { mount, flushPromises } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'

import { taskTemplates, templateRows, readForm, draftRows } from '../src/components/tools/draftFields.js'
import * as params from '../src/components/tools/resultParameters.js'
import * as rules from '../src/components/tools/scheduleRule.js'
const config=compile('src/components/tools/ScheduleConfig.vue','config',{'./scheduleRule.js':rules})
const resultFields=compile('src/components/tools/ToolResultFields.vue','resultFields',{})
const frame={name:'CodeToolFrame',props:['files','schedule','state'],render:()=>null}
function host(agentApi){return compile('src/components/tools/ScheduleTool.vue','host',{'./ScheduleConfig.vue':config,'./scheduleRule.js':rules,'./ToolResultFields.vue':resultFields,'./resultParameters.js':params,'./CodeToolFrame.vue':frame,'../../composables/useHttp.js':{agentApi:{post:(path,...args)=>path==='/my-schedules/preview'?Promise.resolve({times:['2099-01-01T09:00+08:00']}):agentApi.post(path,...args)}}})}
const global = { stubs: { 'var-icon': true } }
const tool = { code: 't_' + 'x'.repeat(22), title: '国际消息订阅', inputLabel: '人物或事件', publicationSha: 'a'.repeat(64) }
const fields = { input: '气候大会', period: 'DAILY', endDate: '2099-12-31', parameters: { channel: 'WECHAT', account: 'news_friend' } }
function fixture (agentId, agentApi) {
  const component = compile('src/components/juyiting/HallSchedules.vue', 'schedules', { '../tools/scheduleRule.js':rules,'../tools/ScheduleTool.vue':host(agentApi), '../../composables/useHttp.js': { agentApi } })
  const wrapper = mount(component, { props: { agentId }, global })
  const dialog = wrapper.get('dialog').element
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new window.Event('close')) }
  return wrapper
}

describe('个人定时任务', () => {
  it('previews the host rule, ignores iframe timing injection and saves the same rule',async()=>{
    const calls=[]
    const api={post:async(path,body)=>{calls.push({path,body});return path.endsWith('/preview') ? {times:['2099-01-01T09:00+08:00']} : {id:body.id}}}
    const component=compile('src/components/tools/ScheduleTool.vue','newSchedule',{'./ScheduleConfig.vue':config,'./scheduleRule.js':rules,'./ToolResultFields.vue':resultFields,'./resultParameters.js':params,'./CodeToolFrame.vue':frame,'../../composables/useHttp.js':{agentApi:api}})
    const w=mount(component,{props:{page:{...tool,files:{}},agentId:'a',code:tool.code}})
    const dialog=w.get('dialog');dialog.element.showModal=()=>{};dialog.element.close=()=>{}
    const result=w.getComponent(frame).props('schedule')({input:'普通任务',rule:{mode:'CRON'}})
    await flushPromises();await w.get('fieldset select').setValue('INTERVAL')
    expect(w.findAll('button')[1].element.disabled).to.equal(true)
    await new Promise(resolve=>setTimeout(resolve,350))
    const preview=calls.at(-1)
    expect(preview.path).to.equal('/my-schedules/preview')
    expect(Object.keys(preview.body)).to.deep.equal(['rule'])
    expect(preview.body.rule).to.include({mode:'INTERVAL',unit:'MINUTES',every:90})
    await w.findAll('button')[1].trigger('click');await result
    expect(calls.at(-1).body.fields).to.deep.equal({input:'普通任务',rule:preview.body.rule})
    w.unmount()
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
    const wrapper = fixture('', { get: async () => ({ items: [...items], reminders }) })
    await flushPromises()
    expect(wrapper.findAll('article')).to.have.length(1)
    expect(wrapper.text()).to.include(fields.input)
    expect(wrapper.text()).not.to.match(/生日提醒|取消提醒/)
    items.pop()
    await wrapper.get('header button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('article')).to.be.empty
    expect(wrapper.text()).to.include('还没有定时任务')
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
  it('uses the Armory document and SDK for the entire subscription form', async () => {
    const tpl=taskTemplates.find(t=>t.title===tool.title)
    const doc=readForm(templateRows(tpl,draftRows({agentId:'executor',skillKey:'search',priceWen:5})))
    expect(doc).to.include({agentId:'executor',skillKey:'search',priceWen:0,acceptanceMode:'auto',schedulePersona:'linchong'})
    const d=document.implementation.createHTMLDocument('tool')
    d.body.innerHTML=doc.files['index.html']
    const sent=[]
    new Function('document','juyi',doc.files['main.js'])(d,{schedules:{create:async data=>sent.push(data)}})
    const field=id=>d.getElementById(id)
    expect(Array.from(field('channel').options, o=>o.value)).to.deep.equal(['EMAIL','WECHAT'])
    expect(()=>params.resultParameters('message-send',{channel:'SMS',account:'13800000000'})).to.throw()
    field('topic').value=fields.input;expect(field('end')).to.equal(null)
    field('account').value='someone@example.org';field('channel').value='WECHAT';field('channel').onchange()
    expect(field('account').value).to.equal('');expect(field('wechat').hidden).to.equal(false)
    expect(field('wechat').textContent).to.include('zi_xxx_yue')
    field('account').value=fields.parameters.account
    await d.querySelector('button').onclick()
    expect(sent).to.deep.equal([{input:fields.input,parameters:fields.parameters}])
    new Function('document','juyi',doc.files['main.js'])(d,{schedules:{watch:cb=>cb({...fields,input:'新主题',period:'WEEKLY'})}})
    expect(field('topic').value).to.equal('新主题');expect(field('period')).to.equal(null)
    expect(field('account').value).to.equal(fields.parameters.account);expect(d.querySelector('button').textContent).to.equal('保存修改')
  })
  it('launches published files, requires host consent, ignores spoofed fields and keeps retry identity',async()=>{
    const writes=[]
    const doc={...taskTemplates[0],publicationSha:tool.publicationSha}
    const w=fixture('a',{get:async path=>path==='/my-schedules/tools'?{items:[tool]}:path===`/public-tools/${tool.code}`?doc:null,
      post:async(path,body,opts)=>{writes.push({path,body,auth:opts.needAuth});if(writes.length===1)throw Error('network');return {id:body.id}}})
    await flushPromises();await w.get('.schedule-tools button').trigger('click');await flushPromises()
    const f=w.getComponent(frame);expect(f.props('files')).to.deep.equal(doc.files)
    const dialog=w.findAll('dialog')[1];dialog.element.close=()=>{};dialog.element.showModal=()=>{}
    expect(()=>f.props('schedule')({...fields,parameters:undefined})).to.throw('接收信息')
    const result=f.props('schedule')({...fields,owner:'x',autoConsent:true,code:'x'})
    await flushPromises();expect(writes).to.be.empty;expect(dialog.text()).to.include(fields.parameters.account)
    await dialog.findAll('button')[1].trigger('click');await flushPromises()
    expect(dialog.text()).to.include('未确认')
    await dialog.findAll('button')[1].trigger('click');await flushPromises()
    expect(await result).to.deep.equal({created:true});expect(writes).to.have.length(2);expect(writes[0]).to.deep.equal(writes[1])
    expect(writes[0]).to.deep.equal({path:'/my-schedules/subscriptions',auth:true,body:{id:writes[0].body.id,agentId:'a',code:tool.code,publicationSha:tool.publicationSha,fields,autoConsent:true}})
    w.unmount()
  })
  it('does not launch replaced publications or create subscriptions from drafts',async()=>{
    const w=fixture('a',{get:async path=>path==='/my-schedules/tools'?{items:[tool]}:{...taskTemplates[0],publicationSha:'changed'}})
    await flushPromises();await w.get('button').trigger('click');await flushPromises()
    expect(w.findComponent(frame).exists()).to.equal(false);expect(w.text()).to.include('改版');w.unmount()
    const preview=mount(host({}),{props:{page:taskTemplates[0],draft:true,code:tool.code}})
    expect(()=>preview.getComponent(frame).props('schedule')(fields)).to.throw('预览');preview.unmount()
  })

  it('never hands parameters to a different publication or falls back to creating',async()=>{
    for(const publicationSha of [undefined,'b'.repeat(64)]) {
      const item={...tool,...fields,id:'a',state:'ACTIVE',revision:1,publicationSha,resultSkill:'message-send',parametersJson:JSON.stringify(fields.parameters)}
      const w=fixture('',{get:async path=>path==='/my-schedules'?{items:[item]}:{...taskTemplates[0],...tool}})
      await flushPromises();await w.findAll('footer button')[0].trigger('click');await flushPromises()
      expect(w.findComponent(frame).exists()).to.equal(false)
      expect(w.text()).to.include('改版').and.not.include(fields.parameters.account);w.unmount()
    }
  })

  it('creates and edits a plain task without a result skill or recipient',async()=>{
    const plain={input:'论语',period:'WEEKLY',endDate:fields.endDate}
    const writes=[]
    const doc={...tool,operation:'task',title:'读书计划',files:{},schedulePersona:'wuyong',delivery:'内部交付指令'}
    const api={post:async(path,body)=>{writes.push(body);return {id:body.id||'a'}},get:async path=>path==='/my-schedules'?{items:[{...tool,...plain,id:'a',state:'ACTIVE',revision:1,title:doc.title}]}:doc}
    const w=mount(host(api),{props:{page:{title:'读书计划',files:{},schedulePersona:'wuyong'},code:tool.code}})
    const dialog=w.get('dialog');dialog.element.close=()=>{};dialog.element.showModal=()=>{}
    const schedule=w.getComponent(frame).props('schedule')
    expect(()=>schedule(fields)).to.throw('未声明')
    const result=schedule(plain);await flushPromises()
    expect(dialog.text()).not.to.match(/接收|发送|投递/)
    await dialog.findAll('button')[1].trigger('click');await result
    expect(writes[0].fields).to.deep.equal(plain);w.unmount()
    const editor=fixture('',api);await flushPromises();await editor.findAll('footer button')[0].trigger('click');await flushPromises()
    expect(editor.text()).not.to.match(/接收|发送|投递/)
    const f=editor.getComponent(frame)
    expect(f.props('state')).to.deep.equal({schedule:plain})
    const confirm=editor.findAll('dialog')[1];confirm.element.showModal=()=>{};confirm.element.close=()=>{}
    const edit=f.props('schedule')(plain);await flushPromises()
    expect(editor.text()).not.to.match(/内部交付指令|接收|发送|投递/)
    await confirm.findAll('button')[1].trigger('click');await edit;await flushPromises()
    expect(writes[1].fields).to.deep.equal(plain);editor.unmount()
  })

  it('hides private parameters, reports task acceptance and uses current revisions for maintenance', async () => {
    const item = { ...tool, ...fields, id: 'a', taskId: 'task1', lastAt: '2026-12-12T01:00:00Z', resultSkill:'message-send',parametersJson:JSON.stringify(fields.parameters),outcome:'ACCEPTED', state: 'ACTIVE', revision: 1 }
    const writes = []
    const wrapper = fixture('', {
      get: async path => path==='/my-schedules' ? { items: [{ ...item }], reminders: [] } : {...taskTemplates[0],publicationSha:tool.publicationSha},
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
    const f=wrapper.getComponent(frame)
    expect(f.props('state')).to.deep.equal({schedule:fields})
    const confirm=wrapper.findAll('dialog')[1];confirm.element.showModal=()=>{};confirm.element.close=()=>{}
    const edit=f.props('schedule')({...fields,input:'联合国',revision:100,id:'other',autoConsent:true});await flushPromises()
    expect(writes).to.have.length(1)
    expect(confirm.text()).to.include('保存后仍为暂停状态').and.not.include('联网检索')
    await confirm.findAll('button')[1].trigger('click');await edit;await flushPromises()
    expect(await edit).to.deep.equal({updated:true})
    expect(writes).to.deep.equal([['/my-schedules/subscriptions/a/pause', { revision: 1 }],
      ['/my-schedules/subscriptions/a/edit', { revision: 2, autoConsent: true, fields: { ...fields, input: '联合国' } }]])
    wrapper.unmount()
  })
})
