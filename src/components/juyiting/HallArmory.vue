<template>
  <section class="armory" aria-label="我的工具">
    <h2>我的工具</h2><p>在密议中制作的工具，都可以在这里继续打磨。</p>
    <p v-if="note" role="status">{{ note }}</p>
    <article v-for="tool in items" :key="tool.code">
      <strong>{{ tool.title }}</strong><small>{{ tool.published ? (tool.listed ? '首页可见' : '凭码访问') : '未发布' }}</small>
      <div><button :disabled="busy" @click="choose(tool)">优化</button>
        <button v-if="tool.published" :disabled="busy" @click="download(tool)">下载小程序码</button></div>
      <form v-if="selected === tool.code" @submit.prevent="discuss(tool)">
        <label>选择好汉 <select v-model="agentId"><option value="">请选择</option><option v-for="a in own" :key="a.agentId" :value="a.agentId">{{ a.name || a.personaName || a.agentId }}</option></select></label>
        <button :disabled="busy || !agentId">进入密议</button><small>好汉需已安装「工具制作」技能。</small>
      </form>
    </article>
    <button v-if="next || failed" :disabled="busy" @click="load">{{ failed ? '重试读取' : '查看更多' }}</button>
  </section>
</template>
<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { agentApi } from '../../composables/useHttp.js'
import { saveOutputBlob } from '../../utils/outputDownload.js'
const props=defineProps({agents:{type:Array,required:true}})
const emit=defineEmits(['optimize'])
const own=computed(()=>props.agents.filter(a=>a.boundToMe && a.canOperate && !a.systemAgent))
const items=ref([]), next=ref(''), note=ref(''), failed=ref(false), busy=ref(false), selected=ref(''), agentId=ref('')
const ctrl=new AbortController(), options={needAuth:true,autoLoading:false,signal:ctrl.signal}
onBeforeUnmount(()=>ctrl.abort())
async function run(action){if(busy.value)return;busy.value=true;note.value='';try{await action()}catch(e){if(!ctrl.signal.aborted)note.value=e.message || '操作失败，请重试。'}finally{busy.value=false}}
function load(){return run(async()=>{failed.value=true;note.value='正在读取工具…';const page=await agentApi.get('/my-tools',{after:next.value},options);items.value.push(...page.items);next.value=page.next;failed.value=false;note.value=items.value.length?'':'还没有工具。先与安装了「工具制作」的好汉密议，制作第一个工具。'})}
onMounted(load)
function choose(tool){selected.value=tool.code;agentId.value='';note.value=own.value.length?'':'暂无可选择的自家好汉。'}
function discuss(tool){return run(async()=>{const id=agentId.value;const profile=await agentApi.get(`/${encodeURIComponent(id)}/profile-capabilities`,{},options);if(ctrl.signal.aborted || id!==agentId.value || !own.value.some(a=>a.agentId===id))return;
  if(profile.agentId!==id || profile.skills?.status!=='AVAILABLE'){note.value='暂时无法确认技能，请稍后再试。';return}
  if(!profile.skills.items.some(s=>s.skillKey==='tool-maker' && s.installationVerified)){note.value='这位好汉尚未验证安装「工具制作」，请先安装或选择其他好汉。';return}
  emit('optimize',{mode:'PRIVATE',taskId:null,targetAgentId:id,instruction:`请使用「工具制作」读取我名下工具 ${tool.code} 的最新草稿，和我讨论如何优化。未经我确认不要发布。`})})}
function download(tool){return run(async()=>{const image=await agentApi.get(`/my-tools/${encodeURIComponent(tool.code)}/wxacode`,{},options);if(ctrl.signal.aborted)return;
  if(image.code!==tool.code || !['image/png','image/jpeg'].includes(image.mime) || !image.base64)throw Error('未取得有效小程序码。');
  const blob=new Blob([Uint8Array.from(atob(image.base64),c=>c.charCodeAt(0))],{type:image.mime});await saveOutputBlob({blob,item:{name:`${tool.title}-小程序码.${image.mime==='image/png'?'png':'jpg'}`},signal:ctrl.signal});note.value='已发起保存，请在设备上确认。'})}
</script>
<style scoped>
.armory{max-width:720px;margin:auto;padding:16px;color:#28342e}.armory h2{margin:0;font-size:21px}.armory p,.armory small{color:#58665c}.armory article{background:#fffefa;border:1px solid #dddcd4;border-radius:12px;padding:16px;margin:12px 0;overflow-wrap:anywhere}.armory article>small{display:block;margin:4px 0 12px}.armory button,.armory select{padding:8px 12px;margin:3px;border:1px solid #d4c8bf;border-radius:8px;background:#fff;color:#813d2d}.armory form{margin-top:10px}.armory form small{display:block}.armory button:disabled{opacity:.5}
</style>
