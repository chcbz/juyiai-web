import { expect } from 'chai'
import { mount, flushPromises } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'

import { taskTemplates, templateRows, readForm, draftRows } from '../src/components/tools/draftFields.js'
const frame={name:'CodeToolFrame',props:['files','schedule'],render:()=>null}
function host(agentApi){return compile('src/components/tools/ScheduleTool.vue','host',{'./CodeToolFrame.vue':frame,'../../composables/useHttp.js':{agentApi}})}
const global = { stubs: { 'var-icon': true } }
const tool = { code: 't_' + 'x'.repeat(22), title: '国际消息订阅', inputLabel: '人物或事件', publicationSha: 'a'.repeat(64) }
const fields = { input: '气候大会', period: 'DAILY', endDate: '2099-12-31', channel: 'WECHAT', account: 'news_friend' }
function fixture (agentId, agentApi) {
  const component = compile('src/components/juyiting/HallSchedules.vue', 'schedules', { '../tools/ScheduleTool.vue':host(agentApi), '../../composables/useHttp.js': { agentApi } })
  const wrapper = mount(component, { props: { agentId }, global })
  const dialog = wrapper.get('dialog').element
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new window.Event('close')) }
  return wrapper
}

describe('个人定时任务', () => {
  it('places the authenticated entry between library and reminders', async () => {
    const wrapper = mount(compile('src/components/juyiting/HallMinePage.vue', 'mine', {}), { global })
    const buttons = wrapper.findAll('button')
    const i = buttons.findIndex(button => button.text().includes('定时任务'))
    expect(buttons[i - 1].text()).to.include('典籍阁')
    expect(buttons[i + 1].text()).to.include('待办提醒')
    await buttons[i].trigger('click')
    expect(wrapper.emitted('open')).to.deep.equal([['schedules']])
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
    field('topic').value=fields.input;field('end').value=fields.endDate
    field('account').value='someone@example.org';field('channel').value='WECHAT';field('channel').onchange()
    expect(field('account').value).to.equal('');expect(field('wechat').hidden).to.equal(false)
    expect(field('wechat').textContent).to.include('zi_xxx_yue')
    field('account').value=fields.account
    await d.querySelector('button').onclick()
    expect(sent).to.deep.equal([fields])
  })
  it('launches published files, requires host consent, ignores spoofed fields and keeps retry identity',async()=>{
    const writes=[]
    const doc={...taskTemplates[0],publicationSha:tool.publicationSha}
    const w=fixture('a',{get:async path=>path==='/my-schedules/tools'?{items:[tool]}:path===`/public-tools/${tool.code}`?doc:null,
      post:async(path,body,opts)=>{writes.push({path,body,auth:opts.needAuth});if(writes.length===1)throw Error('network');return {id:body.id}}})
    await flushPromises();await w.get('.schedule-tools button').trigger('click');await flushPromises()
    const f=w.getComponent(frame);expect(f.props('files')).to.deep.equal(doc.files)
    const dialog=w.findAll('dialog')[1];dialog.element.close=()=>{};dialog.element.showModal=()=>{}
    const result=f.props('schedule')({...fields,owner:'x',autoConsent:true,code:'x'})
    await flushPromises();expect(writes).to.be.empty;expect(dialog.text()).to.include(fields.account)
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

  it('masks recipients, reports missing delivery and uses current revisions for maintenance', async () => {
    const item = { ...tool, ...fields, id: 'a', taskId: 'task1', lastAt: '2026-12-12T01:00:00Z', outcome: 'NO_GRANT', state: 'ACTIVE', revision: 1 }
    const writes = []
    const wrapper = fixture('', {
      get: async () => ({ items: [{ ...item }], reminders: [], deliveryConfigured: false }),
      post: async (path, body) => {
        writes.push([path, body]); item.revision++; item.state = 'PAUSED'; return { id: item.id }
      }
    })
    await flushPromises()
    expect(wrapper.text()).not.to.include(fields.account)
    expect(wrapper.text()).to.include('尚未接通')
    expect(wrapper.text()).to.include('接收账号尚未获得发送授权')
    await wrapper.get('article > button').trigger('click')
    expect(wrapper.emitted('open-task')).to.deep.equal([[{ id: 'task1' }]])
    await wrapper.findAll('footer button')[1].trigger('click'); await flushPromises()
    expect(wrapper.text()).to.include('已暂停')
    await wrapper.findAll('footer button')[0].trigger('click'); await flushPromises()
    await wrapper.get('textarea').setValue('联合国')
    await wrapper.get('input[type=checkbox]').setValue(true)
    await wrapper.get('form').trigger('submit'); await flushPromises()
    expect(writes).to.deep.equal([['/my-schedules/subscriptions/a/pause', { revision: 1 }],
      ['/my-schedules/subscriptions/a/edit', { revision: 2, autoConsent: true, fields: { ...fields, input: '联合国' } }]])
    wrapper.unmount()
  })
})
