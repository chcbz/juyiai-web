<template>
  <main class="made-tool tool-sheet">
    <nav class="tool-nav" aria-label="工具页导航">
      <RouterLink class="tool-back" :to="publicEntryTarget('/quick-tools', $route.query)">返回工具首页</RouterLink>
      <RouterLink :to="publicEntryTarget('/juyiting', $route.query)">进入工作台 <span aria-hidden="true">→</span></RouterLink>
    </nav>
    <template v-if="page"><header class="tool-heading"><h1>{{ page.title }}</h1><p>{{ page.description }}</p></header><div class="tool-panel">
      <TaskTool v-if="page.operation === 'task'" :key="code" :code="code" :page="page" />
      <template v-else-if="page.operation !== 'none'"><label class="tool-field">{{ page.leftLabel }}<input v-model="left" type="number" inputmode="decimal" /></label><label class="tool-field">{{ page.rightLabel }}<input v-model="right" type="number" inputmode="decimal" /></label><p role="status">{{ evaluateTool(page,left,right) }}</p></template>
      <ToolDraftAction v-if="page.operation === 'none' || numericResult" :key="code" :title="page.title" :text="draftText" />
    </div></template><p v-else role="status">{{ status }}</p>
  </main>
</template>
<script setup>
import TaskTool from './TaskTool.vue'
import ToolDraftAction from './ToolDraftAction.vue'
import { computed, ref, watch } from 'vue'
import { agentApi } from '../../composables/useHttp.js'
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
import { evaluateTool, validCode } from './madeTool.js'
const props = defineProps({ code: { type:String, required:true } })
const page=ref(null), left=ref(''), right=ref(''), status=ref('')
const numericResult=computed(()=>page.value && /^-?\d/.test(evaluateTool(page.value,left.value,right.value)))
const draftText=computed(()=>page.value?.operation==='none'?page.value.description:`${page.value.leftLabel}：${left.value}；${page.value.rightLabel}：${right.value}；结果：${evaluateTool(page.value,left.value,right.value)}`)
watch(() => props.code, async (code, _, cleanup) => {
  const cancel=new AbortController(); cleanup(() => cancel.abort()); page.value=null; left.value=''; right.value=''; status.value='正在读取工具…'
  if (!validCode(code)) { status.value='工具不存在或已下架。'; return }
  try { const result=await agentApi.get(`/public-tools/${code}`, {}, { needAuth:false,signal:cancel.signal }); if (!cancel.signal.aborted) page.value=result }
  catch (error) { if (!cancel.signal.aborted) status.value=error.status===404?'工具不存在或已下架。':'暂时无法读取工具，请稍后重试。' }
}, { immediate:true })
</script>
<style src="./tool-sheet.css"></style>
