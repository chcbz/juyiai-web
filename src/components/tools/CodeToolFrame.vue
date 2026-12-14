<template><iframe v-if="content" ref="frame" sandbox="allow-scripts" referrerpolicy="no-referrer" :srcdoc="content" :title="title"/><p v-else role="alert">工具代码包不完整，无法打开。</p></template>
<script setup>
import { computed,onMounted,onBeforeUnmount,ref,watch } from 'vue'
import { buildToolDocument } from './toolBundle.js'
const props = defineProps({ files:Object, title:String, schedule:Function,submit:Function,retryOriginal:Function,newRound:Function,readPreview:Function,download:Function,pick:Function,selection:Array,readThumbnail:Function,state:Object })
const frame=ref(null), ticket=crypto.randomUUID();let port,disposed=false
const content=computed(()=>{try{return buildToolDocument(props.files,(props.submit||props.schedule)?ticket:null)}catch{return ''}})
function pushState(){if(port&&!disposed&&props.state)port.postMessage({event:'state',value:JSON.parse(JSON.stringify(props.state))})}
watch(()=>props.state,pushState)
function pushSelection(){if(port&&!disposed)port.postMessage({event:'materials',value:(props.selection||[]).map(({id})=>({id}))})}
watch(()=>props.selection,pushSelection)
function connect(e){
  if(disposed||port||(!props.submit&&!props.schedule)||e.origin!=='null'||e.source!==frame.value?.contentWindow||e.data?.kind!=='tool-ready'||e.data.ticket!==ticket||e.ports?.length!==1)return
  const proof=e.data.proof;if(typeof proof!=='string'||proof.length!==36)return
  port=e.ports[0];pushState();pushSelection();let reading=false,previewing=false,busy=null,lastId=0
  port.onmessage=async({data})=>{
    if(data?.proof!==proof)return
    const {id,method,args}=data||{};if(!Number.isSafeInteger(id)||id<=lastId)return;lastId=id
    if(method==='materials.readThumbnail'){
      if(reading || typeof args?.id!=='string' || !props.readThumbnail){port.postMessage({id,ok:false,reason:'缩略图不可用'});return}
      reading=true
      try{const value=await props.readThumbnail(args.id);if(!disposed)port.postMessage({id,ok:true,value})}
      catch{if(!disposed)port.postMessage({id,ok:false,reason:'缩略图不可用'})}finally{reading=false}
      return
    }
    const schedule=method==='schedules.create' && props.schedule && args && typeof args==='object'
    const submit=props.submit && method==='tasks.submit'&&typeof args?.text==='string'&&args.text.trim()&&args.text.length<=4000
    const retry=method==='tasks.retryOriginal' && props.retryOriginal
    const outputMethod=method==='outputs.readPreview'?props.readPreview:method==='outputs.download'?props.download:null
    const preview=outputMethod&&typeof args?.outputId==='string'&&args.outputId.length<=200
    const pick=method==='materials.pick' && props.pick && typeof args?.text==='string' && args.text.length<=4000
    const reset=method==='tasks.newRound'&&props.newRound
    const effect=schedule||reset||retry||submit||pick||method==='outputs.download'
    // One preview and one download may overlap. Mutating operations stay exclusive.
    const read=method==='outputs.readPreview'
    const occupied=read ? previewing || (busy && busy!=='outputs.download') : busy || (previewing && method!=='outputs.download')
    if(occupied||(effect&&!navigator.userActivation?.isActive)||(!schedule&&!reset&&!retry&&!submit&&!preview&&!pick)){port.postMessage({id,ok:false,reason:'操作不可用'});return}
    if(read)previewing=true;else busy=method
    try{const value=await (schedule?props.schedule(args):reset?props.newRound():retry?props.retryOriginal():submit?props.submit(args.text):pick?props.pick(args.text):outputMethod(args.outputId));if(!disposed)port.postMessage({id,ok:true,value})}
    catch(e){
      const error=(submit||retry) && ['NOT_CREATED','UNKNOWN'].includes(e?.outcome)
        ? {code:e.code,outcome:e.outcome,retryMode:e.retryMode} : undefined
      if(!disposed)port.postMessage({id,ok:false,reason:e?.message || '操作未完成',error})
    }finally{if(read)previewing=false;else busy=null}
  }
}
onMounted(()=>window.addEventListener('message',connect));onBeforeUnmount(()=>{disposed=true;window.removeEventListener('message',connect);port?.close()})
</script>
<style scoped>iframe{display:block;width:100%;height:calc(100vh - 64px);height:calc(100svh - 64px);min-height:16rem;border:0}</style>
