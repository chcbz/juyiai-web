<template>
  <section aria-label="本次制作成果">
    <button type="button" @click="refresh">刷新制作成果</button>
    <p v-if="error || source.error.value || source.catalog.error.value" role="alert">{{ error || source.error.value || source.catalog.error.value }}</p>
    <BountyExecutionOutputs v-if="conversation" files-only :enabled="true" :conversation-id="conversation" :identity-key="identity" :task-id="taskId" :catalog="source.catalog.entries.value" :task-completed="review.context.value?.taskState==='COMPLETED'" :review-busy="selection.busy.value" @catalog-refresh-needed="refresh" @outputs-change="items=$event" @accept-output="selection.show" />
    <section v-if="selection.open.value"><p>确认验收以下成果并完成本事项？</p><p v-for="x in selection.selected.value" :key="x.outputId">{{ x.title }} · {{ x.sha256.slice(0,12) }}</p>
      <button :disabled="selection.busy.value" @click="selection.confirm()">确认验收所选成果</button><button :disabled="selection.busy.value" @click="selection.close()">返回</button></section>
    <p role="status">{{ selection.message.value }}</p>
  </section>
</template>
<script setup>
import {computed,onBeforeUnmount,ref,watch} from 'vue'
import {createApi,agentApi} from '../../composables/useHttp.js'
import BountyExecutionOutputs from '../juyiting/BountyExecutionOutputs.vue'
import {useHallBountyAcceptance} from '../../composables/juyiting/useHallBountyAcceptance.js'
import {useHallSelectedOutputReview} from '../../composables/juyiting/useHallSelectedOutputReview.js'
const props=defineProps({taskId:String,identity:String,generation:Number,review:Object});const api=createApi('/chat'),items=ref([]),error=ref('');let epoch=0,timer,request=0
const source=useHallBountyAcceptance({api,taskId:()=>props.taskId,identityKey:()=>props.identity});const conversation=computed(()=>source.scope.value?.conversationId||'')
const selection=useHallSelectedOutputReview({api:agentApi,review:props.review,taskId:()=>props.taskId,conversationId:conversation,identityKey:()=>props.identity,authorizationGeneration:()=>props.generation,candidates:items})
async function refresh(){if(!conversation.value){await source.refresh();return}const ticket=epoch,n=++request;try{const x=await api.get(`/conversations/${encodeURIComponent(conversation.value)}/requests`,{},{autoLoading:false,needAuth:true});if(ticket!==epoch||n!==request)return;source.catalog.adoptPage(x);error.value=''}catch{if(ticket===epoch && n===request)error.value='暂未读到制作成果，请刷新重试。'}}
watch(conversation,()=>{epoch++;clearInterval(timer);items.value=[];error.value='';if(conversation.value)void refresh();timer=setInterval(()=>{if(!document.hidden && !items.value.length)void refresh()},12000)},{immediate:true,flush:'sync'});onBeforeUnmount(()=>{epoch++;clearInterval(timer)})
</script>
