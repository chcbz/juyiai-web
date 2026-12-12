<template>
  <section class="armory" aria-label="我的工具">
    <header><h2>我的工具</h2><p>在这里预览草稿，管理对外发布的版本。</p></header>
    <details>
      <summary>从模板制作新工具</summary>
      <p>先在密议中让「工具制作」创建新的事项草稿，确认承办好汉和技能。再回到草稿的「基本信息」应用模板、预览并发布。</p>
      <form v-for="tpl in taskTemplates" :key="tpl.title" @submit.prevent="discuss(null,tpl)">
        <strong>{{ tpl.title }}</strong><p>{{ tpl.description }}</p>
        <label>制作好汉 <select v-model="makerId"><option value="">请选择</option><option v-for="a in own" :key="a.agentId" :value="a.agentId">{{ a.name || a.personaName || a.agentId }}</option></select></label>
        <button :disabled="busy || !makerId">进入制作密议</button>
      </form>
    </details>
    <p v-if="note" role="status">{{ note }}</p>
    <article v-for="tool in items" :key="tool.code">
      <div class="card-head"><strong>{{ tool.title }}</strong><small :class="{live:tool.published}">{{ tool.published ? (tool.listed ? '首页可见' : '凭码访问') : '未发布' }}</small></div>
      <div class="actions">
        <button :disabled="busy" @click="inspect(tool,'basics')">基本信息</button>
        <button :disabled="busy" @click="choose(tool)">功能优化</button>
        <button :disabled="busy" @click="$router.push(publicEntryTarget(`/quick-tools/${encodeURIComponent(tool.code)}/draft`, $route.query))">预览</button>
        <button class="publish" :class="{ changed: tool.changed }" :aria-label="tool.changed ? '发布，有未发布的改动' : '发布'" :title="tool.changed ? '有未发布的改动' : undefined" :disabled="busy" @click="inspect(tool,'publish')">发布</button>
        <button v-if="tool.published" :disabled="busy" @click="inspect(tool,'withdraw')">下架</button>
        <button v-if="tool.published" :disabled="busy" @click="download(tool)">小程序码</button>
        <button v-if="tool.published" :disabled="busy" @click="share(tool)">分享图</button>
        <button v-if="!tool.published" :disabled="busy" @click="inspect(tool,'delete')">删除</button></div>
      <section v-if="panel?.code===tool.code && panel.mode==='basics'" class="detail">
        <h3>基本信息</h3><p>仅保存到草稿，发布后才对外生效。</p>
        <details v-if="panel.document.operation==='task'">
          <summary>应用事项工具模板</summary>
          <p>保留当前承办好汉和技能，替换其他表单内容。请确认承办能力匹配，再保存草稿、预览和发布。</p>
          <button v-for="tpl in taskTemplates" :key="tpl.title" :disabled="busy || panel.stale" @click="panel.rows=templateRows(tpl,panel.rows)">{{ tpl.title }}</button>
        </details>
        <label v-for="row in panel.rows" :key="row.key">{{ labels.get(row.key) || row.key }}
          <input v-if="row.type==='number'" v-model="row.value" :name="row.key" type="number" step="any" :disabled="busy">
          <input v-else-if="row.type==='boolean'" v-model="row.value" :name="row.key" type="checkbox" :disabled="busy">
          <textarea v-else v-model="row.value" :name="row.key" :rows="row.type==='json'?4:2" :disabled="busy" />
        </label>
        <p v-if="!readForm(panel.rows)" role="alert">请检查数值和 JSON 格式。</p>
        <button :disabled="busy || panel.stale || !editedDocument" @click="saveBasics(tool)">保存草稿</button>
        <button v-if="panel.stale" :disabled="busy" @click="inspect(tool,'basics')">重新读取</button>
        <button :disabled="busy" @click="panel=null">取消</button>
      </section>
      <section v-else-if="panel?.code===tool.code" class="detail">
        <h3>{{ actionLabel[panel.mode] }}</h3>
        <template v-if="panel.mode==='publish'">
          <strong>{{ panel.document.title }}</strong><p>{{ panel.document.description }}</p>
          <template v-if="panel.document.operation==='task'"><p>每次 {{ panel.document.priceWen }} 文 · {{ panel.document.delivery }}</p></template>
        </template>
        <p v-if="panel.document.schedulePersona && panel.mode==='publish'">密议角色：{{ panel.document.schedulePersona }}。公开展示后，同一租户和客户端下绑定该角色的用户可在密议打开；仅凭码时只在自己的密议展示。</p>
        <label v-if="panel.mode==='publish'">发布范围<select v-model="listed"><option :value="true">公开展示在首页</option><option :value="false">仅凭链接或小程序码访问</option></select></label>
        <p v-if="panel.mode==='delete'">删除「{{ tool.title }}」后无法恢复，已创建的事项不受影响。</p>
        <p v-if="panel.mode==='withdraw'">下架「{{ tool.title }}」后，原链接和小程序码将不能打开工具。草稿仍然保留。</p>
        <button :disabled="busy" @click="apply(tool)">{{ actionLabel[panel.mode] }}</button>
        <button :disabled="busy" @click="panel=null">取消</button>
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
import { labels, draftRows, readForm, taskTemplates, templateRows } from '../tools/draftFields.js'
import { agentApi } from '../../composables/useHttp.js'
import { saveOutputBlob } from '../../utils/outputDownload.js'
import { renderToolShareImage } from '../../utils/toolShareImage.js'
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
const actionLabel={publish:'确认发布',withdraw:'确认下架',delete:'确认删除'}
const panel=ref(null),listed=ref(true),makerId=ref('')
const editedDocument=computed(()=>{
  const p=panel.value;if(p?.mode!=='basics')return null
  const doc=readForm(p.rows)
  return doc && JSON.stringify(doc)!==JSON.stringify(p.document) ? doc : null
})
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
  tool.changed=d.changed;tool.published=d.published;tool.listed=d.listed;tool.title=d.document.title
  if(mode==='delete' && d.published){note.value='工具已发布，请先下架再删除。';return}
  if(mode==='withdraw' && !d.published){note.value='该工具已经下架。';return}
  listed.value=d.published?d.listed:true;panel.value={...d,code:tool.code,mode,rows:draftRows(d.document)}
})}
function saveBasics(tool){return run(async()=>{
  const d=panel.value;if(d?.mode!=='basics' || d.code!==tool.code || d.stale)return
  const document=editedDocument.value;if(!document)return
  try{const result=await agentApi.post(`/my-tools/${encodeURIComponent(tool.code)}/draft`,{revision:d.revision,document},options)
    if(ctrl.signal.aborted)return
    tool.title=document.title;tool.changed=result.changed;panel.value=null;note.value='基本信息已保存到草稿。'
  }catch(e){if(e.status!==409)throw e;d.stale=true;note.value='草稿已变更，本次未保存。请复制要保留的内容，再重新读取。'}
})}
function apply(tool){return run(async()=>{
  const draft=panel.value;if(!draft || draft.code!==tool.code || !['publish','withdraw','delete'].includes(draft.mode))return
  panel.value=null
  try {
    const result=await agentApi.post(`/my-tools/${encodeURIComponent(tool.code)}/${draft.mode}`,{revision:draft.revision,...(draft.mode==='publish'?{listed:listed.value}:{})},options)
    if(ctrl.signal.aborted)return
    if(draft.mode==='delete'){
      if(result.deleted!==true){note.value='删除未确认，请重新读取工具列表。';return}
      items.value=items.value.filter(item=>item.code!==tool.code);note.value='工具已删除。';return
    }
    tool.changed=false;tool.published=result.published;tool.listed=result.listed;note.value=result.published?'工具已发布。':'工具已下架，草稿已保留。'
  } catch(e){
    if(ctrl.signal.aborted)return
    const messages={TOOL_CHANGED_OR_UNAVAILABLE:'工具已变更，请重新预览最新草稿再操作。',EXECUTOR_NOT_PUBLIC:'承办好汉尚未开放对外服务。',PUBLISHED_SKILL_UNAVAILABLE:'承办技能不可用，请先在密议中调整。',FIXED_OFFER_UNAVAILABLE:'暂时不能确认固定费用，未发布。'}
    if(e.code==='TOOL_CHANGED_OR_UNAVAILABLE'){const fresh=await agentApi.get(`/my-tools/${encodeURIComponent(tool.code)}/draft`,{},options);if(ctrl.signal.aborted)return;Object.assign(tool,{changed:fresh.changed,published:fresh.published,listed:fresh.listed,title:fresh.document.title})}
    note.value=messages[e.code] || '操作未确认，请重新打开预览核对状态。'
  }
})}
function choose(tool){panel.value=null;selected.value=tool.code;agentId.value='';note.value=own.value.length?'':'暂无可选择的自家好汉。'}
function discuss(tool,tpl){return run(async()=>{const selection=tpl?makerId:agentId;const id=selection.value;const profile=await agentApi.get(`/${encodeURIComponent(id)}/profile-capabilities`,{},options);if(ctrl.signal.aborted || id!==selection.value || !own.value.some(a=>a.agentId===id))return;
  if(profile.agentId!==id || profile.skills?.status!=='AVAILABLE'){note.value='暂时无法确认技能，请稍后再试。';return}
  if(!profile.skills.items.some(s=>s.skillKey==='tool-maker' && s.installationVerified)){note.value='这位好汉尚未验证安装「工具制作」，请先安装或选择其他好汉。';return}
  emit('optimize',{mode:'PRIVATE',taskId:null,targetAgentId:id,instruction:tpl?`请使用「工具制作」为兵工坊的「${tpl.title}」模板新建一个事项工具草稿。交付要求：${tpl.delivery}。请先和我确认真实承办好汉和技能，${tpl.priceWen} 文，${tpl.outputMimeType}，自动验收。只新建草稿，不覆盖旧工具、不发布。我会在基本信息中应用模板。`:`请使用「工具制作」读取我名下工具 ${tool.code} 的最新草稿，和我讨论如何优化。未经我确认不要发布。`})})}
async function loadWxacode(code, transparent = false) {
  const image = await agentApi.get(`/my-tools/${encodeURIComponent(code)}/wxacode`, transparent ? { transparent: true } : {}, options)
  if (image.code !== code || !(transparent ? image.mime === 'image/png' : ['image/png', 'image/jpeg'].includes(image.mime)) || !image.base64) {
    throw new Error('未取得有效小程序码。')
  }
  try {
    return new Blob([Uint8Array.from(atob(image.base64), c => c.charCodeAt(0))], { type: image.mime })
  } catch {
    throw new Error('小程序码数据无效，请重试。')
  }
}
async function saveImage(blob, name) {
  await saveOutputBlob({ blob, item: { name }, signal: ctrl.signal })
  if (!ctrl.signal.aborted) note.value = '已发起保存，请在设备上确认。'
}
function download(tool) {
  return run(async () => {
    const blob = await loadWxacode(tool.code)
    await saveImage(blob, `${tool.title}-小程序码.${blob.type === 'image/png' ? 'png' : 'jpg'}`)
  })
}
function share(tool) {
  return run(async () => {
    const [codeBlob, published] = await Promise.all([
      loadWxacode(tool.code, true),
      agentApi.get(`/public-tools/${encodeURIComponent(tool.code)}`, {}, { ...options, needAuth: false }),
    ])
    if (ctrl.signal.aborted) return
    if (typeof published?.title !== 'string' || !published.title.trim()) throw new Error('未取得已发布的工具名称。')
    const { title } = published
    const description = typeof published.description === 'string' ? published.description : ''
    const png = await renderToolShareImage({ codeBlob, title, description, signal: ctrl.signal })
    await saveImage(png, `${title}-分享图.png`)
  })
}
</script>
<style scoped>
.armory {
  flex: 1 1 auto;
  width: 100%;
  max-width: 720px;
  min-height: 0;
  box-sizing: border-box;
  margin: 0 auto;
  padding: 16px;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  color: #28342e;
}
.armory h2{margin:0;font-size:21px}.armory p,.armory small{color:#58665c}.armory article{background:#fffefa;border:1px solid #dddcd4;border-radius:12px;padding:16px;margin:12px 0;overflow-wrap:anywhere}.armory article>small{display:block;margin:4px 0 12px}.armory button,.armory select{padding:8px 12px;margin:3px;border:1px solid #d4c8bf;border-radius:8px;background:#fff;color:#813d2d}.armory form{margin-top:10px}.armory form small{display:block}.armory button:disabled{opacity:.5}
.armory header{border-left:3px solid #97784f;padding-left:14px;margin-bottom:20px}.armory header p{margin:6px 0}.card-head,.actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.card-head{justify-content:space-between;margin-bottom:12px}.card-head strong{font-size:18px}.card-head small{background:#f0ece6;border-radius:16px;padding:4px 10px}.card-head .live{color:#255643;background:#e8f2ea}.armory button,.armory select{margin:0;min-height:42px}.armory .publish{background:#285446;color:white;border-color:#285446}.detail,.armory form{margin-top:14px;border-top:1px solid #e5ddd2;padding-top:14px}.detail h3{font-size:16px;margin:0 0 10px}.detail label{display:block;margin:10px 0}.detail :is(input,textarea,select){display:block;width:100%;box-sizing:border-box;max-width:100%;padding:8px;font:inherit}.detail button+button{margin-left:8px}.armory button:focus-visible{outline:2px solid #916738;outline-offset:2px}
.publish.changed{position:relative}.publish.changed::after{content:"";position:absolute;right:-3px;top:-3px;width:9px;height:9px;background:#bc342f;border:2px solid #fffefa;border-radius:50%;box-sizing:content-box}
</style>
