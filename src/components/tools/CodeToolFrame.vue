<template>
  <div class="tool-frame" :data-stage="stage">
    <p v-if="draft && overflow && stage === 'ready'" class="layout-hint" role="status">预览内容超出屏幕宽度，建议调整布局后再发布。</p>
    <iframe v-if="source" :key="ticket" ref="frame" sandbox="allow-scripts" referrerpolicy="no-referrer"
      v-bind="source" :title="title" :style="{ visibility: stage === 'ready' ? 'visible' : 'hidden' }" />
    <div v-if="canRestart" class="restart">
      <span v-if="restartError" role="alert">{{ restartError }}</span>
      <button type="button" :disabled="resetting" @click="restart">重新填写</button>
    </div>
    <div v-if="stage !== 'ready'" class="tool-message">
      <p role="status">{{ failed ? '工具暂时无法显示，请重新加载。' : '正在打开工具…' }}</p>
      <button v-if="failed" class="tool-primary" type="button" @click="start(!usePage)">重新加载</button>
    </div>
  </div>
</template>
<script setup>
import { computed,onMounted,onBeforeUnmount,ref,shallowRef,watch } from 'vue'
import { buildToolDocument, toolBootstrap } from './toolBundle.js'
import { toolUuid } from './toolUuid.js'
const props = defineProps({ draft:Boolean, files:Object, title:String,schedule:Function,submit:Function,retryOriginal:Function,newRound:Function,readPreview:Function,download:Function,pick:Function,selection:Array,readThumbnail:Function,state:Object })
const overflow = ref(false)
const frame = ref(null), source = shallowRef(null), stage = ref('loading')
const scoped = computed(() => Boolean(props.submit || props.schedule))
const failed = computed(() => stage.value.startsWith('failed-'))
let ticket, port, timer, bootstrap, usePage, disposed = false
const noActions = ref(false), resetting = ref(false), restartError = ref('')
const canRestart = computed(() => noActions.value && stage.value === 'ready' && props.newRound &&
  props.state?.status === 'failed' && props.state.connection === 'connected' &&
  ['FAILED', 'CANCELLED', 'ACCEPT_FAILED'].includes(props.state.phase))
watch(() => props.state?.status, () => { noActions.value = false; restartError.value = '' }, { flush:'sync' })
async function restart() {
  if (!canRestart.value || resetting.value) return
  const current = port
  resetting.value = true
  try {
    await props.newRound()
    if (!disposed && current === port) start(usePage)
  } catch {
    if (current === port) restartError.value = '无法返回填写页，请刷新后核对记录。'
  } finally { resetting.value = false }
}
function stop() {
  noActions.value = false
  overflow.value = false
  restartError.value = ''
  clearTimeout(timer)
  port?.close()
  port = null
  source.value = null
  bootstrap = null
}
function fail(reason) {
  stop()
  stage.value = `failed-${reason}`
}
function start(page) {
  stop()
  usePage = page
  stage.value = 'loading'
  try {
    ticket = toolUuid()
    if (page) {
      bootstrap = toolBootstrap(props.files, ticket, scoped.value, props.draft)
      source.value = { src: '/tool-frame-v1.html' }
    } else {
      source.value = { srcdoc: buildToolDocument(props.files, ticket, scoped.value, props.draft) }
    }
    // Both documents are local once bootstrapped. Never replay a task on timeout.
    timer = setTimeout(() => fail(stage.value), 15000)
  } catch { fail('prepare') }
}
function pushState(){if(port&&!disposed&&props.state)port.postMessage({event:'state',value:JSON.parse(JSON.stringify(props.state))})}
watch(()=>props.state,pushState)
function pushSelection(){if(port&&!disposed)port.postMessage({event:'materials',value:(props.selection||[]).map(({id})=>({id}))})}
watch(()=>props.selection,pushSelection)
function connect(e){
  if(disposed || !source.value || !frame.value || e.origin !== 'null' || e.source !== frame.value.contentWindow || !e.data) return
  if(e.data.kind === 'tool-bootstrap' && bootstrap && e.ports?.length === 1) {
    e.ports[0].postMessage(bootstrap)
    e.ports[0].close()
    bootstrap = null
    stage.value = 'rendering'
    return
  }
  if(e.data.ticket !== ticket) return
  if (stage.value === 'ready') {
    if (props.draft && e.data.kind === 'tool-layout') overflow.value = e.data.overflow === true
    return
  }
  if(e.data.kind === 'tool-error') return fail('script')
  if(e.data.kind === 'tool-rendered') {
    if(scoped.value && !port) return fail('connection')
    clearTimeout(timer)
    stage.value = 'ready'
    return
  }
  if(port||!scoped.value||e.data.kind!=='tool-ready'||e.ports?.length!==1)return
  const proof=e.data.proof;if(typeof proof!=='string'||proof.length!==36)return
  port=e.ports[0];pushState();pushSelection();let reading=false,previewing=false,busy=null,lastId=0
  const current = port
  current.onmessage=async({data})=>{
    if(disposed || current !== port) return
    if(data?.proof!==proof)return
    if (data.event === 'failedActions') {
      noActions.value = props.state?.status === 'failed' && data.available === false
      return
    }
    const {id,method,args}=data||{};if(!Number.isSafeInteger(id)||id<=lastId)return;lastId=id
    if(method==='materials.readThumbnail'){
      if(reading || typeof args?.id!=='string' || !props.readThumbnail){port.postMessage({id,ok:false,reason:'缩略图不可用'});return}
      reading=true
      try{const value=await props.readThumbnail(args.id);if(current===port)current.postMessage({id,ok:true,value})}
      catch{if(current===port)current.postMessage({id,ok:false,reason:'缩略图不可用'})}finally{reading=false}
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
    try{const value=await (schedule?props.schedule(args):reset?props.newRound():retry?props.retryOriginal():submit?props.submit(args.text):pick?props.pick(args.text):outputMethod(args.outputId));if(current===port)current.postMessage({id,ok:true,value})}
    catch(e){
      const error=(submit||retry) && ['NOT_CREATED','UNKNOWN'].includes(e?.outcome)
        ? {code:e.code,outcome:e.outcome,retryMode:e.retryMode} : undefined
      if(current===port)current.postMessage({id,ok:false,reason:e?.message || '操作未完成',error})
    }finally{if(read)previewing=false;else busy=null}
  }
}
onMounted(() => {
  window.addEventListener('message', connect)
  watch(() => props.files, () => start(window.__wxjs_environment === 'miniprogram' || /MicroMessenger|miniProgram|WindowsWechat/i.test(navigator.userAgent)), { immediate: true })
})
onBeforeUnmount(() => { disposed = true; window.removeEventListener('message', connect); stop() })
</script>
<style scoped>
.restart{display:flex;align-items:center;justify-content:center;gap:8px;padding:6px}
.restart button{border:0;border-radius:10px;padding:0 18px;min-height:44px;white-space:nowrap;background:#214b40;color:#fff;cursor:pointer}
.layout-hint{margin:0;padding:6px 12px;background:#fff4db;color:#724214;font-size:13px}
.tool-frame{display:flex;flex-direction:column;position:relative;flex:1 1 auto;height:calc(100vh - 64px);height:calc(100svh - 64px);min-height:0}
iframe{flex:1;min-height:0;display:block;width:100%;height:100%;border:0}
.tool-message{position:absolute;inset:0;overflow:auto;text-align:center;padding:48px 12px}
</style>
