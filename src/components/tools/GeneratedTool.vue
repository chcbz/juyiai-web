<template>
  <main class="made-tool tool-sheet">
    <nav class="tool-nav" aria-label="工具页导航">
      <RouterLink v-if="draft" class="tool-back" :to="publicEntryTarget('/juyiting', $route.query, {panel:'armory'})">返回兵工坊</RouterLink>
      <RouterLink v-else class="tool-back" :to="publicEntryTarget('/quick-tools', $route.query)">返回工具首页</RouterLink>
      <RouterLink :to="publicEntryTarget('/juyiting', $route.query)">进入工作台 <span aria-hidden="true">→</span></RouterLink>
    </nav>
    <aside v-if="draft" class="tool-draft-notice" aria-label="草稿提醒"><strong>当前为草稿。</strong>仅自己可见，不会自动发布。<span v-if="page?.operation === 'task'">确认办理会创建真实事项，并按页面标价计费。</span></aside>
    <template v-if="page"><header class="tool-heading"><h1>{{ page.title }}</h1><p>{{ page.description }}</p></header><div class="tool-panel">
      <CodeToolFrame v-if="page.operation === 'code'" :files="page.files" :title="page.title" />
      <TaskTool v-else-if="page.operation === 'task'" :key="`${code}:${draft}`" :code="code" :page="page" :draft="draft" />
      <template v-else-if="page.operation !== 'none'"><label class="tool-field">{{ page.leftLabel }}<input v-model="left" type="number" inputmode="decimal" /></label><label class="tool-field">{{ page.rightLabel }}<input v-model="right" type="number" inputmode="decimal" /></label><p role="status">{{ evaluateTool(page,left,right) }}</p></template>
      <ToolDraftAction v-if="!draft && (page.operation === 'none' || numericResult)" :key="code" :title="page.title" :text="draftText" />
    </div></template><p v-else role="status">{{ status }}</p>
  </main>
</template>
<script setup>
import { useApiStore } from '../../stores/api.js'
import CodeToolFrame from './CodeToolFrame.vue'
import TaskTool from './TaskTool.vue'
import ToolDraftAction from './ToolDraftAction.vue'
import { computed, ref, watch } from 'vue'
import { agentApi } from '../../composables/useHttp.js'
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
import { evaluateTool, validCode } from './madeTool.js'
const props = defineProps({ code: { type:String, required:true }, draft:Boolean })
const api=useApiStore()
const page=ref(null), left=ref(''), right=ref(''), status=ref('')
const numericResult=computed(()=>page.value && /^-?\d/.test(evaluateTool(page.value,left.value,right.value)))
const draftText=computed(()=>page.value?.operation==='none'?page.value.description:`${page.value.leftLabel}：${left.value}；${page.value.rightLabel}：${right.value}；结果：${evaluateTool(page.value,left.value,right.value)}`)
watch([() => props.code, () => props.draft, () => props.draft && api.authorizationGeneration], async ([code,draft], _, cleanup) => {
  const cancel=new AbortController(); cleanup(() => cancel.abort()); page.value=null; left.value=''; right.value=''; status.value='正在读取工具…'
  if (!validCode(code)) { status.value='工具不存在或已下架。'; return }
  try { const result=await agentApi.get(draft ? `/my-tools/${code}/draft` : `/public-tools/${code}`, {}, { needAuth:draft,signal:cancel.signal }); if (!cancel.signal.aborted) page.value=draft ? {...result.document,publicationSha:result.draftSha} : result }
  catch (error) { if (!cancel.signal.aborted) status.value=draft?'无法读取草稿，请确认已登录工具作者账号。':error.status===404?'工具不存在或已下架。':'暂时无法读取工具，请稍后重试。' }
}, { immediate:true, flush:'sync' })
</script>
<style src="./tool-sheet.css"></style>
