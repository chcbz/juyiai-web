<template>
  <main class="made-tool tool-sheet" :aria-label="page?.title">
    <nav class="tool-nav" aria-label="工具页导航">
      <RouterLink v-if="draft" class="tool-back" :to="publicEntryTarget('/juyiting', $route.query, {panel:'armory'})">返回兵工坊</RouterLink>
      <RouterLink v-else class="tool-back" :to="publicEntryTarget('/quick-tools', $route.query)">返回工具首页</RouterLink>
      <div v-if="page" class="tool-identity">
        <button type="button" class="tool-name" :aria-expanded="showIntro" aria-controls="tool-intro" @click="showIntro = !showIntro">{{ page.title }}</button>
        <span v-if="page.operation === 'task'" class="tool-meta">每次 {{ page.priceWen }} 文</span>
      </div>
      <RouterLink :to="publicEntryTarget('/juyiting', $route.query)">进入工作台 <span aria-hidden="true">→</span></RouterLink>
    </nav>
    <div v-if="grantHint && !draft && page?.operation === 'task' && page.priceWen > 0" class="grant-hint">{{ grantHint }}</div>
    <p v-if="page" v-show="showIntro" id="tool-intro" class="tool-intro">{{ page.description }}</p>
    <aside v-if="draft" class="tool-draft-notice" aria-label="草稿提醒"><strong>当前为草稿。</strong>仅自己可见，不会自动发布。<span v-if="page?.schedulePersona">预览不会创建定时任务。<span v-if="dualTask(page)">立即办理会创建真实事项。</span></span><span v-else-if="page?.operation === 'task'">确认办理会创建真实事项，并按页面标价计费。</span></aside>
    <template v-if="page && dualTask(page) && !$route.query.taskId">
      <div class="execution-choice">
        <span>立即执行</span>
        <button type="button" aria-haspopup="dialog" @click="openSchedule">定时执行</button>
      </div>
      <dialog class="execution-dialog" aria-label="定时执行" ref="scheduleDialog"
        :key="JSON.stringify([code,draft,page.publicationSha,api.authorizationGeneration])">
        <header><strong>定时执行 · {{ page.title }}</strong><button type="button" @click="scheduleDialog.close()">关闭</button></header>
        <p>请单独填写每期的要求，不会读取当前页面的输入或附件。</p>
        <ScheduleTool v-if="scheduleOpened" :guest="scheduleGuest()" @login="api.beginAuthorization()" :code="code" :page="page" :draft="draft" />
      </dialog>
    </template>
    <template v-if="page">
      <p v-if="$route.query.taskId && (page.operation !== 'task' || (page.schedulePersona && !dualTask(page)))" role="alert">当前版本无法打开这条记录，请返回工具首页查看使用记录。</p>
      <CodeToolFrame :draft="draft" v-else-if="page.operation === 'code'" :files="page.files" :title="page.title" />
      <ScheduleTool v-else-if="page.operation === 'task' && page.schedulePersona && !dualTask(page)" :guest="scheduleGuest()" @login="api.beginAuthorization()" :key="JSON.stringify([code,draft,page.publicationSha,api.authorizationGeneration])" :code="code" :page="page" :draft="draft" />
      <TaskTool v-else-if="page.operation === 'task'" :key="`${code}:${draft}`" :code="code" :page="page" :draft="draft" />
    </template><p v-else role="status">{{ status }}</p>
  </main>
</template>
<script setup>
import { useUtilStore } from '../../stores/util.js'
import { useApiStore } from '../../stores/api.js'
import CodeToolFrame from './CodeToolFrame.vue'
import ScheduleTool from './ScheduleTool.vue'
import TaskTool from './TaskTool.vue'
import { inject, ref, watch } from 'vue'
import { agentApi } from '../../composables/useHttp.js'
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
import { validCode, dualTask, allowsScheduleChoice } from './madeTool.js'
const props = defineProps({ code: { type:String, required:true }, draft:Boolean })
const grantHint = inject('loginGrantHint', '')
const api=useApiStore(), util=useUtilStore()
// Schedule previews require authentication. Do not start OAuth just by viewing a public page.
function scheduleGuest() {
  return !props.draft && !util.getLocalStorage('api_token')
}
const scheduleDialog = ref(null), scheduleOpened = ref(false)
function openSchedule () {
  scheduleDialog.value.showModal()
  scheduleOpened.value = true
}
watch([() => props.code, () => props.draft, () => api.authorizationGeneration], () => { scheduleOpened.value = false }, { flush: 'sync' })
const page=ref(null), status=ref(''), showIntro=ref(false)
watch([() => props.code, () => props.draft, () => props.draft && api.authorizationGeneration], async ([code,draft], _, cleanup) => {
  const cancel=new AbortController(); cleanup(() => cancel.abort()); page.value=null; showIntro.value=false; status.value='正在读取工具…'
  if (!validCode(code)) { status.value='工具不存在或已下架。'; return }
  try { const result=await agentApi.get(draft ? `/my-tools/${code}/draft` : `/public-tools/${code}`, {}, { needAuth:draft,signal:cancel.signal }); if (!cancel.signal.aborted) { const doc=draft ? {...result.document,publicationSha:result.draftSha} : result; if (doc.files && ['code','task'].includes(doc.operation) && (!('executionModes' in doc) || (dualTask(doc) && allowsScheduleChoice(doc)))) page.value=doc; else status.value='不支持此工具格式。' } }
  catch (error) { if (!cancel.signal.aborted) status.value=draft?'无法读取草稿，请确认已登录工具作者账号。':error.status===404?'工具不存在或已下架。':'暂时无法读取工具，请稍后重试。' }
}, { immediate:true, flush:'sync' })
</script>
<style src="./tool-sheet.css"></style>

<style scoped>
.execution-choice,.execution-dialog header{display:flex;align-items:center;justify-content:space-between;gap:10px;flex:none}
.execution-choice{margin:0 4px 6px;font-size:14px;color:#52645d}
.execution-choice button,.execution-dialog button{font:inherit;color:#214b40;background:#f2f5f2;border:1px solid #cad8d1;border-radius:9px;min-height:40px;padding:6px 12px;cursor:pointer;flex:none}
.execution-dialog{box-sizing:border-box;margin:auto;width:min(460px,94vw);max-height:90dvh;overflow:auto;border:0;border-radius:16px;background:#fffefa;color:#253b35;padding:16px;overscroll-behavior:contain}
.execution-dialog::backdrop{background:#16292266}
.execution-dialog p{color:#52645d;font-size:14px}
</style>
