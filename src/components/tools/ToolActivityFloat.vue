<template>
  <aside v-if="!dismissed" class="tool-activity" aria-label="事项动态">
    <div role="status" aria-live="polite" aria-atomic="true"><strong>{{ notice.label }}</strong><p v-if="notice.reply">Agent：{{ notice.reply }}</p></div>
    <small v-if="!notice.terminal" aria-hidden="true">本页已等待 {{ elapsed }}</small>
  </aside>
</template>
<script setup>
import {computed,ref,watch} from 'vue'
const props=defineProps({notice:{type:Object,required:true}})
const dismissed=ref(false),start=Date.now(),now=ref(start)
const elapsed=computed(()=>{const s=Math.floor(Math.max(0,now.value-start)/1000);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`})
watch(()=>props.notice.terminal,(terminal,_,cleanup)=>{
  dismissed.value=false
  if(terminal){const t=setTimeout(()=>dismissed.value=true,6000);cleanup(()=>clearTimeout(t))}
  else {const t=setInterval(()=>now.value=Date.now(),1000);cleanup(()=>clearInterval(t))}
},{immediate:true})
</script>
<style scoped>
.tool-activity{position:fixed;z-index:4;inset-inline:12px;bottom:calc(10px + env(safe-area-inset-bottom,0px));margin-inline:auto;width:fit-content;max-width:min(30rem,calc(100% - 24px));box-sizing:border-box;pointer-events:none;border-radius:14px;padding:10px 15px;background:#203c39;color:#fff;box-shadow:0 3px 14px #10211f30;font-size:14px;line-height:1.4;overflow-wrap:anywhere}
.tool-activity p{margin:3px 0 0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.tool-activity small{color:#d6e6e0;font-variant-numeric:tabular-nums}
</style>
