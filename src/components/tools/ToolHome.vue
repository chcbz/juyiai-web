<template>
  <section class="tools-home" aria-labelledby="quick-tools-title">
    <header>
      <h2 id="quick-tools-title">顺手小工具</h2>
      <button type="button" aria-haspopup="dialog" @click="history.open()">使用记录</button>
      <button v-if="published.length" class="browse" type="button" :aria-expanded="expanded" @click="toggle">{{ expanded ? '收起' : `全部工具 (${published.length}${cursor ? '+' : ''})` }}</button>
      <small v-if="grantHint">{{ grantHint }}</small>
    </header>
    <div v-if="expanded" class="filters" @keydown.esc="toggle">
      <input ref="search" v-model="query" type="search" placeholder="搜索工具名称" aria-label="搜索工具名称" />
      <select v-if="usage.size" v-model="filter" aria-label="按使用情况筛选">
        <option value="all">全部</option><option value="recent">最近用过</option><option value="often">常用</option>
      </select>
    </div>
    <p v-if="expanded" role="status">{{ matches.length ? `找到 ${matches.length} 个工具` : failed ? '暂时无法完成筛选。' : cursor ? '正在查找更多工具…' : '没有匹配的工具，试试其他关键词或筛选条件。' }}{{ filter === 'often' ? ' · 近期办理至少两次' : '' }}</p>
    <ul v-if="matches.length" ref="list" @scroll.passive="more" @focusin="focusRow" aria-label="可用工具" :tabindex="matches.length > visibleRows ? 0 : undefined" :style="{ '--visible-rows': visibleRows }">
      <li v-for="tool in matches.slice(0, limit)" :key="tool.code"><RouterLink :to="publicEntryTarget(`/quick-tools/${tool.code}`, $route.query)"><span class="icon" aria-hidden="true" :data-letter="Array.from(tool.title.trim())[0]" :style="{'--tone': hue(tool.code)}"></span><strong class="copy" :title="tool.title">{{ tool.title }}</strong><i aria-hidden="true" /></RouterLink></li>
    </ul>
    <p v-if="notice" role="status">{{ notice }}</p>
    <button v-if="failed" type="button" @click="load">重新加载</button>
    <ToolHistory ref="history" @usage="updateUsage" />
  </section>
</template>
<script setup>
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
import { computed, inject, nextTick, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { agentApi } from '../../composables/useHttp.js'
import { validCode } from './madeTool.js'
import ToolHistory from './ToolHistory.vue'
const history = ref(null)
const grantHint = inject('loginGrantHint', '')
const visibleRows = 4
const published=ref([]), notice=ref('正在读取工具…'), cancel=new AbortController()
const expanded = ref(false), query = ref(''), filter = ref('all'), failed = ref(false)
const search = ref(null), list = ref(null), usage = ref(new Map())
const batch = 20, limit = ref(batch)
const cursor = ref(null), loading = ref(false)
const normalize = value => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
const hue = code => [...code].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0)
function updateUsage(codes) {
  const stats = new Map()
  codes.forEach((code, index) => {
    if (!stats.has(code)) stats.set(code, { index, count: 0 })
    stats.get(code).count++
  })
  usage.value = stats
  if (!stats.size) filter.value = 'all'
}
const matches = computed(() => {
  const term = normalize(query.value)
  const rows = published.value.filter(tool => normalize(tool.title).includes(term))
  if (filter.value === 'all') return rows
  const stat = tool => usage.value.get(tool.code)
  const frequent = filter.value === 'often'
  return rows.filter(tool => stat(tool)?.count >= (frequent ? 2 : 1)).sort((a,b) =>
    (frequent && stat(b).count - stat(a).count) || stat(a).index - stat(b).index)
})
watch([query, filter], () => {
  limit.value = batch
  if (list.value) list.value.scrollTop = 0
})
function advance() {
  limit.value += batch
  if (cursor.value && limit.value >= matches.value.length) load()
}
watch([query,filter], () => {
  if (cursor.value && (normalize(query.value) || filter.value !== 'all')) load()
})
function more({ currentTarget: node }) {
  if (node.scrollTop + node.clientHeight >= node.scrollHeight - 100 && (cursor.value || limit.value < matches.value.length)) advance()
}
function focusRow(event) {
  if (event.target.closest('li:last-child') && (cursor.value || limit.value < matches.value.length)) advance()
}
async function toggle() {
  expanded.value = !expanded.value
  query.value = ''
  filter.value = 'all'
  await nextTick()
  if (expanded.value) search.value?.focus()
  else list.value?.closest('section')?.querySelector('.browse')?.focus()
}
async function load() {
  if (loading.value || cancel.signal.aborted) return
  loading.value = true
  failed.value = false
  notice.value = '正在读取工具…'
  try {
    do {
      const params = { pageSize:50, ...(cursor.value ? { cursor:cursor.value } : {}) }
      const page = await agentApi.get('/public-tools', params, { needAuth:false, signal:cancel.signal })
      if (cancel.signal.aborted) return
      // Older servers ignore query parameters and return the unpaged catalog.
      const legacy = Array.isArray(page)
      if (legacy && cursor.value) throw Error('目录版本已切换')
      const rows = legacy ? page : page.items
      const next = !legacy && page.hasMore ? page.nextCursor : null
      if (!legacy && (typeof page.hasMore !== 'boolean' || page.hasMore &&
          (typeof next !== 'string' || !next || next === cursor.value))) throw Error('目录游标无效')
      const seen = new Set(published.value.map(t => t.code))
      for (const item of rows) {
        if (validCode(item?.code) && typeof item.title === 'string' && item.title.trim() && !seen.has(item.code)) {
          seen.add(item.code)
          published.value.push(item)
        }
      }
      cursor.value = next
    } while (cursor.value && (normalize(query.value) || filter.value !== 'all' || published.value.length < limit.value))
    notice.value = published.value.length ? '' : '暂无公开工具。'
  } catch {
    if (!cancel.signal.aborted) {
      failed.value = true
      notice.value = '暂时无法读取工具，请稍后重试。'
    }
  } finally { loading.value = false }
}
onMounted(load)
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
.icon::before { content:attr(data-letter); font-weight:650; }
.icon { color:hsl(var(--tone),38%,29%); background:hsl(var(--tone),36%,93%); }
.filters { display:flex; gap:8px; }
.filters input,.filters select { padding:8px; min-height:44px; color:inherit; background:white; border:1px solid #cbc8bf; border-radius:10px; font:inherit; }
.filters input { min-width:0; flex:1; }
header .browse { text-decoration:none; }
header:has(.browse) { gap:4px; }
header small { flex-basis:100%; }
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
