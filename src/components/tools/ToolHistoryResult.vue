<template>
  <main class="history-result" aria-labelledby="history-heading">
    <header>
      <RouterLink :to="publicEntryTarget('/quick-tools', route.query, {history:'1'})">返回使用记录</RouterLink>
      <h1 id="history-heading">历史成果</h1>
      <span>只读</span>
    </header>
    <template v-if="result">
      <BountyExecutionOutputs :key="result.key" enabled read-only files-only complete-request-catalog
        :identity-key="owner" :task-id="taskId" :conversation-id="result.history.conversationId"
        :accepted-file="result.history" :catalog="result.entries" @catalog-refresh-needed="reload++" />
    </template>
    <section v-else>
      <p :role="failed ? 'alert' : 'status'">{{ message }}</p>
      <button v-if="failed && !owner" type="button" @click="api.beginAuthorization(route.fullPath)">登录</button>
      <button v-else-if="failed" type="button" @click="reload++">重新读取</button>
    </section>
  </main>
</template>
<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useApiStore } from '../../stores/api.js'
import { useGlobalStore } from '../../stores/global.js'
import { useUtilStore } from '../../stores/util.js'
import { agentApi, createApi } from '../../composables/useHttp.js'
import { createHydratedIdentityScope } from '../../utils/identityScope.js'
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
import { catalogPage } from '../../composables/juyiting/bountyRequestCatalog.js'
import { exactOutputId } from '../../composables/juyiting/bountyOutputCatalog.js'
import BountyExecutionOutputs from '../juyiting/BountyExecutionOutputs.vue'
import { validCode } from './madeTool.js'

const props = defineProps({ code: { type:String, required:true } })
const api = useApiStore(), global = useGlobalStore(), util = useUtilStore(), route = useRoute()
const chat = createApi('/chat')
const owner = computed(() => createHydratedIdentityScope(global.user, api.oauthClientId))
const taskId = computed(() => route.query.taskId)
const result = shallowRef(null), message = ref(''), failed = ref(false), reload = ref(0)

// No document or author code is requested. Every navigation starts with a fresh payer receipt.
watch([owner, () => api.authorizationGeneration, () => props.code, taskId, reload], async ([identity, epoch, code, task], _, cleanup) => {
  const controller = new AbortController()
  cleanup(() => controller.abort())
  const options = { autoLoading:false, needAuth:true, signal:controller.signal }
  result.value = null
  failed.value = false
  message.value = '正在读取历史成果…'
  try {
    if (!identity) {
      if (util.getLocalStorage('api_token')) await api.getUserInfo({signal:controller.signal})
      if (!owner.value) throw Error('identity')
      return
    }
    if (!validCode(code) || !exactOutputId(task)) throw Error('scope')
    const receipt = await agentApi.get(`/tool-orders/${code}/${encodeURIComponent(task)}`, {}, options)
    if (controller.signal.aborted) return
    const history = receipt?.history
    if (receipt?.code !== code || receipt.taskId !== task || receipt.readOnly !== true || receipt.acceptanceStatus !== 'accepted' ||
        !exactOutputId(history?.conversationId) || !exactOutputId(history.acceptedOutputId) ||
        history.acceptedOutputId !== receipt.acceptedOutputId || !/^[0-9a-f]{64}$/.test(history.acceptedHash)) throw Error('receipt')
    const { conversationId } = history
    const raw = await chat.get(`/conversations/${encodeURIComponent(conversationId)}/requests`, {}, options)
    if (controller.signal.aborted) return
    const page = catalogPage(raw, {taskId:task, conversationId, after:'0'})
    if (!page || page.hasMore || !page.entries.some(e => e.request.steps.some(s => s.kind === 'EXECUTE' && s.executionState === 'RESULT_COMMITTED'))) throw Error('catalog')
    result.value = {key:JSON.stringify([identity,epoch,code,task,history.acceptedHash]),history,entries:page.entries}
  } catch {
    if (controller.signal.aborted) return
    failed.value = true
    message.value = identity ? '暂时无法读取该成果，请核对账号或返回使用记录。' : '请登录原账号查看历史成果。'
  }
}, {immediate:true,flush:'sync'})
</script>
<style scoped>
.history-result{box-sizing:border-box;max-width:1080px;margin:0 auto;padding:0 16px 24px;color:#242e2b;overflow:auto;min-height:0}
header{display:flex;align-items:center;gap:12px;flex-wrap:wrap;border-bottom:1px solid #d9e1dc;margin-bottom:16px}
h1{font-size:18px;flex:1}
header span{font-size:13px;color:#52645d}
a,button,.history-result :deep(.bounty-output button){display:inline-flex;align-items:center;color:#21604d;min-height:44px;font:inherit}
button,.history-result :deep(.bounty-output button){border:1px solid #cad8d1;background:#f2f5f2;border-radius:10px;padding:0 14px;cursor:pointer}
.history-result :deep(.file-preview){flex-basis:100%;min-width:0}
</style>
