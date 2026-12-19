<template>
  <section class="tools-home" aria-labelledby="quick-tools-title">
    <header>
      <h2 id="quick-tools-title">顺手小工具</h2>
      <button type="button" aria-haspopup="dialog" @click="history.open()">使用记录</button>
      <small v-if="grantHint">{{ grantHint }}</small>
    </header>
    <ul v-if="published.length" aria-label="可用工具" :tabindex="published.length > visibleRows ? 0 : undefined" :style="{ '--visible-rows': visibleRows }">
      <li v-for="tool in published" :key="tool.code"><RouterLink :to="publicEntryTarget(`/quick-tools/${tool.code}`, $route.query)"><span class="icon" aria-hidden="true">✦</span><strong class="copy" :title="tool.title">{{ tool.title }}</strong><i aria-hidden="true" /></RouterLink></li>
    </ul>
    <p v-if="notice" role="status">{{ notice }}</p>
    <ToolHistory ref="history" />
  </section>
</template>
<script setup>
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
import { inject, ref, onMounted, onBeforeUnmount } from 'vue'
import { agentApi } from '../../composables/useHttp.js'
import { validCode } from './madeTool.js'
import ToolHistory from './ToolHistory.vue'
const history = ref(null)
const grantHint = inject('loginGrantHint', '')
const visibleRows = 4
const published=ref([]), notice=ref('正在读取工具…'), cancel=new AbortController()
onMounted(async () => {
  try { const result=await agentApi.get('/public-tools', {}, { needAuth:false, signal:cancel.signal }); published.value=result.filter(t => validCode(t.code)); notice.value=published.value.length ? '' : '暂无公开工具。' }
  catch { if (!cancel.signal.aborted) notice.value='暂时无法读取工具，请稍后重试。' }
})
onBeforeUnmount(() => cancel.abort())
</script>
<style scoped>
.tools-home { box-sizing:border-box; min-width:0; padding:22px; border-radius:20px; background:#f7f4ed; color:#302c28; }
header { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:18px; }
small { font-size:13px; color:#895022; }
header button { font:inherit; font-size:14px; color:#214b40; background:transparent; border:0; min-height:44px; padding:0 4px; cursor:pointer; text-decoration:underline; text-underline-offset:4px; }
h2 { margin:0; font-size:24px; line-height:1.4; }
ul {
  --tool-row-height: 73px;
  box-sizing:border-box;
  max-height:calc(var(--visible-rows) * var(--tool-row-height) + 2px);
  overflow-y:auto;
  list-style:none;
  margin:0;
  padding:0 14px;
  border:1px solid #dedbd5;
  border-radius:16px;
  background:#fff;
}
li { box-sizing:border-box; height:var(--tool-row-height); border-bottom:1px solid transparent; }
li:not(:last-child) { border-bottom-color:#eeeae4; }
a { color:inherit; text-decoration:none; }
li a { display:flex; align-items:center; gap:12px; height:100%; }
ul:focus-visible, a:focus-visible { outline:2px solid #855037; outline-offset:-2px; }
.icon { display:grid; place-items:center; flex:none; width:40px; height:40px; border-radius:12px; background:#f6ece2; color:#794721; }
li:nth-child(2) .icon { background:#eaf2ed; color:#38604c; } li:nth-child(3) .icon { background:#f0edf6; color:#675578; }
.copy {
  flex:1;
  min-width:0;
  display:-webkit-box;
  -webkit-line-clamp:2;
  -webkit-box-orient:vertical;
  overflow:hidden;
  overflow-wrap:anywhere;
  font-size:16px;
  line-height:1.3;
}
p { font-size:13px; color:#68645f; }
i { flex:none; margin:0 4px; width:7px; height:7px; border:solid #82796e; border-width:1.5px 1.5px 0 0; transform:rotate(45deg); }
</style>
