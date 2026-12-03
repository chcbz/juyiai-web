<template>
  <section class="armory" aria-label="我的工具">
    <header><h2>我的工具</h2><p>在这里预览草稿，管理对外发布的版本。</p></header>
    <p v-if="note" role="status">{{ note }}</p>
    <article v-for="tool in items" :key="tool.code">
      <div class="card-head"><strong>{{ tool.title }}</strong><small :class="{live:tool.published}">{{ tool.published ? (tool.listed ? '首页可见' : '凭码访问') : '未发布' }}</small></div>
      <div class="actions"><button :disabled="busy" @click="inspect(tool,'preview')">预览</button>
        <button class="publish" :disabled="busy" @click="inspect(tool,'publish')">{{ tool.published ? '发布新版' : '发布' }}</button>
        <button v-if="tool.published" :disabled="busy" @click="inspect(tool,'withdraw')">下架</button>
        <button :disabled="busy" @click="choose(tool)">优化</button>
        <button v-if="tool.published" :disabled="busy" @click="download(tool)">下载小程序码</button></div>
      <section v-if="panel?.code===tool.code" class="detail">
        <h3>{{ panel.mode==='preview'?'草稿预览':panel.mode==='publish'?'确认发布':'确认下架' }}</h3>
        <template v-if="panel.mode!=='withdraw'">
          <strong>{{ panel.document.title }}</strong><p>{{ panel.document.description }}</p>
          <template v-if="panel.document.operation==='task'"><p>每次 {{ panel.document.priceWen }} 文 · {{ panel.document.delivery }}</p><label>{{ panel.document.inputLabel }}<textarea v-if="panel.mode==='preview'" placeholder="仅供预览，不会提交" /></label></template>
          <template v-else-if="panel.mode==='preview' && panel.document.operation!=='none'"><label>{{ panel.document.leftLabel }}<input v-model="left" type="number"></label><label>{{ panel.document.rightLabel }}<input v-model="right" type="number"></label><p>{{ evaluateTool(panel.document,left,right) }}</p></template>
        </template>
        <p v-if="panel.mode==='preview'">草稿仅自己可见，预览不会创建事项或扣费。</p>
        <label v-if="panel.mode==='publish'">发布范围<select v-model="listed"><option :value="true">公开展示在首页</option><option :value="false">仅凭链接或小程序码访问</option></select></label>
        <p v-if="panel.mode==='withdraw'">下架「{{ tool.title }}」后，原链接和小程序码将不能打开工具。草稿仍然保留。</p>
        <button v-if="panel.mode!=='preview'" :disabled="busy" @click="apply(tool)">{{ panel.mode==='publish'?'确认发布':'确认下架' }}</button>
        <button :disabled="busy" @click="panel=null">{{ panel.mode==='preview'?'关闭预览':'取消' }}</button>
      </section>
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
import { evaluateTool } from '../tools/madeTool.js'
const panel=ref(null),listed=ref(true),left=ref(''),right=ref('')
const props=defineProps({agents:{type:Array,required:true}})
const emit=defineEmits(['optimize'])
const own=computed(()=>props.agents.filter(a=>a.boundToMe && a.canOperate && !a.systemAgent))
const items=ref([]), next=ref(''), note=ref(''), failed=ref(false), busy=ref(false), selected=ref(''), agentId=ref('')
const ctrl=new AbortController(), options={needAuth:true,autoLoading:false,signal:ctrl.signal}
onBeforeUnmount(()=>ctrl.abort())
async function run(action){if(busy.value)return;busy.value=true;note.value='';try{await action()}catch(e){if(!ctrl.signal.aborted)note.value=e.message || '操作失败，请重试。'}finally{busy.value=false}}
function load(){return run(async()=>{failed.value=true;note.value='正在读取工具…';const page=await agentApi.get('/my-tools',{after:next.value},options);items.value.push(...page.items);next.value=page.next;failed.value=false;note.value=items.value.length?'':'还没有工具。先与安装了「工具制作」的好汉密议，制作第一个工具。'})}
onMounted(load)
function inspect(tool,mode){return run(async()=>{
  panel.value=null;selected.value=''; const d=await agentApi.get(`/my-tools/${encodeURIComponent(tool.code)}/draft`,{},options)
  if(ctrl.signal.aborted)return
  tool.published=d.published;tool.listed=d.listed;tool.title=d.document.title
  if(mode==='withdraw' && !d.published){note.value='该工具已经下架。';return}
  listed.value=d.published?d.listed:true;left.value='';right.value='';panel.value={...d,code:tool.code,mode}
})}
function apply(tool){return run(async()=>{
  const draft=panel.value;if(!draft || draft.code!==tool.code || !['publish','withdraw'].includes(draft.mode))return
  panel.value=null
  try {
    const result=await agentApi.post(`/my-tools/${encodeURIComponent(tool.code)}/${draft.mode}`,{revision:draft.revision,...(draft.mode==='publish'?{listed:listed.value}:{})},options)
    if(ctrl.signal.aborted)return
    tool.published=result.published;tool.listed=result.listed;note.value=result.published?'工具已发布。':'工具已下架，草稿已保留。'
  } catch(e){
    if(ctrl.signal.aborted)return
    const messages={TOOL_CHANGED_OR_UNAVAILABLE:'工具已变更，请重新预览最新草稿再操作。',EXECUTOR_NOT_PUBLIC:'承办好汉尚未开放对外服务。',PUBLISHED_SKILL_UNAVAILABLE:'承办技能不可用，请先在密议中调整。',FIXED_OFFER_UNAVAILABLE:'暂时不能确认固定费用，未发布。'}
    note.value=messages[e.code] || '操作未确认，请重新打开预览核对状态。'
  }
})}
function choose(tool){panel.value=null;selected.value=tool.code;agentId.value='';note.value=own.value.length?'':'暂无可选择的自家好汉。'}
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
.armory header{border-left:3px solid #97784f;padding-left:14px;margin-bottom:20px}.armory header p{margin:6px 0}.card-head,.actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.card-head{justify-content:space-between;margin-bottom:12px}.card-head strong{font-size:18px}.card-head small{background:#f0ece6;border-radius:16px;padding:4px 10px}.card-head .live{color:#255643;background:#e8f2ea}.armory button,.armory select{margin:0;min-height:42px}.armory .publish{background:#285446;color:white;border-color:#285446}.detail,.armory form{margin-top:14px;border-top:1px solid #e5ddd2;padding-top:14px}.detail h3{font-size:16px;margin:0 0 10px}.detail label{display:block;margin:10px 0}.detail :is(input,textarea,select){display:block;width:100%;box-sizing:border-box;max-width:100%;padding:8px;font:inherit}.detail button+button{margin-left:8px}.armory button:focus-visible{outline:2px solid #916738;outline-offset:2px}
</style>
