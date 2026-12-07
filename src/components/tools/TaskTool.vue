<template>
  <section aria-label="办理工具事项">
    <p class="tool-meta"><strong>每次 {{ page.priceWen }} 文</strong><span>{{ page.delivery }}</span></p>
    <CodeToolFrame v-if="page.files" :key="JSON.stringify([code,page.publicationSha,scope,api.authorizationGeneration])" :files="page.files" :title="page.title" :state="toolState" :download="requestDownload" :read-preview="readPreview" :submit="requestConfirmation" />
    <section v-if="downloadIntent" aria-label="确认下载"><p>将下载本次事项的成果文件。</p><button @click="finishDownload(true)">确认下载</button><button @click="finishDownload(false)">取消</button></section>
    <template v-if="!taskId && (!page.files || awaiting || intent || text || pageReturn.held.value)"><label class="tool-field">{{ page.inputLabel }}<textarea v-model="text" maxlength="4000" :readonly="busy || !!intent || !!page.files" /></label>
      <template v-if="scope && page.files"><HallMaterialPicker v-model="materials" :identity-scope="scope" :identity-epoch="api.authorizationGeneration" :wechat-context="materialContext" :disabled="busy || !!intent" />
        <p v-if="pageReturn.error.value" role="alert">{{ pageReturn.error.value }} <button @click="pageReturn.leave()">放弃本次返回</button></p>
      </template>
      <button class="tool-primary" v-if="!scope" @click="login">登录后办理</button>
      <button class="tool-primary" v-else :disabled="busy || pageReturn.held.value || !text.trim()" @click="confirm">{{ intent ? '核对上次提交' : `确认按 ${page.priceWen} 文办理` }}</button>
      <button v-if="page.files && awaiting && !busy && !intent" @click="cancelRequest">取消</button>
    </template>
    <button v-if="taskId && !scope" @click="login">登录查看本人事项</button>
    <p role="status">{{ message }}</p>
    <section v-if="owned" aria-label="交付状态">
      <p v-if="review.context.value?.taskState === 'COMPLETED'">事项已完成</p><p v-else-if="review.context.value?.currentDelivery">已有正式交付</p>
      <button v-if="review.error.value" :disabled="review.loading.value" @click="review.refresh()">刷新办理状态</button>
      <button v-if="review.canReview.value && !review.dialogOpen.value" @click="review.openConfirmation()">核对本次交付</button>
      <div v-if="review.dialogOpen.value"><p>{{ review.frozenContext.value.currentDelivery.summary }}</p>
        <ul><li v-for="item in review.frozenContext.value.currentDelivery.items" :key="item.artifactId+':'+item.artifactVersion">{{ item.purpose }} · 版本 {{ item.artifactVersion }}</li></ul>
        <p>确认后将验收这一批成果，完成事项。</p>
        <button :disabled="review.operation.value.busy" @click="review.confirmAcceptance()">确认验收</button>
        <button :disabled="review.operation.value.busy" @click="review.close()">返回</button>
      </div>
      <button v-if="review.recoveryNeeded.value" :disabled="review.operation.value.busy" @click="review.checkOriginal()">核对原验收记录</button>
      <p role="status">{{ review.error.value || review.operation.value.message }}</p>
    </section>
    <TaskToolResults ref="results" :code-page="!!page.files" @tool-state="resultState=$event" v-if="owned" :key="JSON.stringify([scope,taskId,api.authorizationGeneration])" :identity="scope" :task-id="taskId" :generation="api.authorizationGeneration" :review="review" />
    <OutputList v-if="owned && review.context.value?.currentDelivery" :key="scope+taskId" :source="{type:'task',id:taskId}" :identity-fingerprint="scope" />
  </section>
</template>
<script setup>
import { computed,ref,watch,onBeforeUnmount } from 'vue'
import { useRoute,useRouter } from 'vue-router'
import { useApiStore } from '../../stores/api.js'
import { useGlobalStore } from '../../stores/global.js'
import { createHydratedIdentityScope } from '../../utils/identityScope.js'
import { agentApi } from '../../composables/useHttp.js'
import { useUtilStore } from '../../stores/util.js'
import { useHallDeliveryReview } from '../../composables/juyiting/useHallDeliveryReview.js'
import CodeToolFrame from './CodeToolFrame.vue'
import TaskToolResults from './TaskToolResults.vue'
import OutputList from '../outputs/OutputList.vue'
import {useHallPageReturn,useHallReturnReceiver} from '../../composables/juyiting/useHallPageReturn.js'
import {returnSnapshot,returnTarget,returnTargetKey} from '../../utils/pageReturnState.js'
import {hasWechatImportReturn} from '../../utils/miniProgramMaterialBridge.js'
import HallMaterialPicker from '../juyiting/HallMaterialPicker.vue'
const props=defineProps({code:{type:String,required:true},page:{type:Object,required:true},draft:Boolean})
const api=useApiStore(), global=useGlobalStore(), route=useRoute(),router=useRouter()
const scope=computed(()=>createHydratedIdentityScope(global.user,api.oauthClientId)), taskId=computed(()=>typeof route.query.taskId==='string'?route.query.taskId:'')
const text=ref(''),receipt=ref(null),intent=ref(null),busy=ref(false),message=ref('');let generation=0
const materials=ref([])
const materialContext=computed(()=>({kind:'tool',toolCode:props.code,toolSha:props.page.publicationSha,preview:!!props.draft,owner:scope.value,draft:text.value}))
const pageReturn=useHallPageReturn({owner:()=>scope.value,epoch:()=>api.authorizationGeneration,acceptTarget:t=>t.kind==='tool' && returnTargetKey(scope.value,t)===returnTargetKey(scope.value,returnTarget(materialContext.value)),prepareTarget:record=>{
  if(taskId.value || intent.value || !props.page.files || record.target.kind!=='tool' || returnTargetKey(scope.value,record.target)!==returnTargetKey(scope.value,returnTarget(materialContext.value)))throw Error('原工具版本或办理现场已变化，未应用所选资料。')
}})
useHallReturnReceiver({coordinator:pageReturn,context:()=>materialContext.value,scene:()=>returnSnapshot(materialContext.value,scope.value,materials.value,materials.value),apply:scene=>{text.value=scene.draft;materials.value=scene.committedSelection},ready:()=>!!scope.value&&!taskId.value&&!intent.value})
watch([scope,()=>props.page.publicationSha,()=>props.code,()=>api.authorizationGeneration],()=>{if(scope.value&&hasWechatImportReturn(window))void pageReturn.start()},{immediate:true,flush:'post'})
const owned=computed(()=>Boolean(scope.value && receipt.value?.taskId && receipt.value.taskId===taskId.value))
const results=ref(null),resultState=ref(null)
const sameVersion=computed(()=>owned.value && receipt.value.publicationSha===props.page.publicationSha)
const toolState=computed(()=>sameVersion.value && resultState.value?.taskId===taskId.value ? resultState.value : {status:'idle',outputs:[]})
async function readPreview(id){
  const current=generation
  if(!sameVersion.value||!results.value)throw Error('成果不属于当前工具版本')
  const blob=await results.value.readToolPreview(id)
  if(current!==generation||!sameVersion.value)throw Error('事项已切换')
  return blob
}
const downloadIntent=ref(null)
function requestDownload(id){
  if(!sameVersion.value || downloadIntent.value || !toolState.value.outputs.some(x=>x.outputId===id))throw Error('未知成果')
  return new Promise((resolve,reject)=>{downloadIntent.value={id,resolve,reject}})
}
async function finishDownload(accepted){
  const intent=downloadIntent.value;downloadIntent.value=null;if(!intent)return
  try{if(!accepted||!sameVersion.value||!results.value)throw Error('未确认下载');await results.value.saveToolOutput(intent.id);intent.resolve(true)}catch(e){intent.reject(e)}
}
const review=useHallDeliveryReview({taskId,identityScope:scope,authorizationGeneration:()=>api.authorizationGeneration,enabled:owned})
const util=useUtilStore()
watch(()=>api.authorizationGeneration,(_,__,cleanup)=>{if(scope.value || !util.getLocalStorage('api_token'))return;const c=new AbortController();cleanup(()=>c.abort());void api.getUserInfo({signal:c.signal}).catch(()=>{})},{immediate:true})
const awaiting=ref(null)
function cancelRequest(){awaiting.value?.reject(new Error('未确认办理'));awaiting.value=null;text.value=''}
function requestConfirmation(input){
  if(taskId.value || awaiting.value || busy.value || intent.value || pageReturn.held.value || text.value)return Promise.reject(new Error('操作不可用'))
  materials.value=[];text.value=input
  return new Promise((resolve,reject)=>{awaiting.value={resolve,reject}})
}
const pendingKey=()=>JSON.stringify([props.draft?'tool-draft-pending':'tool-pending',scope.value,props.code]);const loginKey=()=>`${props.draft?'tool-draft-login':'tool-login'}:${props.code}`
function login(){if(!taskId.value)sessionStorage.setItem(loginKey(),JSON.stringify({text:text.value,sha:props.page.publicationSha,expires:Date.now()+600000}));api.beginAuthorization(route.fullPath)}
watch([scope,taskId,()=>props.code,()=>props.page.publicationSha,()=>api.authorizationGeneration],async()=>{
  const ticket=++generation;void finishDownload(false);resultState.value=null;materials.value=[];if(awaiting.value)cancelRequest();receipt.value=null;intent.value=null;busy.value=false;text.value='';message.value=''
  if(!scope.value)return
  try {
    if(taskId.value){const r=await agentApi.get(`/tool-orders/${props.code}/${encodeURIComponent(taskId.value)}`);if(ticket===generation){receipt.value=r;message.value=`事项 ${r.taskId} · 本次约定 ${r.priceWen} 文`};return}
    const saved=JSON.parse(sessionStorage.getItem(pendingKey())||'null');if(saved){intent.value=saved;text.value=saved.text;materials.value=saved.attachments||[];message.value='已有一次提交，可用原请求核对；不会另建事项。';return}
    const loginDraft=JSON.parse(sessionStorage.getItem(loginKey())||'null');sessionStorage.removeItem(loginKey());if(loginDraft?.sha===props.page.publicationSha && loginDraft.expires>Date.now())text.value=loginDraft.text
  }catch{if(ticket===generation)message.value='无法读取当前账号的办理记录。'}
},{immediate:true,flush:'sync'})
onBeforeUnmount(()=>{generation++;void finishDownload(false);cancelRequest()})
async function confirm(){if(!scope.value || pageReturn.held.value || busy.value || taskId.value || !text.value.trim())return
  const ticket=generation,storage=pendingKey();busy.value=true
  try{const i=intent.value||{key:crypto.randomUUID(),sha:props.page.publicationSha,text:text.value,attachments:materials.value.map(({fileId,version})=>({fileId,version}))};sessionStorage.setItem(storage,JSON.stringify(i));intent.value=i
    const r=await agentApi.post(`/tool-orders/${props.code}${props.draft?'/draft':''}`,{[props.draft?'draftSha':'publicationSha']:i.sha,text:i.text,...(i.attachments?.length?{attachments:i.attachments}:{})},{headers:{'Idempotency-Key':i.key}})
    if(ticket!==generation)return
    if(r?.code!==props.code || !r.taskId || r.publicationSha!==i.sha)throw Error('invalid receipt')
    awaiting.value?.resolve({taskId:r.taskId});awaiting.value=null;await router.replace({path:route.path,query:{...Object.fromEntries(Object.entries(route.query).filter(([k])=>!['wechatImport','wechatFiles','wechatState'].includes(k))),taskId:r.taskId}});sessionStorage.removeItem(storage)
  }catch(e){if(ticket===generation){message.value='提交未确认，请核对上次提交。';if(['INVALID_TASK_INPUT','TASK_INPUT_UNAVAILABLE'].includes(e?.code)){sessionStorage.removeItem(storage);intent.value=null;message.value='所选资料版本不可用；未创建事项，请重新选择。'}if(e?.status===409 && ['TOOL_PUBLICATION_CHANGED','TOOL_DRAFT_CHANGED'].includes(e?.code)){sessionStorage.removeItem(storage);intent.value=null;message.value=props.draft?'草稿已变更，请刷新后核对办理内容和价格。':'发布版本已变更，请刷新并核对新价格。'}}}
  finally{if(ticket===generation)busy.value=false}
}
</script>
<style scoped>button{font:inherit;padding:.5em .9em}</style>
