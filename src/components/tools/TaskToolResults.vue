<template>
  <section class="tool-results" aria-label="本次制作成果">
    <p class="tool-progress" role="status">{{ progress }}</p>
    <p v-if="error || source.error.value" role="alert">{{ error || source.error.value }}</p>
    <BountyExecutionOutputs ref="gallery" v-if="ready" :auto-preview="false" complete-request-catalog files-only :enabled="true" :conversation-id="conversation" :identity-key="identity" :task-id="taskId" :catalog="entries" :task-completed="review.context.value?.taskState==='COMPLETED'" :review-busy="selection.busy.value" @catalog-refresh-needed="refresh" @outputs-change="items=$event.filter(x => !x.messageSource && x.downloadUrl)" @accept-output="selection.show" />
    <section v-if="selection.open.value"><p>确认验收以下成果并完成本事项？</p><p v-for="x in selection.selected.value" :key="x.outputId">{{ x.title }} · {{ x.sha256.slice(0,12) }}</p>
      <button :disabled="selection.busy.value" @click="selection.confirm()">确认验收所选成果</button><button :disabled="selection.busy.value" @click="selection.close()">返回</button></section>
    <p role="status">{{ selection.message.value }}</p>
  </section>
</template>
<script setup>
import {computed,onBeforeUnmount,ref,watch} from 'vue'
import { useApiStore } from '../../stores/api.js'
import { listenForResults } from './toolResultEvents.js'
import {catalogPage} from '../../composables/juyiting/bountyRequestCatalog.js'
import {createApi,agentApi} from '../../composables/useHttp.js'
import BountyExecutionOutputs from '../juyiting/BountyExecutionOutputs.vue'
import {useHallBountyAcceptance} from '../../composables/juyiting/useHallBountyAcceptance.js'
import {useHallSelectedOutputReview} from '../../composables/juyiting/useHallSelectedOutputReview.js'
const props=defineProps({taskId:String,identity:String,generation:Number,review:Object});const api=createApi('/chat'),items=ref([]),error=ref('');let timer, active, disposed=false
const source=useHallBountyAcceptance({api,taskId:()=>props.taskId,identityKey:()=>props.identity});const conversation=computed(()=>source.scope.value?.conversationId||'')
const selection=useHallSelectedOutputReview({api:agentApi,review:props.review,taskId:()=>props.taskId,conversationId:conversation,identityKey:()=>props.identity,authorizationGeneration:()=>props.generation,candidates:items})
const gallery = ref(null), entries = ref([])
const steps = computed(() => entries.value.flatMap(e => e.request.steps).filter(s => s.kind === 'EXECUTE'))
const ready = computed(() => steps.value.some(s => ['RESULT_COMMITTED','OUTPUT_COMMITTED','COMPLETED'].includes(s.executionState)))
const failed = computed(() => !ready.value && steps.value.some(s => ['FAILED','REVOKED','CANCELLED','ABANDONED'].includes(s.executionState)))
const progress = computed(() => items.value.length ? '成果已就绪' : ready.value ? '正在读取成果…' : failed.value ? '本次制作未成功' : steps.value.length ? '正在办理…' : '已接单')
const emit=defineEmits(['tool-state','activity'])
const reply=ref('')
watch([progress,reply,error,()=>source.error.value],()=>{
  const terminal=!!items.value.length || failed.value
  emit('activity',{taskId:props.taskId,label:(!terminal && (error.value||source.error.value))?'正在重新获取事项状态':progress.value,reply:terminal?'':reply.value,terminal})
},{immediate:true})
watch([items,failed,ready],()=>emit('tool-state',{taskId:props.taskId,status:items.value.length?'ready':failed.value?'failed':ready.value?'reading':'running',outputs:items.value.map(x=>({outputId:x.outputId,mime:x.contentMimeType}))}),{immediate:true})
defineExpose({saveToolOutput(id){if(!gallery.value)throw Error('未就绪');return gallery.value.saveToolOutput(id)},readToolPreview(id){if(!gallery.value)throw Error('未就绪');return gallery.value.readToolPreview(id)}})
const apiStore=useApiStore();let events,attempted='',queued=false
function stopEvents(){events?.abort();events=null;attempted=''}
function startEvents(id,cursor){
  if(!id || attempted===id || disposed || document.hidden || ready.value || failed.value)return
  const c=new AbortController();events=c;attempted=id
  void listenForResults({apiStore,conversationId:id,cursor,signal:c.signal, matchesRequest:requestId=>entries.value.some(entry=>entry.request.requestId===requestId),onReply(text){if(!disposed&&!c.signal.aborted&&conversation.value===id)reply.value=text},wake(){
    if(c.signal.aborted||conversation.value!==id)return
    if(active)queued=true;else void refresh()
  }}).catch(()=>{/* Existing polling is the offline/unsupported-stream fallback. */})
}
async function refresh() {
  if (active || disposed || document.hidden || items.value.length) return
  const controller = new AbortController(); active = controller
  try {
    if (!conversation.value && !source.loading.value) await source.refresh()
    const id = conversation.value
    if (!id || disposed) return
    const response = await api.get(`/conversations/${encodeURIComponent(id)}/requests`, {}, { autoLoading:false, needAuth:true, signal:controller.signal })
    if (disposed || conversation.value !== id) return
    const page = catalogPage(response, { conversationId:id, taskId:props.taskId, after:'0' })
    if (!page || page.hasMore) throw Error('catalog')
    const wasReady = ready.value
    entries.value = page.entries; error.value = ''
    if(ready.value||failed.value)stopEvents();else startEvents(id,page.eventCursor)
    if (wasReady && ready.value) gallery.value?.refreshFiles()
  } catch { if (!disposed) error.value='暂时无法读取制作进度，将自动重试。' }
  finally { active=null; if(queued){queued=false;void refresh()}else schedule() }
}
function schedule() {
  clearTimeout(timer)
  if (!disposed && !document.hidden && !items.value.length && !failed.value) timer=setTimeout(refresh, 3000)
}
function resume(){clearTimeout(timer); if(document.hidden)stopEvents();else void refresh()}
watch(conversation, () => { stopEvents();reply.value='';entries.value=[]; items.value=[]; resume() }, {immediate:true})
document.addEventListener('visibilitychange',resume)
onBeforeUnmount(()=>{disposed=true;stopEvents();active?.abort();clearTimeout(timer);document.removeEventListener('visibilitychange',resume)})
</script>
<style scoped>
.tool-results {margin-top:18px}
.tool-results :deep(.bounty-output-gallery) {background:transparent;padding:0;gap:12px}
.tool-results :deep(.bounty-output) {padding:14px;border-radius:12px;background:#fff}
.tool-results :deep(.file-preview) {order:-1;flex-basis:100%;min-width:0}
.tool-results :deep(.bounty-output button) {min-height:42px;border-radius:8px}
</style>
