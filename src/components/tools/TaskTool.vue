<template>
  <section class="task-tool-layout" aria-label="办理工具事项">
    <CodeToolFrame :draft="draft" v-if="!taskId || sameVersion || justCreated === taskId" :key="JSON.stringify([code,page.publicationSha,scope,api.authorizationGeneration])" :files="page.files" :title="page.title" :state="toolState" :download="requestDownload" :read-preview="readPreview" :submit="submitFromTool" :retry-original="retryOriginal" :new-round="newRound" :pick="pickMaterials" :selection="selection" :read-thumbnail="readThumbnail" />
    <div v-else class="restore" role="status">
      <p>{{ !scope ? '请登录原账号查看这条使用记录。' : restoreError || '正在核对使用记录…' }}</p>
      <button v-if="!scope" type="button" class="tool-primary" @click="login">登录</button>
      <button v-else-if="restoreError" type="button" class="tool-primary" @click="reload++">重新读取</button>
    </div>
    <HallMaterialPicker v-if="scope && !taskId" ref="picker" dialog-only v-model="materials" :identity-scope="scope" :identity-epoch="api.authorizationGeneration" :wechat-context="materialContext" />
    <p v-if="pageReturn.error.value" role="alert">{{ pageReturn.error.value }}</p>
    <ToolActivityFloat v-if="notice" :key="JSON.stringify([scope,code,page.publicationSha,taskId,api.authorizationGeneration])" :notice="notice" :history-target="historyTarget" @retry="results?.reconnect()" />
    <TaskToolResults v-if="sameVersion" :code="code" :confirm-receipt="confirmReceipt" hidden ref="results" @tool-state="resultState=$event" @activity="activity=$event" :key="JSON.stringify([scope,taskId,api.authorizationGeneration])" :identity="scope" :task-id="taskId" :generation="api.authorizationGeneration" :review="review" />
  </section>
</template>
<script setup>
import { computed,inject,ref,watch,onBeforeUnmount } from 'vue'
import { useRoute,useRouter } from 'vue-router'
import { useApiStore } from '../../stores/api.js'
import { useGlobalStore } from '../../stores/global.js'
import { createHydratedIdentityScope } from '../../utils/identityScope.js'
import { agentApi } from '../../composables/useHttp.js'
import { usePersonalWorkspace } from '../../composables/usePersonalWorkspace.js'
import { useUtilStore } from '../../stores/util.js'
import { useHallDeliveryReview } from '../../composables/juyiting/useHallDeliveryReview.js'
import { materialThumbnail,selectionHandles,orderInputRefs } from './materialThumbnails.js'
import { toolUuid } from './toolUuid.js'
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
import CodeToolFrame from './CodeToolFrame.vue'
import {queueBusy,submitWithBackoff} from './toolSubmission.js'
import {orderDownloadState} from './orderDownloadState.js'
import ToolActivityFloat from './ToolActivityFloat.vue'
import TaskToolResults from './TaskToolResults.vue'
import {useHallPageReturn,useHallReturnReceiver} from '../../composables/juyiting/useHallPageReturn.js'
import {returnSnapshot,returnTarget,returnTargetKey} from '../../utils/pageReturnState.js'
import {hasWechatImportReturn} from '../../utils/miniProgramMaterialBridge.js'
import HallMaterialPicker from '../juyiting/HallMaterialPicker.vue'
const loginGrantReady=inject('loginGrantReady')
const props=defineProps({code:{type:String,required:true},page:{type:Object,required:true},draft:Boolean})
const api=useApiStore(), global=useGlobalStore(), route=useRoute(),router=useRouter()
const scope=computed(()=>createHydratedIdentityScope(global.user,api.oauthClientId)), taskId=computed(()=>typeof route.query.taskId==='string'?route.query.taskId:'')
const text=ref(''),receipt=ref(null),intent=ref(null),busy=ref(false),message=ref('');let generation=0
const restored=ref(false)
const reload = ref(0), restoreError = ref(''), justCreated = ref('')
const historyTarget = computed(() => publicEntryTarget('/quick-tools', route.query, { history: '1' }))
const materials=ref([])
const owned=computed(()=>Boolean(scope.value && receipt.value?.code === props.code && receipt.value.taskId && receipt.value.taskId===taskId.value))
const sameVersion=computed(()=>owned.value && receipt.value.publicationSha===props.page.publicationSha)
// A verified order may supply read-only handles, never an editable selection or a WeChat return draft.
const historyRefs = computed(previous => {
  if (!sameVersion.value || props.draft) return []
  const refs = orderInputRefs(receipt.value.inputRefs)
  // Rechecking acceptance for the same order should not invalidate an in-flight preview.
  return previous?.length === refs.length && refs.every((item, i) =>
    item.fileId === previous[i].fileId && item.version === previous[i].version) ? previous : refs
})
const historyWorkspace = usePersonalWorkspace({ identityEpoch: () => JSON.stringify([scope.value, api.authorizationGeneration, taskId.value, props.code, props.page.publicationSha]) })
const handles=computed(()=>selectionHandles(!scope.value ? [] : taskId.value ? historyRefs.value : materials.value))
const selection=computed(()=>Array.from(handles.value.keys(),id=>({id})))
const thumbnailCache=new Map();let reads=new AbortController()
function invalidateThumbnails(){reads.abort();reads=new AbortController();thumbnailCache.clear()}
watch(handles,invalidateThumbnails,{flush:'sync'})
onBeforeUnmount(() => { reads.abort(); thumbnailCache.clear() })
async function readThumbnail(id){
  const m=handles.value.get(id), signal=reads.signal
  if(!m || signal.aborted) throw Error('选材已变化')
  if (taskId.value) {
    // Read the exact version through the original workspace ACL on every request, not the latest file.
    const { blob } = await historyWorkspace.readBlob(m.fileId, m.version, signal)
    if (signal.aborted) throw Error('选材已变化')
    const thumbnail = await materialThumbnail(blob)
    if (signal.aborted) throw Error('选材已变化')
    return thumbnail
  }
  if(!picker.value) throw Error('选材已变化')
  if(!thumbnailCache.has(id)) thumbnailCache.set(id,picker.value.readSelectedBlob(m,signal).then(blob=>{
    if(signal.aborted)throw Error('选材已变化');return materialThumbnail(blob)
  }))
  try {const blob=await thumbnailCache.get(id);if(signal.aborted)throw Error('选材已变化');return blob}
  catch(e){if(!signal.aborted)thumbnailCache.delete(id);throw e}
}
const materialContext=computed(()=>({kind:'tool',toolCode:props.code,toolSha:props.page.publicationSha,preview:!!props.draft,owner:scope.value,draft:text.value}))
const pageReturn=useHallPageReturn({owner:()=>scope.value,epoch:()=>api.authorizationGeneration,acceptTarget:t=>t.kind==='tool' && returnTargetKey(scope.value,t)===returnTargetKey(scope.value,returnTarget(materialContext.value)),prepareTarget:record=>{
  if(taskId.value || intent.value || !props.page.files || record.target.kind!=='tool' || returnTargetKey(scope.value,record.target)!==returnTargetKey(scope.value,returnTarget(materialContext.value)))throw Error('原工具版本或办理现场已变化，未应用所选资料。')
}})
useHallReturnReceiver({coordinator:pageReturn,context:()=>materialContext.value,scene:()=>returnSnapshot(materialContext.value,scope.value,materials.value,materials.value),apply:scene=>{text.value=scene.draft;materials.value=scene.committedSelection},ready:()=>!!scope.value&&!taskId.value&&!intent.value})
watch([scope,()=>props.page.publicationSha,()=>props.code,()=>api.authorizationGeneration],()=>{if(scope.value&&hasWechatImportReturn(window))void pageReturn.start()},{immediate:true,flush:'post'})
const results=ref(null),resultState=ref(null)
const activity=ref(null)
const capacityMessage='当前办理人数较多，未创建事项，请稍后再试。'
const notice = computed(() => {
  if (busy.value) return { label: '正在提交，请勿重复操作' }
  if (message.value === capacityMessage) return { label: capacityMessage, terminal: true }
  if (intent.value && !taskId.value) return { label: '上次提交结果未确认，请勿重复创建任务。', terminal: true }
  if (justCreated.value && !sameVersion.value) return { label: '已提交，正在核对记录' }
  const value = activity.value
  if (!sameVersion.value || value?.taskId !== taskId.value) return null
  return { ...value, canLeave: !props.draft && value.canLeave, retry: ['unavailable','reconnecting'].includes(value.connection) }
})
const hostUi = Object.freeze({ title:true, elapsed:true, history:true })
const toolState=computed(()=>{
  const state=sameVersion.value && resultState.value?.taskId===taskId.value ? resultState.value : {status:taskId.value?'running':'idle',outputs:[]}
  const snapshot = { ...state, hostUi, historyInputs: historyRefs.value.length > 0 }
  if(restored.value && intent.value && !taskId.value)return {...snapshot,retryMode:intent.value.sha===props.page.publicationSha?'SAME_REQUEST':'NONE'}
  return {...snapshot,canLeave:!props.draft && state.canLeave === true,...orderDownloadState(state.outputs||[],receipt.value,props.page.acceptanceMode)}
})
// An acceptance notice is a hint, never download authorization.
async function confirmReceipt(id, signal){
  const current=generation
  const r=await agentApi.get(`/tool-orders/${encodeURIComponent(props.code)}/${encodeURIComponent(id)}`,{},{signal})
  if(signal.aborted || current!==generation || taskId.value!==id || r.code!==props.code || r.taskId!==id || r.publicationSha!==props.page.publicationSha)throw Error('事项已切换')
  receipt.value=r
  return r
}
async function readPreview(id){
  const current=generation
  if(!sameVersion.value||!results.value)throw Error('成果不属于当前工具版本')
  const blob=await results.value.readToolPreview(id)
  if(current!==generation||!sameVersion.value)throw Error('事项已切换')
  return blob
}
function requestDownload(id){
  if(!sameVersion.value || !toolState.value.outputs.some(x=>x.outputId===id))throw Error('未知成果')
  if(!toolState.value.downloadableOutputIds.includes(id))throw Error('验收完成后可下载')
  return results.value.saveToolOutput(id)
}
const picker=ref(null)
function pickMaterials(input){
  if(!scope.value){login();throw Error('请先登录')}
  if(taskId.value||!picker.value||busy.value||intent.value||pageReturn.held.value)throw Error('当前无法选择资料')
  text.value=input;picker.value.open();return true
}
const review=useHallDeliveryReview({taskId,identityScope:scope,authorizationGeneration:()=>api.authorizationGeneration,enabled:owned})
const util=useUtilStore()
watch(()=>api.authorizationGeneration,(_,__,cleanup)=>{if(scope.value || !util.getLocalStorage('api_token'))return;const c=new AbortController();cleanup(()=>c.abort());void api.getUserInfo({signal:c.signal}).catch(()=>{})},{immediate:true})
const pendingKey=()=>JSON.stringify([props.draft?'tool-draft-pending':'tool-pending',scope.value,props.code]);const loginKey=()=>`${props.draft?'tool-draft-login':'tool-login'}:${props.code}`
function login(){if(!taskId.value)sessionStorage.setItem(loginKey(),JSON.stringify({text:text.value,sha:props.page.publicationSha,expires:Date.now()+600000}));api.beginAuthorization(route.fullPath)}
// Only retain in-page references for this specific order; never restore inputs across owner/version changes.
let previousInputs=null
const roundScope=()=>JSON.stringify([scope.value,api.authorizationGeneration,props.code,props.page.publicationSha,props.draft])
async function newRound(){
  if(!sameVersion.value || busy.value || !['ready','failed'].includes(toolState.value.status))throw Error('当前事项尚不能开始新一轮')
  const owner=roundScope(),previous=previousInputs?.owner===owner && previousInputs.task===taskId.value ? previousInputs : null
  const query={...route.query};delete query.taskId
  const failure=await router.replace({path:route.path,query})
  if(failure || roundScope()!==owner || taskId.value || intent.value)throw Error('未能切换到新一轮')
  if(previous){materials.value=previous.materials;text.value=previous.text}
  previousInputs=null
  return true
}
watch([scope,taskId,()=>props.draft,()=>props.code,()=>props.page.publicationSha,()=>api.authorizationGeneration,reload],async(_,__,cleanup)=>{
  if(previousInputs && (previousInputs.owner!==roundScope() || (taskId.value && previousInputs.task!==taskId.value)))previousInputs=null
  if(!previousInputs || previousInputs.task !== taskId.value) justCreated.value = ''
  restoreError.value = ''
  const ticket=++generation;restored.value=false;activity.value=null;resultState.value=null;materials.value=[];receipt.value=null;intent.value=null;busy.value=false;text.value='';message.value=''
  if(!scope.value)return
  try {
    if(taskId.value){
      const read = new AbortController()
      cleanup(() => read.abort())
      const r=await agentApi.get(`/tool-orders/${props.code}/${encodeURIComponent(taskId.value)}`, {}, {signal:read.signal,autoLoading:false})
      if(ticket!==generation || read.signal.aborted) return
      if(r?.code !== props.code || r.taskId !== taskId.value || !r.publicationSha || r.publicationSha !== props.page.publicationSha){
        justCreated.value = ''
        restoreError.value = '工具版本或记录已变化，请返回工具首页查看使用记录。'
        return
      }
      receipt.value=r
      justCreated.value = ''
      return
    }
    const saved=JSON.parse(sessionStorage.getItem(pendingKey())||'null');if(saved){intent.value=saved;text.value=saved.text;materials.value=saved.attachments||[];message.value='提交结果未确认，重试可能完成下单。';restored.value=true;return}
    const loginDraft=JSON.parse(sessionStorage.getItem(loginKey())||'null');sessionStorage.removeItem(loginKey());if(loginDraft?.sha===props.page.publicationSha && loginDraft.expires>Date.now())text.value=loginDraft.text
  }catch{if(ticket===generation){justCreated.value='';restoreError.value='无法读取当前账号的使用记录，请稍后再试。'}}
},{immediate:true,flush:'sync'})
onBeforeUnmount(()=>{generation++})
function submissionError(message,code,outcome,retryMode){
  return Object.assign(Error(message),{code,outcome,retryMode})
}
function retryOriginal(){
  if(!intent.value)throw Error('没有待重试的请求')
  return submitFromTool(intent.value.text)
}
async function submitFromTool(input){
  if(pageReturn.held.value || busy.value || taskId.value || !input?.trim())throw Error('当前不可提交')
  if(intent.value?.sha && intent.value.sha!==props.page.publicationSha)throw submissionError('原请求版本已变更，请先核对事项记录。','TOOL_VERSION_CHANGED','UNKNOWN','NONE')
  if(intent.value && intent.value.text!==input)throw submissionError('请重试原请求。','SUBMISSION_PENDING','UNKNOWN','SAME_REQUEST')
  text.value=input
  if(!scope.value){login();throw Error('请登录后重新点击办理')}
  const original=!!intent.value, ticket=generation,storage=pendingKey();busy.value=true;message.value='正在提交…'
  try{
    if(props.page.priceWen>0){
      await loginGrantReady()
      if(ticket!==generation)throw Error('办理现场已切换')
    }
    const i=intent.value||{key:toolUuid(),sha:props.page.publicationSha,text:text.value,attachments:materials.value.map(({fileId,version})=>({fileId,version}))};sessionStorage.setItem(storage,JSON.stringify(i));intent.value=i
    const path=`/tool-orders/${props.code}${props.draft?'/draft':''}`
    const body={[props.draft?'draftSha':'publicationSha']:i.sha,text:i.text,...(props.page.acceptanceMode==='auto'?{autoConsent:true}:{}),...(i.attachments?.length?{attachments:i.attachments}:{})}
    const post=()=>agentApi.post(path,body,{headers:{'Idempotency-Key':i.key}})
    const r=original?await post():await submitWithBackoff(post,()=>ticket===generation && !pageReturn.held.value && intent.value?.key===i.key)
    if(ticket!==generation)throw Error('办理现场已切换')
    if(r?.code!==props.code || !r.taskId || r.publicationSha!==i.sha)throw Error('invalid receipt')
    previousInputs={owner:roundScope(),task:r.taskId,text:i.text,materials:materials.value.map(m=>({...m}))}
    justCreated.value = r.taskId
    await router.replace({path:route.path,query:{...Object.fromEntries(Object.entries(route.query).filter(([k])=>!['wechatImport','wechatFiles','wechatState'].includes(k))),taskId:r.taskId}});sessionStorage.removeItem(storage);return {taskId:r.taskId}
  }catch(e){
    if(ticket!==generation)throw Error('办理现场已切换')
    if(!intent.value)throw Error('暂时无法保存请求，请检查登录和浏览器存储。')
    const capacity=!original && queueBusy(e)
    const invalid=(e?.status===400 && e.code==='INVALID_TASK_INPUT') || (e?.status===404 && e.code==='TASK_INPUT_UNAVAILABLE')
    const changed=e?.status===409 && ['TOOL_PUBLICATION_CHANGED','TOOL_DRAFT_CHANGED'].includes(e.code)
    if(capacity || invalid || changed){
      sessionStorage.removeItem(storage);intent.value=null;restored.value=false
      message.value=capacity?capacityMessage:invalid?'所选资料版本不可用；未创建事项，请重新选择。':
        props.draft?'草稿已变更，请刷新后核对办理内容和价格。':'发布版本已变更，请刷新并核对新价格。'
      throw submissionError(message.value,e.code,'NOT_CREATED',changed?'NONE':'NEW_REQUEST')
    }
    message.value='提交结果未确认，重试将继续原请求，可能完成下单。'
    throw submissionError(message.value,'SUBMISSION_PENDING','UNKNOWN','SAME_REQUEST')
  }
  finally{if(ticket===generation)busy.value=false}
}
</script>
<style scoped>
.restore{margin:auto;padding:16px;text-align:center;overflow:auto}
</style>
