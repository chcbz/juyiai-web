<template>
  <aside v-if="!dismissed" class="activity-bar" aria-label="事项动态"><span role="status">{{ (!notice.terminal && notice.reply) || notice.label }}</span><small v-if="!notice.terminal" role="timer" aria-live="off">{{ elapsed }}</small></aside>
</template>
<script setup>
import {ref,watch} from 'vue'
const props=defineProps({notice:{type:Object,required:true}})
const dismissed=ref(false),elapsed=ref('0:00')
watch(()=>props.notice.terminal,(terminal,_,cleanup)=>{
  dismissed.value=false
  if(!terminal){
    const start=performance.now()
    const tick=()=>{const sec=Math.floor((performance.now()-start)/1000);elapsed.value=`${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`}
    tick();const clock=setInterval(tick,1000);cleanup(()=>clearInterval(clock))
  }
  if(terminal){const t=setTimeout(()=>dismissed.value=true,6000);cleanup(()=>clearTimeout(t))}
},{immediate:true})
</script>
<style scoped>
.activity-bar{box-sizing:border-box;width:100%;border-top:1px solid #d9e1dc;background:#fafbf9;color:#405449;padding:9px 12px calc(9px + env(safe-area-inset-bottom,0px));font:14px/1.45 system-ui,sans-serif;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px}
.activity-bar [role=timer]{font-size:12px;font-variant-numeric:tabular-nums;color:#52645d}
.activity-bar [role=status]{overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.activity-bar[hidden]{display:none}
</style>
