<template>
  <section aria-label="办理工具事项">
    <p class="tool-meta"><strong>每次 {{ page.priceWen }} 文</strong><span>{{ page.delivery }}</span></p>
    <template v-if="!taskId"><label class="tool-field">{{ page.inputLabel }}<textarea v-model="text" maxlength="4000" :readonly="busy || !!intent" /></label>
      <button class="tool-primary" v-if="!scope" @click="login">登录后办理</button>
      <button class="tool-primary" v-else :disabled="busy || !text.trim()" @click="confirm">{{ intent ? '核对上次提交' : `确认按 ${page.priceWen} 文办理` }}</button>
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
    <TaskToolResults v-if="owned" :key="JSON.stringify([scope,taskId,api.authorizationGeneration])" :identity="scope" :task-id="taskId" :generation="api.authorizationGeneration" :review="review" />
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
import TaskToolResults from './TaskToolResults.vue'
import OutputList from '../outputs/OutputList.vue'
const props=defineProps({code:{type:String,required:true},page:{type:Object,required:true},draft:Boolean})
const api=useApiStore(), global=useGlobalStore(), route=useRoute(),router=useRouter()
const scope=computed(()=>createHydratedIdentityScope(global.user,api.oauthClientId)), taskId=computed(()=>typeof route.query.taskId==='string'?route.query.taskId:'')
const text=ref(''),receipt=ref(null),intent=ref(null),busy=ref(false),message=ref('');let generation=0
const owned=computed(()=>Boolean(scope.value && receipt.value?.taskId && receipt.value.taskId===taskId.value))
const review=useHallDeliveryReview({taskId,identityScope:scope,authorizationGeneration:()=>api.authorizationGeneration,enabled:owned})
const util=useUtilStore()
watch(()=>api.authorizationGeneration,(_,__,cleanup)=>{if(scope.value || !util.getLocalStorage('api_token'))return;const c=new AbortController();cleanup(()=>c.abort());void api.getUserInfo({signal:c.signal}).catch(()=>{})},{immediate:true})
const pendingKey=()=>JSON.stringify([props.draft?'tool-draft-pending':'tool-pending',scope.value,props.code]);const loginKey=()=>`${props.draft?'tool-draft-login':'tool-login'}:${props.code}`
function login(){if(!taskId.value)sessionStorage.setItem(loginKey(),JSON.stringify({text:text.value,sha:props.page.publicationSha,expires:Date.now()+600000}));api.beginAuthorization(route.fullPath)}
watch([scope,taskId,()=>props.code,()=>props.page.publicationSha,()=>api.authorizationGeneration],async()=>{
  const ticket=++generation;receipt.value=null;intent.value=null;busy.value=false;text.value='';message.value=''
  if(!scope.value)return
  try {
    if(taskId.value){const r=await agentApi.get(`/tool-orders/${props.code}/${encodeURIComponent(taskId.value)}`);if(ticket===generation){receipt.value=r;message.value=`事项 ${r.taskId} · 本次约定 ${r.priceWen} 文`};return}
    const saved=JSON.parse(sessionStorage.getItem(pendingKey())||'null');if(saved){intent.value=saved;text.value=saved.text;message.value='已有一次提交，可用原请求核对；不会另建事项。';return}
    const loginDraft=JSON.parse(sessionStorage.getItem(loginKey())||'null');sessionStorage.removeItem(loginKey());if(loginDraft?.sha===props.page.publicationSha && loginDraft.expires>Date.now())text.value=loginDraft.text
  }catch{if(ticket===generation)message.value='无法读取当前账号的办理记录。'}
},{immediate:true,flush:'sync'})
onBeforeUnmount(()=>{generation++})
async function confirm(){if(!scope.value || busy.value || taskId.value || !text.value.trim())return
  const ticket=generation,storage=pendingKey();busy.value=true
  try{const i=intent.value||{key:crypto.randomUUID(),sha:props.page.publicationSha,text:text.value};sessionStorage.setItem(storage,JSON.stringify(i));intent.value=i
    const r=await agentApi.post(`/tool-orders/${props.code}${props.draft?'/draft':''}`,{[props.draft?'draftSha':'publicationSha']:i.sha,text:i.text},{headers:{'Idempotency-Key':i.key}})
    if(ticket!==generation)return
    if(r?.code!==props.code || !r.taskId || r.publicationSha!==i.sha)throw Error('invalid receipt')
    await router.replace({path:route.path,query:{...route.query,taskId:r.taskId}});sessionStorage.removeItem(storage)
  }catch(e){if(ticket===generation){message.value='提交未确认，请核对上次提交。';if(e?.status===409 && ['TOOL_PUBLICATION_CHANGED','TOOL_DRAFT_CHANGED'].includes(e?.code)){sessionStorage.removeItem(storage);intent.value=null;message.value=props.draft?'草稿已变更，请刷新后核对办理内容和价格。':'发布版本已变更，请刷新并核对新价格。'}}}
  finally{if(ticket===generation)busy.value=false}
}
</script>
<style scoped>button{font:inherit;padding:.5em .9em}</style>
