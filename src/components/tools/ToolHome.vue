<template>
  <main class="tools-home">
    <small>聚义 AI</small><h1>快捷工具</h1><p>选择工具，直接使用。</p>
    <ul><li v-for="[key, label] in entries" :key="key"><RouterLink :to="publicEntryTarget(`/tools/${key}`, $route.query)">{{ label }}</RouterLink></li><li v-for="tool in published" :key="tool.code"><RouterLink :to="publicEntryTarget(`/quick-tools/${tool.code}`, $route.query)">{{ tool.title }}</RouterLink></li></ul><p v-if="notice" role="status">{{ notice }}</p>
    <hr /><RouterLink :to="publicEntryTarget('/juyiting', $route.query)">进入工作台</RouterLink>
  </main>
</template>
<script setup>
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { agentApi } from '../../composables/useHttp.js'
import { validCode } from './madeTool.js'
import { entries } from './toolEntries.js'
const published=ref([]), notice=ref(''), cancel=new AbortController()
onMounted(async () => {
  try { const result=await agentApi.get('/public-tools', {}, { needAuth:false, signal:cancel.signal }); published.value=result.filter(t => validCode(t.code)) }
  catch { if (!cancel.signal.aborted) notice.value='暂时无法读取更多工具，以上工具仍可使用。' }
})
onBeforeUnmount(() => cancel.abort())
</script>
<style scoped>
.tools-home{max-width:560px;margin:auto;padding:24px 18px;color:#30261d}.tools-home ul{list-style:none;padding:0}.tools-home li{margin:8px 0}.tools-home a{display:block;padding:12px;color:#71351e}.tools-home li a{background:#faf6ef;border-radius:8px}
</style>
