<template>
  <template v-if="enabled && inline">
    <p v-if="error" role="alert">{{ error }} <button type="button" :disabled="loading" @click="refreshFromUser">重新读取成果</button></p>
    <p v-if="skillResults.error.value" role="alert">{{ skillResults.error.value }} <button type="button" @click="skillResults.refresh">重新读取</button></p>
    <article v-for="result in inlineSkillResults(skillResults.results.value, representedExecutionIds)" :key="result.executionId" class="message-skill-result">
      <span role="status">{{ skillResultStatus(result) }}</span>
      <pre v-if="result.complete && result.data !== null">{{ skillResultDataText(result.data) }}</pre>
      <small v-if="result.complete && result.data !== null">结果已记录；事项是否完成，请以验收状态为准。</small>
    </article>
  </template>
  <section v-else-if="enabled && (acceptance || allItems.length || scopedSteps.length || skillResults.results.value.length || skillResults.error.value)" class="bounty-output-gallery" aria-label="悬赏议事成果">
    <header class="output-gallery-heading">
      <strong>{{ acceptedFile ? '已验收文件' : autoPreview ? '制作成果' : '议事成果' }}</strong>
      <button
        type="button"
        v-if="!autoPreview || error" class="output-refresh hall-output-action"
        :disabled="loading"
        @click="refreshFromUser"
      >重新读取成果</button>
    </header>
    <p v-if="error" role="alert">{{ error }} <button type="button" @click="refreshFromUser">重新读取</button></p>
    <p v-else-if="!displayItems.length && (loading || readOnly || !effectiveTaskCompleted)" role="status">{{ loading ? '正在读取已提交成果…' : readOnly ? '当前已加载记录中暂无文件成果。' : deliveryMessage || '结果完成后会显示在这里。' }}</p>
    <p v-if="skillResults.error.value" role="alert">{{ skillResults.error.value }} <button type="button" @click="skillResults.refresh">重新读取</button></p>
    <article v-for="result in (filesOnly ? [] : skillResults.results.value)" :key="result.executionId" class="bounty-output">
      <span role="status">{{ skillResultStatus(result) }}</span>
      <pre v-if="result.complete && result.data !== null" class="bounty-output-text">{{ skillResultDataText(result.data) }}</pre>
      <small v-if="result.complete && result.data !== null">结果已记录；事项是否完成，请以验收状态为准。</small>
    </article>
    <div v-for="item in displayItems" :key="outputItemKey(item)" class="bounty-output">
      <strong>{{ previewKind(item.contentMimeType) === 'image' ? '图片' : previewKind(item.contentMimeType) === 'audio' ? '音频' : previewKind(item.contentMimeType) === 'text' ? '文本' : '文件' }}</strong>
      <p v-if="item.messageSource" class="bounty-output-text">{{ item.text }}</p>
      <span v-if="!acceptedFile">{{ item.contentMimeType }} · {{ item.byteLength }} 字节</span>
      <button v-if="item.downloadUrl && filePreviewKind(item.contentMimeType, outputDownloadName(item))" type="button" @click="loadPreview(item)">预览</button>
      <button v-if="item.downloadUrl" type="button" @click="downloadOutput(item)">下载</button>
      <p v-if="itemErrors[outputItemKey(item)]" role="alert">{{ itemErrors[outputItemKey(item)] }}</p>
      <FilePreview v-if="previewSources[outputItemKey(item)]" :source="previewSources[outputItemKey(item)]" expandable-image />
      <button
        v-if="!readOnly && !effectiveTaskCompleted"
        type="button"
        class="hall-output-action primary"
        :disabled="reviewBusy || loading"
        @click="$emit('accept-output', item)"
      >验收此版</button>
      <small v-if="item.replaces">改稿关联：{{ item.replaces.outputId }}（原稿仍保留）</small>
      <small v-if="!autoPreview && !readOnly && !effectiveTaskCompleted">需要调整？直接在会话中告诉 Agent。</small>
    </div>
    <p v-if="!acceptedFile && (readOnly || effectiveTaskCompleted)" role="status">{{ readOnly ? '历史成果仅供查看；事项状态以上方为准。' : '事项已完成，此处仅供查看成果。' }}</p>
  </section>
</template>
<script setup>
import FilePreview from '../preview/FilePreview.vue'
import { filePreviewKind } from '../../utils/filePreview.js'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { createApi } from '../../composables/useHttp.js'
import { exactOutputId, outputCatalogItems, outputItemKey, previewKind, scopedExecutionSteps, downloadMimeType, outputDownloadName, currentOutputDelivery, completedTextItem, completedExecutionDelivery } from '../../composables/juyiting/bountyOutputCatalog.js'
import { saveOutputBlob } from '../../utils/outputDownload.js'
import { useHallSkillResults } from '../../composables/juyiting/useHallSkillResults.js'
import { skillResultDataText, skillResultStatus, inlineSkillResults } from '../../composables/juyiting/hallSkillResults.js'

const emit = defineEmits(['catalog-refresh-needed', 'outputs-change', 'accept-output', 'preview-ready'])
const props = defineProps({
  acceptance: { type: Boolean, default: false },
  autoPreview: { type: Boolean, default: false },
  filesOnly: { type: Boolean, default: false },
  acceptedFile: { type: Object, default: null },
  readOnly: { type: Boolean, default: false },
  inline: { type: Boolean, default: false },
  representedExecutionIds: { type: Array, default: () => [] },
  reviewBusy: { type: Boolean, default: false },
  taskCompleted: { type: Boolean, default: false },
  enabled: { type: Boolean, default: false }, request: { type: Object, default: null },
  conversationId: { type: String, default: '' }, identityKey: { type: String, default: '' },
  typedOutcomes: { type: Array, default: () => [] }, conversationGeneration: { type: String, default: '' },
  // Parent supplied the complete, scope-checked catalogPage projection (not request summaries).
  completeRequestCatalog: Boolean,
  catalog: { type: Array, default: () => [] },
  taskVersion: { type: [String, Number], default: '' }, taskId: { type: String, default: '' }
})
const api = createApi('/chat')
const requestSnapshots = ref([])
const skillResults = useHallSkillResults({ api, getContext: () => ({ conversationId: props.conversationId,
  conversationGeneration: props.conversationGeneration, taskId: props.taskId }), getOutcomes: () => props.typedOutcomes,
  getRequests: () => requestSnapshots.value,
  identityKey: () => props.identityKey, enabled: () => props.enabled && !!props.identityKey })
const resultItems = computed(() => skillResults.results.value.flatMap(result => result.outputs))
const allItems = computed(() => [...new Map([...items.value, ...resultItems.value].map(item => [outputItemKey(item), item])).values()])
const allDeliveries = computed(() => {
  const map = new Map(executionDeliveries.value.map(value => [value.outcomeId, value]))
  for (const result of skillResults.results.value) if (result.complete && result.outputs.length && result.reference.progressState === 'COMPLETED')
    map.set(result.reference.outcomeId, { outcomeId: result.reference.outcomeId, finalSha256: result.reference.finalSha256,
      deliveryRelation: result.reference.deliveryRelation, requestId: result.requestId, stepId: result.stepId })
  return [...map.values()]
})
const catalogRequests = computed(() => Array.isArray(props.catalog) && props.catalog.length
  ? props.catalog.map(entry => entry?.request).filter(Boolean)
  : (props.request ? [props.request] : []))
const scopedSteps = computed(() => requestSnapshots.value.flatMap(request => scopedExecutionSteps(request, props.conversationId)))
const executionDeliveries = ref([])
const items = ref([]); const loading = ref(false); const error = ref('')
const previewSources = ref({}); const itemErrors = ref({})

// Submission COMPLETED is not acceptance. Only the authoritative root marks read-only completion.
const effectiveTaskCompleted = computed(() => props.taskCompleted)
const deliveryProjection = computed(() => {
  if (!props.acceptance) return { items: allItems.value, message: '' }
  try { return { items: currentOutputDelivery(allItems.value, allDeliveries.value), message: '' } }
  catch (cause) { return { items: [], message: cause.message } }
})
const displayItems = computed(() => {
  const candidates = deliveryProjection.value.items
  if (props.acceptedFile) {
    const { acceptedOutputId, acceptedHash } = props.acceptedFile
    const matches = candidates.filter(item => !item.messageSource && item.downloadUrl &&
      item.outputId === acceptedOutputId && item.sha256 === acceptedHash)
    return matches.length === 1 ? matches : []
  }
  return props.filesOnly ? candidates.filter(item => !item.messageSource) : candidates
})
const deliveryMessage = computed(() => deliveryProjection.value.message)
watch(allItems, value => emit('outputs-change', value), { immediate: true })
let abort = null; let epoch = 0; let refreshQueued = false
const inFlight = new Set()
// A single, page-local validated read, never a download permission.
let toolRead = null
const readKey = item => JSON.stringify([outputItemKey(item), item.sha256, item.contentMimeType, item.byteLength])
const validRootRequest = () => props.enabled && catalogRequests.value.length > 0 && catalogRequests.value.every(request => exactOutputId(request?.requestId) && request.conversationId === props.conversationId)
const sha256Blob = async blob => Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), byte => byte.toString(16).padStart(2, '0')).join('')
const patchMap = (target, key, value) => { target.value = { ...target.value, [key]: value } }
const cleanup = () => {
  toolRead = null
  epoch++; refreshQueued = false; abort?.abort(); abort = null
  for (const controller of inFlight) controller.abort(); inFlight.clear()
  requestSnapshots.value = []; items.value = []; executionDeliveries.value = []; previewSources.value = {}
  itemErrors.value = {}
  loading.value = false; error.value = ''
}
const fetchRequest = async (requestId, controller) => {
  const response = await api.get(`/requests/${encodeURIComponent(requestId)}`, {}, { autoLoading: false, needAuth: true, signal: controller.signal })
  const value = response
  if (value?.requestId !== requestId || value?.conversationId !== props.conversationId) throw new Error('议事请求范围不匹配')
  return value
}
const pageVisible = () => globalThis.document?.visibilityState !== 'hidden'
const list = async () => {
  if (!validRootRequest() || abort || !pageVisible()) return
  const generation = epoch; const controller = new AbortController(); abort = controller; loading.value = true
  try {
    const ids = [...new Set(catalogRequests.value.map(request => request.requestId))]
    const snapshots = []
    if (props.inline || props.autoPreview || (props.completeRequestCatalog && props.catalog.length)) snapshots.push(...catalogRequests.value)
    else for (const id of ids) snapshots.push(await fetchRequest(id, controller))
    if (generation !== epoch || controller.signal.aborted) return
    requestSnapshots.value = snapshots
    const catalog = []; const deliveries = []
    if (props.taskId && !props.autoPreview) for (const request of snapshots) {
      for (const turn of request.turns || []) {
        if (turn.route !== 'CHAT' || !['FINAL_PERSISTED', 'PUBLISHED'].includes(turn.state)) continue
        let response
        if (props.inline) {
          response = props.typedOutcomes.find(value => value.requestId === request.requestId && value.turnId === turn.turnId)
          // The parent owns these reads. An ordinary CHAT or not-yet-loaded typed
          // projection is not a reason for a second historical scanner.
          if (!response) continue
          // Remove only the two presentation annotations added by the parent.
          response = Object.fromEntries(Object.entries(response).filter(([key]) => !['purpose', 'key'].includes(key)))
        } else try {
          response = await api.get(`/conversations/${encodeURIComponent(props.conversationId)}/requests/${encodeURIComponent(request.requestId)}/typed-outcome`, {},
            { autoLoading: false, needAuth: true, signal: controller.signal })
        } catch (cause) {
          // Authenticated catalog CHAT can predate typed outcomes; it is not a deliverable.
          if ((cause?.status ?? cause?.response?.status) === 404 && !props.typedOutcomes.some(item => item.requestId === request.requestId)) continue
          throw cause
        }
        const outcome = response
        const text = await completedTextItem(outcome, request, turn, props.taskId)
        if (controller.signal.aborted || generation !== epoch) return
        if (text) catalog.push(text)
        if (!props.inline) {
          const delivery = completedExecutionDelivery(response, request, turn, snapshots, props.taskId)
          if (delivery) deliveries.push(delivery)
        }
      }
    }
    for (const step of scopedSteps.value) {
      try {
        const response = await api.get(`/requests/${encodeURIComponent(step.requestId)}/steps/${encodeURIComponent(step.stepId)}/outputs`, {}, { autoLoading: false, needAuth: true, signal: controller.signal })
        const data = response
        const normalized = outputCatalogItems(data, step.requestId, step.stepId)
        if (Array.isArray(data) && normalized.length === data.length) catalog.push(...normalized)
        else if (Array.isArray(data) && data.length) throw new Error('暂时无法读取成果列表，请重新加载。')
      } catch (cause) { if (controller.signal.aborted) return; if (cause?.response?.status !== 404 && cause?.status !== 404) throw cause }
    }
    if (generation !== epoch || controller.signal.aborted) return
    const current = new Map(catalog.map(item => [outputItemKey(item), item.sha256]))
    for (const previous of items.value) {
      const key = outputItemKey(previous)
      if (current.get(key) !== previous.sha256) { const next = { ...previewSources.value }; delete next[key]; previewSources.value = next }
    }
    if (toolRead && !catalog.some(item => readKey(item) === toolRead.key)) toolRead = null
    items.value = catalog; executionDeliveries.value = deliveries; error.value = ''
  } catch (cause) { if (!controller.signal.aborted && generation === epoch) error.value = cause?.message || '读取成果失败' }
  finally {
    if (generation === epoch) {
      abort = null; loading.value = false
      if (refreshQueued) { refreshQueued = false; void list() }
    }
  }
}
const refresh = () => { error.value = ''; if (abort) refreshQueued = true; else void list() }
const refreshFromUser = () => { void skillResults.refresh(); emit('catalog-refresh-needed'); refresh() }
const bytes = async (item, url, mime, signal, reuse = null) => {
  const generation = epoch; const controller = new AbortController(); inFlight.add(controller)
  const cancel = () => controller.abort()
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    // Keep the authenticated download endpoint's acceptance + digest checks.
    // HEAD isn't allowed by the browser CORS policy. A server ignoring Range
    // returns the full body, which must pass the ordinary checks below.
    let meta
    const options = reuse ? { headers: { Range: 'bytes=0-0' }, onSuccess: (_, result) => { meta = result } } : {}
    const response = await api.execute({ url: url.replace(/^\/chat/, ''), method: 'GET', responseType: 'blob', autoLoading: false, needAuth: true, signal: controller.signal, ...options })
    if (controller.signal.aborted || generation !== epoch) return null
    if (!(response instanceof Blob)) throw new Error('暂时无法读取成果内容，请重试。')
    if (reuse && meta?.status === 206) {
      if (response.size !== 1 || meta.headers.etag !== `"${item.sha256}"`) throw Error('成果版本不匹配，请刷新后重试。')
      return reuse
    }
    const blob = response
    if (String(blob.size) !== item.byteLength) throw new Error('成果字节长度与清单不一致，已拒绝使用。')
    if (await sha256Blob(blob) !== item.sha256) throw new Error('成果摘要校验失败，已拒绝使用。')
    if (controller.signal.aborted || generation !== epoch) return null
    if (blob.type !== mime) throw new Error('媒体类型不匹配，已拒绝使用。')
    return blob
  } finally { signal?.removeEventListener('abort', cancel); inFlight.delete(controller) }
}
let previewReadGeneration = 0
const previewSource = (item, url=item.downloadUrl) => {
  const generation = epoch
  const key = outputItemKey(item)
  const sha256 = item.sha256
  const isCurrent = () => generation === epoch && allItems.value.some(value => outputItemKey(value) === key && value.sha256 === sha256)
  return {
    key: JSON.stringify([props.identityKey, props.conversationId, generation, key, sha256, ++previewReadGeneration]),
    filename: outputDownloadName(item), mimeType: item.contentMimeType,
    async load ({ signal }) {
      if (!isCurrent()) throw new DOMException('成果范围已改变', 'AbortError')
      const blob = await bytes(item, url, downloadMimeType(item.contentMimeType), signal)
      if (!blob || !isCurrent()) throw new DOMException('成果范围已改变', 'AbortError')
      return blob
    }
  }
}
const loadPreview = item => {
  if (!item.downloadUrl) return
  patchMap(previewSources, outputItemKey(item), previewSource(item))
}
watch(displayItems, visible => {
  if (!props.autoPreview) return
  const image = visible.find(item => item.downloadUrl && previewKind(item.contentMimeType) === 'image')
  if (image && !previewSources.value[outputItemKey(image)]) loadPreview(image)
}, { flush: 'post' })
const downloadOutput = async item => {
  const key = outputItemKey(item); const generation = epoch
  try {
    const blob = await bytes(item, item.downloadUrl, downloadMimeType(item.contentMimeType))
    if (!blob || generation !== epoch) return
    await saveOutputBlob({ blob, item: { name: outputDownloadName(item) }, isCurrent: () => generation === epoch })
    if (generation !== epoch) return
    patchMap(itemErrors, key, '')
  } catch (cause) { if (generation === epoch) patchMap(itemErrors, key, cause?.message || '下载失败') }
}
watch(() => `${props.enabled}\u0000${props.identityKey}\u0000${props.conversationId}\u0000${props.taskId}\u0000${catalogRequests.value.map(request => request.requestId).join('\u0001')}`, () => {
  cleanup()
  if (validRootRequest()) {
    // Legacy schema-2 edit records remain untouched in session storage. They are not
    // replayed, converted or used to populate a schema-3 follow-up request.
    requestSnapshots.value = catalogRequests.value; void list()
  }
}, { immediate: true, flush: 'sync' })
// A new projection must refresh the list without discarding in-flight write intents.
watch(() => JSON.stringify([props.typedOutcomes, catalogRequests.value.map(request => [request.requestId, request.state, request.stateVersion,
  (request.turns || []).map(turn => [turn.turnId, turn.state, turn.stateVersion]),
  (request.steps || []).map(step => [step.stepId, step.stateVersion, step.executionState])])]), () => { if (validRootRequest()) refresh() })
// Progress can advance after the parent CHAT request is already terminal.
// The parent owns event/reconnect reads; the gallery must not run a second scanner.
watch(effectiveTaskCompleted, completed => {
  if (!completed && validRootRequest()) refresh()
})
const previewSelected = item => {
  const current = allItems.value.find(value => outputItemKey(value) === outputItemKey(item) && value.sha256 === item.sha256)
  if (!current) return
  emit('preview-ready', { item: current, text: current.messageSource ? current.text : '', source: current.messageSource ? null : previewSource(current) })
}
async function readToolPreview(outputId){
  const match=displayItems.value.filter(item=>item.outputId===outputId && item.previewUrl && ['image/png','image/jpeg','image/webp'].includes(item.contentMimeType))
  if(match.length!==1)throw Error('未找到当前成果')
  const item = match[0], key = readKey(item)
  if (toolRead?.key === key) return toolRead.pending
  const pending = previewSource(item, item.previewUrl).load({})
  if (Number(item.byteLength) <= 8 * 1024 * 1024) toolRead = { key, pending }
  try { return await pending }
  catch (error) {
    if (toolRead?.pending === pending) toolRead = null
    throw error
  }
}
async function saveToolOutput(id) {
  const matches = () => displayItems.value.filter(item => item.outputId === id && item.downloadUrl)
  const match = matches()
  if (match.length !== 1) throw Error('未找到当前成果')
  const item = match[0], key = readKey(item), generation = epoch
  const isCurrent = () => generation === epoch && matches().length === 1 && readKey(matches()[0]) === key
  const pending = toolRead?.key === key && toolRead.pending
  // Preview failure cannot deny a valid download. Never retry an authorization failure.
  const cached = pending ? await pending.catch(() => null) : null
  if (!isCurrent()) throw Error('事项已切换')
  const blob = await bytes(item, item.downloadUrl, downloadMimeType(item.contentMimeType), undefined, cached)
  if (!blob || !isCurrent()) throw Error('事项已切换')
  await saveOutputBlob({ blob, item: { name: outputDownloadName(item) }, isCurrent })
}
defineExpose({ saveToolOutput,readToolPreview,refreshFiles: refresh, previewSelected, loading, refresh: refreshFromUser })
const onVisibility = () => {
  if (pageVisible() && validRootRequest()) refresh()
}
document.addEventListener('visibilitychange', onVisibility)
onBeforeUnmount(() => { document.removeEventListener('visibilitychange', onVisibility); cleanup(); skillResults.dispose(); emit('outputs-change', []) })
</script>
<style scoped>
.message-skill-result { min-width: 0; padding: 8px 12px; overflow-wrap: anywhere; }
.message-skill-result pre { white-space: pre-wrap; overflow-wrap: anywhere; }
.bounty-output-gallery { display: grid; gap: 8px; padding: 10px; background: #f7fbf7; }
.bounty-output { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; border: 1px solid #c9d9d2; border-radius: 7px; padding: 8px; }
.bounty-output img { display: block; max-width: min(100%, 400px); max-height: 360px; object-fit: contain; }
.bounty-output audio, .bounty-output-text, .bounty-output > p { flex-basis: 100%; max-width: 100%; }
.bounty-output-text { white-space: pre-wrap; overflow-wrap: anywhere; }
.output-gallery-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; }
.hall-output-action { min-height: 44px; padding: 9px 14px; border: 1px solid var(--hall-brand, #923f30); border-radius: 8px; background: var(--hall-surface, #fffefa); color: var(--hall-brand, #923f30); font: inherit; font-weight: 500; cursor: pointer; }
.hall-output-action.primary { background: var(--hall-brand, #923f30); color: #fffefa; }
.hall-output-action:hover:not(:disabled) { background: #f6eee8; border-color: #793326; }
.hall-output-action.primary:hover:not(:disabled) { background: #793326; }
.hall-output-action:focus-visible { outline: 3px solid #923f3080; outline-offset: 3px; }
.hall-output-action:disabled { opacity: .55; cursor: not-allowed; }
</style>
