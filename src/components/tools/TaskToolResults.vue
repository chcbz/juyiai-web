<template>
  <section class="tool-results" aria-label="本次制作成果">
    <p class="tool-progress" role="status">{{ progress }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <BountyExecutionOutputs ref="gallery" v-if="ready" :auto-preview="false" complete-request-catalog files-only :enabled="true" :conversation-id="conversation" :identity-key="identity" :task-id="taskId" :catalog="entries" :task-completed="review.context.value?.taskState==='COMPLETED'" :review-busy="selection.busy.value" @catalog-refresh-needed="refresh" @outputs-change="items=$event.filter(x => !x.messageSource && x.downloadUrl)" @accept-output="selection.show" />
    <section v-if="selection.open.value"><p>确认验收以下成果并完成本事项？</p><p v-for="x in selection.selected.value" :key="x.outputId">{{ x.title }} · {{ x.sha256.slice(0,12) }}</p>
      <button :disabled="selection.busy.value" @click="selection.confirm()">确认验收所选成果</button><button :disabled="selection.busy.value" @click="selection.close()">返回</button></section>
    <p role="status">{{ selection.message.value }}</p>
  </section>
</template>
<script setup>
import {computed,nextTick,onBeforeUnmount,ref,watch} from 'vue'
import { useApiStore } from '../../stores/api.js'
import { readTaskActivity } from './taskActivityStream.js'
import { activityFacts, activityLabel } from './toolActivity.js'
import {catalogPage} from '../../composables/juyiting/bountyRequestCatalog.js'
import {createApi,agentApi} from '../../composables/useHttp.js'
import BountyExecutionOutputs from '../juyiting/BountyExecutionOutputs.vue'
import {useHallSelectedOutputReview} from '../../composables/juyiting/useHallSelectedOutputReview.js'
const props=defineProps({code:String,taskId:String,identity:String,generation:Number,review:Object,confirmReceipt:Function})
const api=createApi('/chat'),items=ref([]),error=ref(''),conversation=ref('')
const selection=useHallSelectedOutputReview({api:agentApi,review:props.review,taskId:()=>props.taskId,conversationId:conversation,identityKey:()=>props.identity,authorizationGeneration:()=>props.generation,candidates:items})
const gallery = ref(null), entries = ref([])
const steps = computed(() => entries.value.flatMap(e => e.request.steps).filter(s => s.kind === 'EXECUTE'))
const ready = computed(() => steps.value.some(s => ['RESULT_COMMITTED','OUTPUT_COMMITTED','COMPLETED'].includes(s.executionState)))
const snapshot = ref(null), connection = ref('connecting'), receiptConfirmed = ref(false)
const phase = computed(() => snapshot.value?.phase)
const facts = computed(() => activityFacts(snapshot.value, connection.value))
const failed=computed(()=>['FAILED','CANCELLED','ACCEPT_FAILED'].includes(phase.value))
const terminal=computed(()=>failed.value || (items.value.length>0 && (phase.value==='RESULT_READY' || (phase.value==='ACCEPTED' && receiptConfirmed.value))))
const progress=computed(()=>error.value || (['ACCEPTED','RESULT_READY'].includes(phase.value) && !terminal.value ? '正在读取结果' : activityLabel(phase.value)))
const emit=defineEmits(['tool-state','activity'])
watch([progress, facts, terminal], () => emit('activity', {
  taskId: props.taskId, label: progress.value, terminal: terminal.value,
  reply: !error.value && phase.value === 'RUNNING' ? snapshot.value.reply : '',
  ...facts.value
}), { immediate: true })
watch([items,failed,ready,facts],()=>emit('tool-state',{taskId:props.taskId,...facts.value,status:items.value.length?'ready':failed.value?'failed':ready.value?'reading':'running',outputs:items.value.map(x=>({outputId:x.outputId,mime:x.contentMimeType}))}),{immediate:true})
defineExpose({reconnect,saveToolOutput(id){if(!gallery.value)throw Error('未就绪');return gallery.value.saveToolOutput(id)},readToolPreview(id){if(!gallery.value)throw Error('未就绪');return gallery.value.readToolPreview(id)}})
const apiStore=useApiStore();let conn,timer,disposed=false,delay=500
async function refresh(){
  const c=conn,id=conversation.value
  if(!c || c.signal.aborted || !id)return
  const response=await api.get(`/conversations/${encodeURIComponent(id)}/requests`,{},{autoLoading:false,needAuth:true,signal:c.signal})
  if(c.signal.aborted)return
  const page=catalogPage(response,{conversationId:id,taskId:props.taskId,after:'0'})
  if(!page || page.hasMore)throw Error('成果目录不可读')
  const mounted=!!gallery.value
  entries.value=page.entries
  if(!ready.value)throw Error('成果目录尚未就绪')
  await nextTick()
  if(c.signal.aborted)return
  if(mounted && gallery.value && !gallery.value.loading && !items.value.length)gallery.value.refreshFiles()
  if(gallery.value?.loading)await new Promise(resolve=>{
    const finish=()=>{unwatch();c.signal.removeEventListener('abort',finish);resolve()}
    const unwatch=watch(()=>gallery.value?.loading,busy=>{if(!busy)finish()},{flush:'post'})
    c.signal.addEventListener('abort',finish,{once:true})
  })
  if(!c.signal.aborted && !items.value.length)throw Error('未找到本次成果')
}
function stop(){clearTimeout(timer);conn?.abort();conn=null}
function retry(c){
  if(conn!==c || disposed || document.hidden)return
  stop();connection.value='reconnecting';error.value='正在重新连接，请勿重复提交';timer=setTimeout(connect,delay);delay=Math.min(delay*2,10000)
}
async function connect(){
  if(disposed || document.hidden || conn)return
  const c=new AbortController();conn=c
  let apply=Promise.resolve()
  try{
    await readTaskActivity({apiStore,code:props.code,taskId:props.taskId,signal:c.signal,onSnapshot:x=>{
      apply=apply.then(async()=>{
        if(c.signal.aborted)return
        snapshot.value=x;connection.value='connected';error.value=''
        if(['RESULT_READY','ACCEPTED'].includes(x.phase)){
          if(typeof x.conversationId!=='string' || !x.conversationId)throw Error('缺少成果来源')
          conversation.value=x.conversationId
          if(!ready.value || !items.value.length)await refresh()
        }
        if(c.signal.aborted)return
        if(x.phase==='ACCEPTED' && !receiptConfirmed.value){const r=await props.confirmReceipt(props.taskId,c.signal);if(r.acceptanceStatus!=='accepted' || !items.value.some(item=>item.outputId===r.acceptedOutputId))throw Error('验收回执尚不可读');receiptConfirmed.value=true}
        delay=500
      }).catch(()=>retry(c))
    }})
    await apply
  }catch(e){if([401,403,404].includes(e?.status)){if(conn===c){stop();connection.value='unavailable';error.value='无法读取进度，请核对登录账号'}return}}
  if(!terminal.value)retry(c)
}
function reconnect(){
  if(disposed || terminal.value || document.hidden) return
  stop();connection.value='reconnecting';error.value='正在重新连接，请勿重复提交';void connect()
}
function visible(){if(document.hidden)stop();else if(!terminal.value)reconnect()}
document.addEventListener('visibilitychange',visible);void connect()
onBeforeUnmount(()=>{disposed=true;stop();document.removeEventListener('visibilitychange',visible)})
</script>
<style scoped>
.tool-results {margin-top:18px}
.tool-results :deep(.bounty-output-gallery) {background:transparent;padding:0;gap:12px}
.tool-results :deep(.bounty-output) {padding:14px;border-radius:12px;background:#fff}
.tool-results :deep(.file-preview) {order:-1;flex-basis:100%;min-width:0}
.tool-results :deep(.bounty-output button) {min-height:42px;border-radius:8px}
</style>
