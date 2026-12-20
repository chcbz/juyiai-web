<template>
  <section v-if="recent.length" class="recent" aria-label="最近使用" aria-live="polite">
    <RouterLink v-for="item in recent" :key="item.taskId" :to="target(item)">
      <span>{{ item.title }}</span><strong>{{ activityLabel(item.phase) }}</strong>
    </RouterLink>
  </section>
  <dialog ref="dialog" aria-labelledby="history-title" @close="closed">
    <header>
      <h2 id="history-title">使用记录</h2>
      <button type="button" aria-label="关闭使用记录" @click="dialog.close()">关闭</button>
    </header>
    <template v-if="!owner">
      <p role="status">登录后可查看自己的使用记录。</p>
      <button type="button" @click="login">登录</button>
    </template>
    <template v-else>
      <p class="hint">历史成果只供查看和下载，不会重新提交任务。</p>
      <RouterLink v-for="item in items" :key="item.taskId" :to="target(item)">
        <span>{{ item.title }}<small>{{ formatTime(item.createdAt) }}</small></span>
        <strong>{{ item.readOnly ? '只读' : activityLabel(item.phase) }}</strong>
      </RouterLink>
      <p v-if="loading" role="status">正在读取使用记录…</p>
      <template v-else-if="failed">
        <p role="alert">暂时无法读取使用记录。</p>
        <button type="button" @click="load(failed.before)">重新加载</button>
      </template>
      <button v-else-if="cursor" type="button" @click="load(cursor)">查看更早记录</button>
      <p v-else-if="!items.length" role="status">暂无使用记录。</p>
    </template>
  </dialog>
</template>
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useApiStore } from '../../stores/api.js'
import { useGlobalStore } from '../../stores/global.js'
import { useUtilStore } from '../../stores/util.js'
import { agentApi } from '../../composables/useHttp.js'
import { createHydratedIdentityScope } from '../../utils/identityScope.js'
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
import { validCode } from './madeTool.js'
import { activityLabel, processing } from './toolActivity.js'
import { readTaskActivity } from './taskActivityStream.js'

const api = useApiStore(), global = useGlobalStore(), util = useUtilStore()
const route = useRoute(), router = useRouter()
const owner = computed(() => createHydratedIdentityScope(global.user, api.oauthClientId))
const dialog = ref(null), items = ref([]), cursor = ref(null), loading = ref(false), failed = ref(null)
const emit = defineEmits(['usage'])
// Share only tool codes, never task details, and clear synchronously on account change.
watch(items, rows => emit('usage', rows.map(row => row.code)), { flush: 'sync' })
const visible = ref(!document.hidden)
const lastFinished = ref(null)
const recent = computed(() => {
  const active = items.value.find(item => processing(item.phase))
  // Creation order differs from completion order. Keep the live outcome visible
  // even when a newer task finished first, including an unsuccessful outcome.
  const latest = items.value.find(item => item.taskId === lastFinished.value && !processing(item.phase))
    || items.value.find(item => ['ACCEPTED', 'RESULT_READY'].includes(item.phase))
  return [active, latest].filter(Boolean)
})
const target = item => publicEntryTarget(`/quick-tools/${item.code}${item.readOnly ? '/history' : ''}`, route.query, { taskId: item.taskId })
const formatTime = time => new Date(time).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
let request

async function load(before = null) {
  if (!owner.value || !visible.value) return
  request?.abort()
  const current = request = new AbortController()
  loading.value = true
  failed.value = null
  try {
    const page = await agentApi.get('/tool-orders', before ? { before } : {}, {
      signal: current.signal, autoLoading: false, needAuth: true
    })
    if (current.signal.aborted) return
    if (!Array.isArray(page?.items) || page.items.some(item => !validCode(item?.code) || !item.taskId ||
        typeof item.taskId !== 'string' || !Number.isSafeInteger(item.createdAt))) throw Error('无法读取记录')
    const rows = before ? [...items.value, ...page.items] : page.items
    items.value = [...new Map(rows.map(row => [row.taskId, row])).values()]
    cursor.value = page.nextCursor || null
  } catch {
    if (!current.signal.aborted) failed.value = { before }
  } finally {
    if (current === request) loading.value = false
  }
}

// The public landing page must not start authorization or query orders for a guest.
watch(() => api.authorizationGeneration, (_, __, cleanup) => {
  if (owner.value || !util.getLocalStorage('api_token')) return
  const controller = new AbortController()
  cleanup(() => controller.abort())
  api.getUserInfo({ signal: controller.signal }).catch(() => { /* Keep the explicit login entry. */ })
}, { immediate: true })
watch([owner, () => api.authorizationGeneration], () => {
  request?.abort()
  items.value = []
  lastFinished.value = null
  cursor.value = failed.value = null
  loading.value = false
  void load()
}, { immediate: true, flush: 'sync' })

// Subscribe only to the highlighted order. No background polling or author SDK access to history.
const highlighted = computed(() => visible.value && recent.value.find(item => processing(item.phase)))
watch(highlighted, (item, _, cleanup) => {
  if (!item) return
  const controller = new AbortController()
  cleanup(() => controller.abort())
  readTaskActivity({ apiStore: api, code: item.code, taskId: item.taskId, signal: controller.signal,
    onSnapshot(snapshot) {
      if (controller.signal.aborted) return
      if (snapshot.recoverable === false) {
        items.value = items.value.filter(row => row !== item)
        return
      }
      item.phase = snapshot.phase
      if (['ACCEPTED', 'RESULT_READY', 'FAILED', 'ACCEPT_FAILED', 'CANCELLED'].includes(item.phase)) {
        lastFinished.value = item.taskId
      }
    }
  }).catch(() => { /* Keep the last known status; opening records reads a fresh page. */ })
})
function visibilityChanged() {
  visible.value = !document.hidden
  if (visible.value) void load()
  else request?.abort()
}
function open() {
  dialog.value.showModal()
  if (!loading.value) void load()
}
function closed() {
  if (route.query.history === '1') router.replace(publicEntryTarget(route.path, route.query))
}
function login() {
  api.beginAuthorization(router.resolve(publicEntryTarget('/quick-tools', route.query, { history: '1' })).fullPath)
}
defineExpose({ open })
onMounted(() => {
  document.addEventListener('visibilitychange', visibilityChanged)
  if (route.query.history === '1') open()
})
onBeforeUnmount(() => {
  request?.abort()
  document.removeEventListener('visibilitychange', visibilityChanged)
})
</script>
<style scoped>
.recent { margin-top:12px; padding:0 12px; border-radius:14px; background:#eef2eb; }
dialog { box-sizing:border-box; width:min(92vw,480px); max-height:80vh; max-height:80svh; padding:0 18px 18px; border:none; border-radius:16px; background:#fffefa; color:#242e2b; overflow:auto; }
dialog::backdrop { background:#14221c66; }
header { position:sticky; top:0; display:flex; align-items:center; justify-content:space-between; padding:8px 0; background:#fffefa; }
h2 { margin:0; font-size:20px; }
button { background:none; border:none; font:inherit; color:#21604d; cursor:pointer; min-height:44px; padding:0 6px; }
a { display:flex; align-items:center; gap:12px; min-height:48px; padding:4px 0; color:#242e2b; text-decoration:none; font-size:15px; }
a + a { border-top:1px solid #d9e1dc; }
a::after { content:'›'; color:#52645d; }
span { flex:1; overflow-wrap:anywhere; }
strong { color:#21604d; font-size:13px; }
small,.hint { display:block; margin:3px 0; font-size:13px; color:#68716b; }
</style>
