import { expect } from 'chai'
import { mount } from '@vue/test-utils'
import { compile } from './helpers/compile-vue-component.js'
import { listenForResults } from '../src/components/tools/toolResultEvents.js'

describe('工具页平台动态',()=>{
  it('shows only the latest public reply or one fallback status',async()=>{
    const view=compile('src/components/tools/ToolActivityFloat.vue','activity',{})
    const w=mount(view,{props:{notice:{label:'正在办理',reply:'<b>阶段回复</b>',terminal:false}}})
    try{expect(w.get('[role=status]').text()).to.equal('<b>阶段回复</b>');expect(w.find('b,button').exists()).to.equal(false);expect(w.get('[role=timer]').text()).to.equal('0:00');await w.setProps({notice:{label:'成果已就绪',terminal:true}});expect(w.find('small').exists()).to.equal(false);expect(w.text()).to.equal('成果已就绪')}finally{w.unmount()}
  })
  it('uses only visible agent messages for the current request and does not refresh on text',async()=>{
    const original=globalThis.fetch,replies=[];let wakes=0
    globalThis.fetch=async(_,opts)=>{const requestId=opts.headers['x-request-id'];const events=[['other','agent'],['mine','user'],['mine','agent']].map(([req,sender],i)=>{const messageId=`conversation:123:${i+1}`,messageType='conversation.event';const data={conversationId:'123',type:'agent_message',requestId:req,senderType:sender,occurredAt:Date.now(),content:`公开回复${i}`};return `id: ${messageId}\nevent: ${messageType}\ndata: ${JSON.stringify({protocolVersion:1,messageId,messageType,requestId,data})}\n\n`});return new Response(events.join(''),{headers:{'Content-Type':'text/event-stream','X-Request-Id':requestId}})}
    try{await listenForResults({apiStore:{token:async()=>'fixture'},conversationId:'123',cursor:'0',signal:new AbortController().signal,matchesRequest:id=>id==='mine',onReply:s=>replies.push(s),wake:()=>wakes++});expect(replies).to.deep.equal(['公开回复2']);expect(wakes).to.equal(0)}finally{globalThis.fetch=original}
  })
})
