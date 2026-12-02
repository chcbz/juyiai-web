<template>
  <main class="tools-home">
    <h1>快捷工具</h1>
    <ul aria-label="可用工具">
      <li v-for="[key, label, detail, icon] in entries" :key="key">
        <RouterLink :to="publicEntryTarget(`/tools/${key}`, $route.query)">
          <span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path :d="icon" /></svg></span>
          <span class="copy"><strong>{{ label }}</strong><small>{{ detail }}</small></span><i aria-hidden="true" />
        </RouterLink>
      </li>
      <li v-for="tool in published" :key="tool.code"><RouterLink :to="publicEntryTarget(`/quick-tools/${tool.code}`, $route.query)"><span class="icon" aria-hidden="true">✦</span><strong class="copy">{{ tool.title }}</strong><i aria-hidden="true" /></RouterLink></li>
    </ul>
    <p v-if="notice" role="status">{{ notice }}</p>
    <RouterLink class="workspace" :to="publicEntryTarget('/juyiting', $route.query)">进入工作台 <span aria-hidden="true">→</span></RouterLink>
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
.tools-home { box-sizing:border-box; max-width:544px; margin:0 auto; padding:20px 18px max(24px,env(safe-area-inset-bottom)); color:#302c28; }
h1 { margin:0 0 18px; font-size:24px; line-height:1.4; }
ul { list-style:none; margin:0; padding:0 14px; border:1px solid #dedbd5; border-radius:16px; background:#fff; }
li + li { border-top:1px solid #eeeae4; }
a { color:inherit; text-decoration:none; }
li a { display:flex; align-items:center; gap:12px; padding:14px 0; min-height:44px; }
a:focus-visible { outline:2px solid #855037; outline-offset:2px; }
.icon { display:grid; place-items:center; flex:none; width:40px; height:40px; border-radius:12px; background:#f6ece2; color:#794721; }
li:nth-child(2) .icon { background:#eaf2ed; color:#38604c; } li:nth-child(3) .icon { background:#f0edf6; color:#675578; }
svg { width:22px; fill:none; stroke:currentColor; stroke-width:1.65; stroke-linejoin:round; stroke-linecap:round; }
.copy { flex:1; min-width:0; overflow-wrap:anywhere; } strong,small { display:block; } strong { font-size:16px; } small,p { font-size:13px; color:#68645f; } small { margin-top:3px; }
i { flex:none; margin:0 4px; width:7px; height:7px; border:solid #82796e; border-width:1.5px 1.5px 0 0; transform:rotate(45deg); }
.workspace { display:flex; align-items:center; justify-content:space-between; min-height:48px; margin-top:18px; border-radius:12px; background:#f6f4ef; padding:0 16px; font-size:15px; font-weight:600; }
</style>
