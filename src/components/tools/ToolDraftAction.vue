<template>
  <details><summary>转为事项草稿</summary>
    <p>将下面的内容存入你自己的聚义工作台。不提交事项，也不扣费。</p><pre>{{ text }}</pre>
    <button v-if="scope" :disabled="busy || saved" @click="save">确认保存草稿</button>
    <RouterLink v-else :to="publicEntryTarget('/juyiting', $route.query)">进入工作台登录</RouterLink>
    <p role="status">{{ saved ? '已保存到工作台草稿。' : drafts.error.value }}</p>
  </details>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { useGlobalStore } from '../../stores/global.js'
import { useApiStore } from '../../stores/api.js'
import { createHydratedIdentityScope } from '../../utils/identityScope.js'
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
import { useHallDrafts } from '../../composables/juyiting/useHallDrafts.js'
const props=defineProps({ title:{type:String,required:true},text:{type:String,required:true} })
const global=useGlobalStore(), api=useApiStore(), scope=computed(()=>createHydratedIdentityScope(global.user,api.oauthClientId))
const drafts=useHallDrafts({identityScope:scope,identityEpoch:()=>api.authorizationGeneration})
const busy=ref(false), saved=ref(false)
watch([scope,()=>api.authorizationGeneration,()=>props.text],()=>{saved.value=false})
async function save(){
  if(!scope.value || busy.value || saved.value)return
  const text=props.text;busy.value=true
  try { const result=await drafts.create({kind:'TASK_CREATE', title:props.title,instruction:text});saved.value=Boolean(result)&&text===props.text }
  finally{busy.value=false}
}
</script>
<style scoped>pre{white-space:pre-wrap;overflow-wrap:anywhere}button,summary{cursor:pointer}</style>
