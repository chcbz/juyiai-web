<template>
  <section ref="scrollBox" class="armory" aria-label="我的工具">
    <header>
      <h2>我的工具</h2>
      <button v-if="!idea" class="hall-tool" aria-label="新建工具草稿" title="新建工具草稿" :disabled="busy" @click="startIdea()">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 12h14M12 5v14" /></svg>
      </button>
      <p>先存下想法，随时找好汉一起做。</p>
    </header>
    <div v-if="!idea && (items.length > 5 || next || filtering || expanded)" class="finder">
      <input v-model="query" type="search" aria-label="搜索工具" placeholder="搜索名称或简介" :disabled="busy || !!panel">
      <select v-model="status" aria-label="筛选工具状态" :disabled="busy || !!panel">
        <option value="all">全部状态</option><option value="idea">待完善</option>
        <option value="draft">未发布</option><option value="live">已发布</option><option value="changed">有改动</option>
      </select>
      <small role="status">{{ resultText }}</small>
      <button v-if="filtering" :disabled="busy || !!panel" @click="resetFilters">清空筛选</button>
    </div>
    <form v-if="idea" class="detail idea" @submit.prevent="saveIdea">
      <h3>{{ idea.code ? '编辑想法' : '你想做个什么工具？' }}</h3>
      <label>工具名称<input ref="titleInput" v-model="idea.title" required maxlength="80" name="title" :disabled="busy" placeholder="例如：聚餐分账助手"></label>
      <label>想让它做什么？（选填）<textarea v-model="idea.description" name="description" maxlength="1200" rows="4" :disabled="busy" placeholder="例如：输入账单总额和人数，算出每人该付多少钱。" /></label>
      <div class="actions">
        <button class="primary" :disabled="busy || !idea.title.trim() || idea.stale">保存草稿</button>
        <button type="button" :disabled="busy" @click="idea=null; note=''">取消</button>
      </div>
      <small>不用先选好汉，草稿不会公开。</small>
    </form>
    <p v-if="note" role="status">{{ note }}</p>
    <template v-if="!idea">
      <article v-for="tool in visible" :key="tool.code">
        <div class="card-head"><strong>{{ tool.title }}</strong><small :class="{live:tool.published}">{{ tool.published ? (tool.listed ? '首页可见' : '凭码访问') : tool.operation==='idea' ? '待完善' : '未发布' }}</small></div>
        <p v-if="tool.operation==='idea'" class="snippet">{{ tool.description || '还没想好细节？让好汉问你几个问题。' }}</p>
        <div class="actions">
          <template v-if="tool.operation==='idea'">
            <button class="primary" :disabled="busy" @click="choose(tool)">密议完善</button>
            <button :disabled="busy" @click="inspect(tool,'idea')">编辑想法</button>
          </template>
          <template v-else>
          <button :class="{ primary: tool.published && !tool.changed }" :disabled="busy" @click="choose(tool)">功能优化</button>
          <button :class="{ primary: !tool.published }" :disabled="busy" @click="$router.push(publicEntryTarget(`/quick-tools/${encodeURIComponent(tool.code)}/draft`, $route.query))">预览</button>
          <button v-if="!tool.published || tool.changed" class="publish" :class="{ changed: tool.published && tool.changed, primary: tool.published }" :disabled="busy" @click="inspect(tool,'publish')">{{ tool.published ? '发布更新' : '发布' }}</button>
          <details class="more">
            <summary>更多</summary>
            <button v-if="tool.published && !tool.changed" :disabled="busy" @click="inspect(tool,'publish')">发布范围</button>
            <button :disabled="busy" @click="inspect(tool,'basics')">基本信息</button>
            <button v-if="tool.published" :disabled="busy" @click="download(tool)">小程序码</button>
            <button v-if="tool.published" :disabled="busy" @click="share(tool)">分享图</button>
            <button v-if="tool.published" :disabled="busy" @click="inspect(tool,'withdraw')">下架</button>
            <button v-else :disabled="busy" @click="inspect(tool,'delete')">删除</button>
          </details>
          </template>
          <button v-if="tool.operation==='idea' && !tool.published" :disabled="busy" @click="inspect(tool,'delete')">删除</button></div>
        <section v-if="panel?.code===tool.code && panel.mode==='basics'" class="detail">
          <h3>基本信息</h3><p>仅保存到草稿，发布后才对外生效。</p>
          <label v-for="row in panel.rows.filter(isBasic)" :key="row.key">{{ labels.get(row.key) }}
            <textarea v-model="row.value" :name="row.key" rows="2" :disabled="busy" />
          </label>
          <details v-if="panel.canSchedule || panel.rows.some(row=>!isBasic(row))" class="advanced">
          <summary>高级设置{{ panel.role ? ' · 已选定时角色' : '' }}</summary>
          <template v-if="panel.canSchedule">
            <label>定时办理角色
              <select v-model="panel.role" :disabled="busy" name="executionMode">
                <option value="">不开启定时办理</option>
                <option v-if="panel.role && !roles.has(panel.role)" :value="panel.role">{{ panel.role }}</option>
                <option v-for="[role, name] in roles" :key="role" :value="role">{{ name }}</option>
              </select>
            </label>
            <small>不影响立即使用。发布后由使用者另行设置计划。</small>
            <small v-if="!roles.size && !panel.role">绑定好汉后可选择定时任务角色。</small>
            <small v-else-if="panel.role">用户需绑定该角色。每期只提供一条文字和时间范围，不会携带附件或页面操作。</small>
            <label v-if="needsConfirmation"><input type="checkbox" v-model="panel.confirmText" :disabled="busy">确认无需附件或人工操作即可定时办理</label>
          </template>
          <label v-for="row in panel.rows.filter(row=>!isBasic(row))" :key="row.key">{{ labels.get(row.key) || row.key }}
            <input v-if="row.type==='number'" v-model="row.value" :name="row.key" type="number" step="any" :disabled="busy">
            <input v-else-if="row.type==='boolean'" v-model="row.value" :name="row.key" type="checkbox" :disabled="busy">
            <textarea v-else v-model="row.value" :name="row.key" :rows="row.type==='json'?4:2" :disabled="busy" />
          </label>
          </details>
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
          <p v-if="panel.document.schedulePersona && panel.mode==='publish'">{{ dualTask(panel.document) ? '立即或定时执行' : '仅定时执行' }} · 定时任务角色：{{ panel.document.schedulePersona }}。发布后，已绑定对应好汉的用户可在工具页设置定时任务。</p>
          <label v-if="panel.mode==='publish'">发布范围<select v-model="listed"><option :value="true">公开展示在首页</option><option :value="false">仅凭链接或小程序码访问</option></select></label>
          <p v-if="panel.mode==='delete'">删除「{{ tool.title }}」后无法恢复，已创建的事项不受影响。</p>
          <p v-if="panel.mode==='withdraw'">下架「{{ tool.title }}」后，原链接和小程序码将不能打开工具。草稿仍然保留。</p>
          <button :disabled="busy" @click="apply(tool)">{{ actionLabel[panel.mode] }}</button>
          <button :disabled="busy" @click="panel=null">取消</button>
        </section>
        <p v-if="selected === tool.code && makerNote" role="status">{{ makerNote }}</p>
      </article>
      <p v-if="failed" role="alert">读取工具失败，结果可能不完整。</p>
      <p v-if="loading" role="status">正在读取工具…</p>
      <button v-else-if="failed" :disabled="busy || !!panel" @click="load">重试读取</button>
      <template v-else-if="hasMore">
        <div v-if="autoPage" ref="listEnd" class="list-end" aria-hidden="true" />
        <button v-else :disabled="busy || !!panel" @click="showMore">查看更多</button>
      </template>
    </template>
    <dialog v-if="standalone" @keydown.stop ref="picker" aria-label="选择密议好汉">
      <h3>选择密议好汉</h3>
      <button v-for="a in makers" :key="a.agentId" @click="pickStandalone(a.agentId)">{{ a.name || a.personaName || a.agentId }}</button>
      <button @click="picker.close()">取消</button>
    </dialog>
  </section>
</template>
<script setup>
import { findToolMakers, makerInstruction } from '../tools/armoryIdeas.js'
import { validCode, allowsScheduleChoice, dualTask } from '../tools/madeTool.js'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { labels, draftRows, readForm } from '../tools/draftFields.js'
import { agentApi } from '../../composables/useHttp.js'
import { saveOutputBlob } from '../../utils/outputDownload.js'
import { renderToolShareImage } from '../../utils/toolShareImage.js'
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
const actionLabel={publish:'确认发布',withdraw:'确认下架',delete:'确认删除'}
const panel=ref(null),listed=ref(true),idea=ref(null),titleInput=ref(null)
const isBasic = row => ['title','description'].includes(row.key)
const needsConfirmation = computed(() => {
  const p = panel.value
  return p?.canSchedule && p.role && p.role !== p.document.schedulePersona
})
const editedDocument=computed(()=>{
  const p=panel.value;if(p?.mode!=='basics')return null
  const doc=readForm(p.rows)
  if (p.canSchedule && p.role === (p.document.schedulePersona || '') &&
      JSON.stringify(p.rows) === JSON.stringify(scheduleRows(p.document, true))) return null
  if (p.canSchedule && p.role) {
    if (!allowsScheduleChoice(doc) || (needsConfirmation.value && (!p.confirmText || !roles.value.has(p.role)))) return null
    doc.schedulePersona = p.role
    doc.executionModes = ['immediate', 'scheduled']
  }
  return doc && JSON.stringify(doc)!==JSON.stringify(p.document) ? doc : null
})
const props=defineProps({standalone:Boolean,recentMaker:Function,agents:{type:Array,required:true}})
const emit=defineEmits(['optimize'])
const own=computed(()=>props.agents.filter(a=>a.boundToMe && a.canOperate && !a.systemAgent))
const roles = computed(() => new Map(own.value.filter(a => a.personaCode).map(a =>
  [a.personaCode, a.personaName || a.name || a.personaCode])))
const items=ref([]), next=ref(''), note=ref(''), failed=ref(false), busy=ref(false), selected=ref(''), picker=ref(null)
const ctrl=new AbortController(), options={needAuth:true,autoLoading:false,signal:ctrl.signal}
onBeforeUnmount(()=>ctrl.abort())
async function run(action){if(busy.value)return;busy.value=true;note.value='';try{await action()}catch(e){if(!ctrl.signal.aborted)note.value=e.message || '操作失败，请重试。'}finally{busy.value=false}}
const batch = 20
const scrollBox = ref(null), query = ref(''), status = ref('all'), limit = ref(batch)
const loading = ref(false), expanded = ref(false)
const term = computed(() => query.value.trim().toLowerCase())
const filtering = computed(() => !!term.value || status.value !== 'all')
const matches = computed(() => items.value.filter(tool => {
  // Keep the editor mounted if the dock reads back a newer, nonmatching draft.
  if (panel.value?.code === tool.code) return true
  const state = tool.published ? 'live' : tool.operation === 'idea' ? 'idea' : 'draft'
  if (status.value !== 'all' && status.value !== state &&
      !(status.value === 'changed' && tool.published && tool.changed)) return false
  return !term.value || `${tool.title} ${tool.description || ''}`.toLowerCase().includes(term.value)
}))
const visible = computed(() => matches.value.slice(0, limit.value))
const resultText = computed(() => {
  if (failed.value || next.value) return `已显示 ${visible.value.length} 个，尚未读完`
  return matches.value.length ? `共 ${matches.value.length} 个` : '没有匹配的工具'
})
function resetFilters() {
  query.value = ''
  status.value = 'all'
  limit.value = batch
  if (scrollBox.value) scrollBox.value.scrollTop = 0
}
const autoPage = typeof IntersectionObserver !== 'undefined'
const listEnd = ref(null)
const hasMore = computed(() => !!next.value || matches.value.length > limit.value)
const canAppend = computed(() => hasMore.value && !loading.value && !failed.value &&
  !idea.value && !panel.value && !busy.value)
// Re-arm after the DOM grows, even when this batch fits in the cached summaries.
watch([listEnd, canAppend, limit, term, status], ([end, ready], _, onCleanup) => {
  if (!autoPage || !end || !ready || !scrollBox.value) return
  let active = true
  const observer = new IntersectionObserver(entries => {
    if (!active || !entries.some(entry => entry.isIntersecting)) return
    active = false
    observer.disconnect()
    showMore()
  }, { root: scrollBox.value, rootMargin: '0px 0px 120px 0px' })
  onCleanup(() => { active = false; observer.disconnect() })
  observer.observe(end)
}, { flush: 'post' })
function showMore() {
  if (!canAppend.value || ctrl.signal.aborted) return
  limit.value += batch
  return load()
}
// Reuse the author cursor. One request at a time; reevaluate the current filter after every page.
let started = false
const cursors = new Set()
async function load() {
  if (loading.value || ctrl.signal.aborted) return
  loading.value = true
  failed.value = false
  try {
    while (!started || (next.value && matches.value.length < limit.value && !idea.value && !panel.value)) {
      const page = await agentApi.get('/my-tools', {after:next.value}, options)
      if (ctrl.signal.aborted) return
      if (page.next && cursors.has(page.next)) throw Error('工具分页未推进')
      const known = new Set(items.value.map(t => t.code))
      for (const tool of page.items) {
        if (!known.has(tool.code)) items.value.push(tool)
        known.add(tool.code)
      }
      started = true
      next.value = page.next
      if (page.next) cursors.add(page.next)
      if (items.value.length > 5 || page.next) expanded.value = true
    }
    if (!items.value.length) note.value = '点击右上角的＋，创建第一份工具草稿。'
  } catch {
    if (!ctrl.signal.aborted) failed.value = true
  } finally {
    loading.value = false
  }
}
watch([term, status], () => {
  limit.value = batch
  if (scrollBox.value) scrollBox.value.scrollTop = 0
  if (next.value && !failed.value) load()
})
watch(() => [matches.value.length, !!idea.value, !!panel.value], () => {
  if (next.value && !failed.value && !idea.value && !panel.value && matches.value.length < limit.value) load()
})
onMounted(load)
function startIdea(draft) {
  panel.value=null
  selected.value=''
  note.value=''
  idea.value={title:'', description:'', ...draft}
  nextTick(()=>titleInput.value?.focus())
}
function saveIdea(){return run(async()=>{
  const form=idea.value
  if(!form || form.stale || !form.title.trim())return
  const fields={title:form.title.trim(),description:form.description.trim()}
  try {
    if(form.code){
      await agentApi.post(`/my-tools/${form.code}/basics`,{revision:form.revision,...fields},options)
      if(ctrl.signal.aborted)return
      Object.assign(items.value.find(t=>t.code===form.code),fields)
    }else{
      const input=JSON.stringify(fields)
      if(form.input!==input)Object.assign(form,{input,key:crypto.randomUUID()})
      const created=await agentApi.post('/my-tools/ideas',fields,{...options,headers:{'Idempotency-Key':form.key}})
      if(ctrl.signal.aborted)return
      if(!validCode(created?.code) || created.operation!=='idea')throw new Error('未能确认保存结果，请重试。')
      items.value=[created,...items.value.filter(t=>t.code!==created.code)]
    }
    if (!form.code || !matches.value.some(t => t.code === form.code)) resetFilters()
    idea.value=null
    note.value='草稿已保存。可以现在密议，也可以稍后继续。'
  }catch(e){
    if(ctrl.signal.aborted)return
    if(e.status!==409)throw e
    form.stale=true
    note.value='草稿状态已变化。请先复制要保留的内容，再返回兵工坊重新读取。'
  }
})}
defineExpose({ refreshDraft(code, draft) {
  const tool=items.value.find(t=>t.code===code)
  if(!tool || ctrl.signal.aborted || Number(tool.revision)>Number(draft.revision))return
  syncTool(tool,draft)
  const editor=idea.value?.code===code?idea.value:panel.value?.code===code?panel.value:null
  if(editor && Number(editor.revision)<Number(draft.revision)){
    if(editor===idea.value || editor.mode==='basics')editor.stale=true
    else panel.value=null
    note.value='草稿已有新版，请核对后再操作。未保存的编辑不会被覆盖。'
  }
} })
function syncTool(tool,d){
  Object.assign(tool,{revision:d.revision,changed:d.changed,published:d.published,listed:d.listed,title:d.document.title,description:d.document.description,operation:d.document.operation})
}
function scheduleRows (document, canSchedule) {
  return draftRows(document).filter(row => !canSchedule || !['executionModes', 'schedulePersona'].includes(row.key))
}
function inspect(tool,mode){return run(async()=>{
  panel.value=null;selected.value=''; const d=await agentApi.get(`/my-tools/${encodeURIComponent(tool.code)}/draft`,{},options)
  if(ctrl.signal.aborted)return
  syncTool(tool,d)
  if(mode==='idea' && tool.operation==='idea')return startIdea({code:tool.code,revision:d.revision,title:tool.title,description:tool.description})
  if(mode==='idea' || (tool.operation==='idea' && mode!=='delete')){note.value='草稿已更新，请核对后再操作。';return}
  if(mode==='delete' && d.published){note.value='工具已发布，请先下架再删除。';return}
  if(mode==='withdraw' && !d.published){note.value='该工具已经下架。';return}
  const canSchedule = allowsScheduleChoice(d.document)
  const rows = scheduleRows(d.document, canSchedule)
  listed.value=d.published?d.listed:true
  panel.value={...d,code:tool.code,mode,rows,canSchedule,role:canSchedule ? d.document.schedulePersona || '' : '',confirmText:false}
})}
function saveBasics(tool){return run(async()=>{
  const d=panel.value;if(d?.mode!=='basics' || d.code!==tool.code || d.stale)return
  const document=editedDocument.value;if(!document)return
  try{const result=await agentApi.post(`/my-tools/${encodeURIComponent(tool.code)}/draft`,{revision:d.revision,document},options)
    if(ctrl.signal.aborted)return
    Object.assign(tool,{title:document.title,description:document.description,operation:document.operation,changed:result.changed});panel.value=null;note.value='基本信息已保存到草稿。'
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
    if(e.code==='TOOL_CHANGED_OR_UNAVAILABLE'){const fresh=await agentApi.get(`/my-tools/${encodeURIComponent(tool.code)}/draft`,{},options);if(ctrl.signal.aborted)return;syncTool(tool,fresh)}
    note.value=messages[e.code] || '操作未确认，请重新打开预览核对状态。'
  }
})}
const makerIds=ref(new Set()),makerNote=ref('')
const makers=computed(()=>own.value.filter(a=>makerIds.value.has(a.agentId)))
function choose(tool){return run(async()=>{
  panel.value=null
  selected.value=tool.code
  makerIds.value=new Set()
  makerNote.value='正在查找能制作工具的好汉…'
  const {available,unknown}=await findToolMakers(own.value,agentApi,options)
  if(ctrl.signal.aborted)return
  makerIds.value=available
  makerNote.value=unknown?'部分好汉的技能暂时无法确认，请稍后重试。':''
  if(!makers.value.length && !unknown)makerNote.value='请先为自家好汉安装并启用「工具制作」技能，再回来继续。草稿已保留。'
  if(!makers.value.length)return
  const recent=props.recentMaker?.(tool.code)
  const id=unknown ? null : makers.value.length===1 ? makers.value[0].agentId : available.has(recent) ? recent : null
  makerNote.value=''
  if(!id && props.standalone)return picker.value.showModal()
  await handoff(tool,id,unknown)
})}
function pickStandalone(id){
  picker.value.close()
  const tool=items.value.find(t=>t.code===selected.value)
  if(tool)return run(()=>handoff(tool,id,false))
}
async function handoff(tool,id,unknown){
  const d=await agentApi.get(`/my-tools/${encodeURIComponent(tool.code)}/draft`,{},options)
  const makerIds=makers.value.map(a=>a.agentId)
  if(ctrl.signal.aborted || selected.value!==tool.code || !makerIds.length || (id && !makerIds.includes(id)))return
  syncTool(tool,d)
  emit('optimize',{mode:'PRIVATE',taskId:null,targetAgentId:id,makerIds,unknown,instruction:makerInstruction(tool.code,d),
    reference:{title:d.document.title,revision:d.revision,code:tool.code,
      ...(d.draftSha ? {draftSha:d.draftSha,idea:d.document.operation==='idea'} : {})}})
}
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
  padding: 0 16px 16px;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  color: #28342e;
}
.armory h2{margin:0;font-size:21px}.armory p,.armory small{color:#58665c}.armory article{background:#fffefa;border:1px solid #dddcd4;border-radius:12px;padding:16px;margin:12px 0;overflow-wrap:anywhere}.armory article>small{display:block;margin:4px 0 12px}.armory button,.armory select{padding:8px 12px;margin:3px;border:1px solid #d4c8bf;border-radius:8px;background:#fff;color:#813d2d}.armory form{margin-top:10px}.armory form small{display:block}.armory button:disabled{opacity:.5}
.armory header{border-left:3px solid #97784f;padding-left:14px;margin:16px 0;display:grid;grid-template-columns:1fr auto;align-items:center}.armory header p{grid-column:1/-1;margin:2px 0}.card-head,.actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.card-head{justify-content:space-between;margin-bottom:12px}.card-head strong{font-size:18px}.card-head small{background:#f0ece6;border-radius:16px;padding:4px 10px}.card-head .live{color:#255643;background:#e8f2ea}.armory button,.armory select{margin:0;min-height:44px}.detail,.armory form{margin-top:14px;border-top:1px solid #e5ddd2;padding-top:14px}.detail h3{font-size:16px;margin:0 0 10px}.detail label{display:block;margin:10px 0}.detail :is(input,textarea,select){display:block;width:100%;box-sizing:border-box;max-width:100%;padding:8px;font:inherit}.detail button+button{margin-left:8px}
.publish.changed{position:relative}.publish.changed::after{content:"";position:absolute;right:-3px;top:-3px;width:9px;height:9px;background:#bc342f;border:2px solid #fffefa;border-radius:50%;box-sizing:content-box}
.armory .idea{background:#fffefa;border:1px solid #e3e5dc;border-radius:12px;padding:16px}
.armory .primary{color:white;background:#923f30;border-color:#923f30}
.armory .detail .actions button+button{margin-left:0}
.armory summary{cursor:pointer;padding:10px 0}
.armory :is(input,textarea,select){max-width:100%;color:#242e2b;border:1px solid #cbd1c5;border-radius:8px}
.armory :focus-visible{outline:2px solid #923f30;outline-offset:3px}
.list-end{height:1px}
.finder{position:sticky;top:0;z-index:1;background:#f6f5ef;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px 8px;margin-inline:-16px;padding:8px 16px}
.finder input{min-width:0;width:100%;padding:8px;min-height:44px;box-sizing:border-box;font:inherit}
.finder small{grid-column:1}.armory .finder button{border:0;background:none;padding:4px;min-height:32px}
.armory .actions button{padding-inline:9px}.more summary{min-height:44px;box-sizing:border-box;color:#813d2d}
.more[open]{width:100%}.more button{margin:4px 6px 0 0}.snippet{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.armory article{scroll-margin-top:110px}.advanced{margin-bottom:10px}
</style>
