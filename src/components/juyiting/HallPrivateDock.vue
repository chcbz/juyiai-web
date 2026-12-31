<template>
  <div v-show="!suspended" class="private-dock">
    <Teleport :to="launcherHost" :disabled="!launcherHost">
      <button v-show="!open && !suspended" ref="launcher" class="pm-launch" :class="{ inline: launcherHost }" type="button" title="密议" :aria-label="total ? `打开密议，${total} 条未读` : '打开密议'"
        :aria-expanded="open" aria-haspopup="dialog" :style="launcherHost ? null : position" @click="launch" @pointerdown="beginDrag" @pointermove="moveDrag"
        @pointerup="endDrag" @pointercancel="endDrag">
        <span v-if="total" class="pm-count">{{ total }}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18 3 21l1-6a9 8 0 1 1 3 3Z"/><path d="M8 9h8m-8 4h5"/></svg>
      </button>
    </Teleport>
    <div v-show="open" class="pm-shade" @click.self="close">
      <section ref="dialog" class="pm-sheet" :class="{ full }" role="dialog" aria-modal="true" aria-label="密议" tabindex="-1"
        @keydown="onKey">
        <div class="pm-handle" aria-hidden="true" @pointerdown="beginSwipe" @pointerup="endSwipe"></div>
        <header>
          <button v-if="inChat && (agents.length > 1 || total)" type="button" aria-label="返回好汉列表" @click="showList">
            <svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>
          </button>
          <span v-if="inChat" class="pm-face" :style="services.portraitStyle(current)"></span>
          <strong>{{ picking ? '选择密议好汉' : inChat ? name(current) : '密议' }}</strong>
          <button v-if="canSwitch" type="button" aria-label="切换制作好汉" @click="switchMaker">切换</button>
          <button type="button" :aria-label="full ? '还原密议' : '全屏密议'" @click="full = !full">
            <svg viewBox="0 0 24 24"><path :d="full ? 'M3 9h6V3m12 6h-6V3M3 15h6v6m12-6h-6v6' : 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6'"/></svg>
          </button>
          <button type="button" aria-label="收起密议" @click="close"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg></button>
        </header>
        <p v-if="loading" role="status">正在读取好汉名册…</p>
        <p v-else-if="error" role="alert">名册暂时无法读取。<button type="button" @click="emit('retry')">重试</button></p>
        <p v-else-if="!agents.length">还没有可密议的好汉。<button type="button" @click="navigate('roster')">前往名册</button></p>
        <p v-if="ready && stale" role="status">密议状态未同步。<button type="button" @click="refresh">重试</button></p>
        <div v-if="ready && picking" class="pm-list pm-makers">
          <p>{{ entry.reference.title }} · 只带入草稿，不会自动发送。</p>
          <p v-if="entry.unknown">部分好汉的技能待核对，仅列出已确认的好汉。</p>
          <p v-if="!candidates.length" role="status">制作好汉已不可用，请返回兵工坊重试。</p>
          <div v-for="a in candidates" :key="a.agentId" class="pm-row">
            <button type="button" @click="selectMaker(a.agentId)">
              <span class="pm-face" :style="services.portraitStyle(a)"></span><b>{{ name(a) }}</b>
            </button>
          </div>
        </div>
        <div v-show="ready && !inChat && !picking" class="pm-list">
          <input v-model.trim="query" type="search" placeholder="搜索我的好汉" aria-label="搜索我的好汉" />
          <p v-if="!results.length">没有找到好汉。<button type="button" @click="query = ''">清除搜索</button></p>
          <div v-for="agent in results" :key="agent.agentId">
          <div class="pm-row">
            <button type="button" @click="choose(agent)">
              <span class="pm-face" :style="services.portraitStyle(agent)"></span>
              <b>{{ name(agent) }}</b><small v-if="session.hasDraft(agent.agentId) || hasInputs(agent.agentId)">草稿</small>
            </button>
            <button v-if="count(agent.agentId)" type="button" :aria-label="`查看${name(agent)}的未读话头`"
              :aria-expanded="expanded === agent.agentId" @click="expanded = expanded === agent.agentId ? '' : agent.agentId">
              <span class="pm-count">{{ count(agent.agentId) }}</span>
            </button>
            <button type="button" :aria-label="`${pins.has(agent.agentId) ? '取消置顶' : '置顶'}${name(agent)}`"
              :aria-pressed="pins.has(agent.agentId)" :disabled="syncing" :title="enabled ? '跨设备同步' : '仅本次停留有效'" @click="togglePin(agent.agentId)">
              <svg viewBox="0 0 24 24"><path d="M9 3h6l-1 7 4 5H6l4-5Zm3 12v6"/></svg>
            </button>
          </div>
          <div v-if="expanded === agent.agentId" class="pm-unread">
            <button v-for="t in threads(agent.agentId)" :key="t.conversationId" type="button" @click="choose(agent, t.conversationId)">
              <b>{{ threadTitle(agent.agentId, t) }}</b><small>{{ t.unreadCount }} 条未读</small>
            </button>
          </div>
          </div>
        </div>
        <p v-if="inChat && pageBusy" role="status">原页面正在处理议事，完成后可发送密议。</p>
        <div v-if="inChat && subject && !restoring" class="pm-subject">
          <b>{{ contentTitle }}</b>
          <button v-if="readFailed" type="button" @click="readContent">重新核对</button>
          <button v-if="snapshot?.preview" type="button" :aria-expanded="preview" @click="preview = !preview">{{ preview ? '收起预览' : '预览' }}</button>
          <button type="button" @click="choose(current)">回普通密议</button>
        </div>
        <div v-if="inChat && snapshot?.preview && preview" class="pm-sandbox">
          <CodeToolFrame :key="snapshot.draftSha" :title="snapshot.title" :files="snapshot.preview" />
        </div>
        <PrivateDiscussionPanel v-if="current" v-show="inChat" ref="panel" embedded-private
          :key="slotKey" :initial-private-inputs="views.get(slotKey)?.inputs"
          :identity-scope="identityScope" :identity-epoch="services.apiStore.authorizationGeneration"
          :selected-agent="current" :target-text="name(current)" :scope-hint="`agent:${current.agentId}`"
          :mention-label="name" :sender-text="chat.senderText" :draft="note" @update:draft="updateNote"
          :has-private-reference="Boolean(chat.draftReference)"
          :conversation-id="chat.conversationId" :conversation-load-error="failed || chat.conversationLoadError"
          :private-send-blocked="Boolean(checking || readFailed || reading || review || conflict || command || pageBusy || failed || chat.conversationLoadError || chat.conversationHistoryLoading)"
          :conversation-busy="checking || chat.isConversationBusy || restoring || !ready"
          :conversation-history="chat.conversationHistory" :conversation-history-loading="chat.conversationHistoryLoading"
          :conversation-history-error="chat.conversationHistoryError" :conversation-history-has-more="chat.conversationHistoryHasMore"
          :conversation-history-deleting-id="chat.conversationHistoryDeletingId" :connection-status="chat.chatConnectionStatus"
          :messages="chat.messages" :message-windows="chat.messageWindows" :message-window-loading="chat.messageWindowLoading"
          :message-window-errors="chat.messageWindowErrors" :message-page-has-more="chat.messagePageHasMore"
          :message-page-loading="chat.messagePageLoading" :message-page-error="chat.messagePageError"
          :is-awaiting-reply="chat.isAwaitingReply" :is-streaming="chat.isStreaming" :event-stream-recovering="chat.eventStreamRecovering"
          :pending-agent-name="chat.pendingAgentName" :deliberation-status="chat.deliberationStatus"
          :durable-cancel-target="chat.durableCancelTarget" :reply-cancellation-state="chat.replyCancellationState"
          @retain-message-windows="chat.retainMessageWindows" @load-message-window="chat.loadMessageWindow"
          @load-older-messages="chat.loadOlderHallMessages" @cancel-deliberation="chat.cancelDeliberation"
          @load-history="chat.loadHallConversationHistory()" @load-more-history="chat.loadMoreHallConversationHistory"
          @new-conversation="session.start" @select-conversation="session.select" @delete-conversation="removeThread"
          @load-messages="session.refresh" @retry-conversation="session.refresh" @send-message="sendChecked"
          @open-workspace="navigate('workspace')">
          <template v-if="chat.draftReference && !conflict && !readFailed" #empty="{ locked }">
            <div class="pm-suggestions">
              <p>{{ chat.draftReference.idea ? `想让「${chat.draftReference.title}」帮你解决什么问题？` : `你想改进「${chat.draftReference.title}」的哪个地方？` }}</p>
              <template v-if="!note">
                <button v-for="action in chat.draftReference.idea ? ['梳理需求','设计操作步骤'] : ['优化操作体验','增加功能','检查现有问题']"
                  :key="action" type="button" :disabled="locked" @click="!note && !locked && updateNote(`请帮我${action}，先给建议。`)">{{ action }}</button>
              </template>
            </div>
          </template>
          <template #draft-reference>
            <div v-if="chat.draftReference" :key="chat.draftReference.text" class="pm-tool-card">
              <details>
                <summary>
                  <b>{{ chat.draftReference.title }}</b>
                  <small>工具草稿 · 第 {{ chat.draftReference.revision }} 版 · 查看发送说明</small>
                </summary>
                <div tabindex="0">{{ chat.draftReference.text }}</div>
              </details>
              <button v-if="chat.draftReference.idea && note.trim() && !review && !conflict" type="button" class="pm-append"
                :disabled="checking || !resumable || occupied || pageBusy || (command && !command.text)"
                @click="prepareEdit">{{ command ? '仅补入草稿' : '补入草稿' }}</button>
              <button type="button" aria-label="移除工具草稿" title="移除工具草稿，保留补充文字"
                :disabled="checking || restoring || chat.isConversationBusy || occupied" @click="chat.setDraft(note)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
              </button>
            </div>
            <div v-if="conflict" class="pm-conflict" role="status">
              <span>草稿已更新，未覆盖新版。{{ review ? '核对新版时可对照上次编辑。' : '补充文字已保留。' }}</span>
              <button type="button" :disabled="checking || pageBusy || !resumable" @click="reloadIdea">核对新版</button>
            </div>
            <div v-if="review" class="pm-review">
              <small v-if="review.previous">上次编辑（未提交）：{{ review.previous }}</small>
              <small>原简介：{{ review.before || '未填写' }}</small>
              <label>修改后 · 仅保存简介，不发消息<textarea v-model="review.description" :disabled="checking" rows="3"></textarea></label>
              <small>{{ review.description.length }}/1200</small>
              <button type="button" :disabled="checking" @click="review = null">取消</button>
              <button type="button" :disabled="checking || conflict || !review.description.trim() || review.description.length > 1200 || review.description.trim() === review.before.trim()" @click="saveEdit">确认补入</button>
            </div>
          </template>
        </PrivateDiscussionPanel>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, provide, reactive, ref, shallowRef, toRef, watch } from 'vue'
import { hallPageReturnKey } from '../../composables/juyiting/useHallPageReturn.js'
import { trapPanelFocus } from '../../composables/juyiting/useHallPanels.js'
import { isPrivateDockAgent, usePrivateDockSession } from '../../composables/juyiting/usePrivateDockSession.js'
import { usePrivateInbox } from '../../composables/juyiting/usePrivateInbox.js'
import PrivateDiscussionPanel from './PrivateDiscussionPanel.vue'

const CodeToolFrame = defineAsyncComponent(() => import('../tools/CodeToolFrame.vue'))
const props = defineProps({ roster: Array, services: Object, launcherHost: Object, identityScope: String, suspended: Boolean,
  loading: Boolean, error: Boolean, pageBusy: Boolean })
const emit = defineEmits(['retry', 'roster', 'workspace'])
provide(hallPageReturnKey, null)
const launcher = ref(null), dialog = ref(null), panel = ref(null)
const open = ref(false), full = ref(false), listing = ref(true), query = ref('')
const pins = reactive(new Set()), visited = new Set()
const agents = shallowRef([])
const ready = computed(() => !props.loading && !props.error)
const checking = ref(false), review = ref(null), conflict = ref(false)
const occupied = computed(() => checking.value || Boolean(panel.value?.materialPending))
const name = props.services.portraitShortName
const session = usePrivateDockSession({ agents, services: props.services, identityScope: toRef(props, 'identityScope'), occupied,
  blocked: computed(() => props.pageBusy || props.suspended || !ready.value || !open.value || listing.value) })
const { conversationAgent: current, failed, loading: restoring } = session
const chat = reactive(session.chat)
const inChat = computed(() => ready.value && !listing.value && Boolean(current.value))
// Each mounted editor belongs to exactly one subject/thread (including the empty slot).
// Snapshot the outgoing DOM before Vue hides or replaces it, never from a hidden box.
const views = reactive(new Map())
const keyFor = (id, thread, slot = '') => JSON.stringify([id, thread || '', thread ? '' : slot])
const slotKey = computed(() => current.value && keyFor(current.value.agentId, chat.conversationId, chat.emptySlot))
const visible = computed(() => open.value && inChat.value && !props.suspended)
const hasInputs = id => Boolean(current.value?.agentId === id && panel.value?.materialOccupied) ||
  [...views].some(([key, view]) => key !== slotKey.value && view.id === id && view.inputs.length)
watch([slotKey, visible], ([key, shown], [oldKey, wasShown]) => {
  if (!oldKey) return
  const [id, thread] = JSON.parse(oldKey)
  if (!visited.has(id)) return
  // First send adopts the empty slot. It is not history navigation.
  if (!thread && id === current.value?.agentId && chat.conversationId && chat.selectedHallConversationId !== chat.conversationId) {
    views.delete(oldKey)
    return
  }
  // A temporary empty slot can be mounted while history resolves. Its DOM
  // has not restored selection yet. Keep the last confirmed position instead.
  const previous = views.get(oldKey)
  const view = previous || (wasShown && panel.value?.captureView?.())
  if (view && (!shown || key !== oldKey)) {
    // An upload may have completed after the list hid this editor.
    views.set(oldKey, { ...view, id, inputs: panel.value.materialDraft().inputs })
  }
})
const resumable = computed(() => visible.value && !restoring.value && !chat.isConversationBusy && !chat.conversationLoadError)
watch([slotKey, visible, resumable], async ([key, shown, ready], _, onCleanup) => {
  if (!shown || !ready || !views.has(key)) return
  let stale = false
  onCleanup(() => { stale = true })
  await nextTick()
  if (stale || key !== slotKey.value || !resumable.value) return
  panel.value?.resumeView?.(views.get(key))
  views.delete(key)
}, { flush: 'post' })
async function removeThread (thread) {
  const id = current.value?.agentId
  if (await session.remove(thread)) views.delete(keyFor(id, thread))
}
const results = computed(() => agents.value.filter(a => name(a).toLowerCase().includes(query.value.toLowerCase()))
  .sort((a, b) => Number(pins.has(b.agentId)) - Number(pins.has(a.agentId))))
const expanded = ref('')
const { subject } = session
const preview = ref(false), snapshot = shallowRef(null), readFailed = ref(false), reading = ref(false)
const sourceFor = kind => props.services.contentSources?.[kind] || (kind === 'TOOL_DRAFT' ? props.services.draftSource : null)
const subjectLabel = value => value?.kind === 'WORKSPACE_VERSION' ? `资料 · 第 ${value.version} 版` : value?.kind === 'TOOL_DRAFT' ? '工具草稿' : '关联内容'
const contentTitle = computed(() => {
  if (reading.value) return '正在核对内容…'
  if (readFailed.value) return '暂未核对内容'
  if (chat.draftReference && !conflict.value) return '工具密议'
  const d = snapshot.value || chat.draftReference
  return d ? `${d.title} · 第 ${d.revision} 版` : subjectLabel(subject.value)
})
function threadTitle (id, thread) {
  const value = session.linked(id, thread.conversationId)
  return (value ? subjectLabel(value) + ' · ' : '') + (thread.title || '密议')
}
let readController
async function readContent () {
  const value = subject.value, source = sourceFor(value?.kind)
  if (!source?.read || !current.value || !ready.value || failed.value || chat.conversationLoadError) return
  readController?.abort()
  const ctrl = new AbortController(), epoch = props.services.apiStore.authorizationGeneration
  readController = ctrl
  reading.value = true
  const live = () => !ctrl.signal.aborted && epoch === props.services.apiStore.authorizationGeneration && ready.value
  try {
    const result = await source.read(value, ctrl.signal)
    if (!live()) return
    const previous = snapshot.value || chat.draftReference
    if (previous && (Number(result.revision) < Number(previous.revision) ||
        (String(result.revision) === String(previous.revision) && previous.draftSha !== result.draftSha))) throw Error('stale')
    result.apply()
    readFailed.value = false
    snapshot.value = result
    if (previous && Number(result.revision) > Number(previous.revision)) {
      if (chat.draftReference) conflict.value = true
      props.services.showToast(`已读取第 ${result.revision} 版草稿`)
    }
  } catch {
    if (live()) { readFailed.value = true; snapshot.value = null }
  } finally { if (live()) reading.value = false }
}
watch([slotKey, ready, () => props.identityScope, () => props.services.apiStore.authorizationGeneration], ([key, ok, scope, epoch], [oldKey, wasReady, oldScope, oldEpoch]) => {
  readController?.abort()
  reading.value = readFailed.value = false
  // Keep an open preview through first-send adoption, never through navigation.
  if (key && oldKey && ok && wasReady && scope === oldScope && epoch === oldEpoch &&
      chat.conversationId && chat.selectedHallConversationId !== chat.conversationId && chat.isConversationBusy && subject.value &&
      JSON.parse(oldKey)[0] === current.value.agentId && !JSON.parse(oldKey)[1]) return
  preview.value = false
  snapshot.value = null
}, { flush: 'sync' })
watch([session.settled, () => chat.selectedHallConversationId, restoring, ready, () => chat.conversationLoadError], () => {
  if ((chat.conversationId || chat.draftReference?.idea === false) && !restoring.value) readContent()
}, { flush: 'post' })
onBeforeUnmount(() => readController?.abort())
const { total, count, threads, enabled, syncing, stale, refresh, togglePin } = usePrivateInbox({
  services: props.services, agents, ready, open, listing, identity: toRef(props, 'identityScope'), current, chat, dialog, active: computed(() => resumable.value && !reading.value && !readFailed.value && !failed.value), pins
})
const focusSheet = () => nextTick(() => { if (open.value) dialog.value?.focus({ preventScroll: true }) })
let entryGeneration = 0
let returnFocus = null
// A named entry is not a launcher click: never fall back to a different agent.
function openFor (id, content) {
  const agent = agents.value.find(a => a.agentId === id)
  if (!agent || props.suspended || !ready.value) {
    props.services.showToast('暂时无法打开这位好汉的密议，请稍后重试。')
    return false
  }
  if (!choose(agent, undefined, content)) return false
  if (!open.value) returnFocus = document.activeElement
  open.value = true
  return true
}
const note = computed(() => chat.draftReference ? chat.draft.slice(chat.draftReference.text.length + 1) : chat.draft)
// An explicit author command is never forwarded as an ordinary chat message.
const command = computed(() => {
  if (!chat.draftReference?.idea) return null
  const match = /^补入草稿[：:]([\s\S]*)$/u.exec(note.value.trim())
  return match ? { text: match[1].trim() } : null
})
let operation
function stopCheck () { operation?.abort(); operation = null; checking.value = false }
function invalidateEdit () { stopCheck(); review.value = null; conflict.value = false }
watch(visible, stopCheck, { flush: 'sync' })
watch([slotKey, () => props.identityScope, () => chat.draftReference, note, () => props.services.apiStore.authorizationGeneration], invalidateEdit, { flush: 'sync' })
onBeforeUnmount(invalidateEdit)
async function checked (action) {
  const ref = chat.draftReference, source = props.services.draftSource
  if (!ref || !source || !resumable.value || occupied.value || props.pageBusy) return
  const ctrl = new AbortController(), agent = current.value, original = note.value
  operation = ctrl; checking.value = true
  const live = () => !ctrl.signal.aborted && current.value?.agentId === agent.agentId && visible.value && chat.draftReference === ref && original === note.value
  try {
    const apply = await action(source, ref, agent, ctrl.signal, original)
    if (live()) apply()
  } catch (e) {
    if (live() && e?.code === 'DRAFT_CHANGED') conflict.value = true
    if (live()) props.services.showToast(e.message || '未能核对草稿，请稍后重试。')
  } finally { if (operation === ctrl) { operation = null; checking.value = false } }
}
function reloadIdea () {
  return checked(async (source, ref, agent, signal, original) => {
    const text = command.value?.text ?? original.trim()
    const { latest, preview } = await source.latest(ref, agent, signal, text)
    const previous = review.value?.description
    return () => {
      chat.setDraft(latest.text + (original ? `\n${original}` : ''), { reference: latest })
      if (preview) review.value = { ...preview, previous }
      props.services.showToast('已读取新版，请核对后再操作。')
    }
  })
}
function prepareEdit () {
  if (conflict.value) return
  return checked(async (source, ref, agent, signal, original) => {
    const explicit = command.value
    const preview = await source.prepare(ref, agent, signal, explicit?.text ?? original)
    if (explicit && explicit.text && !panel.value?.materialOccupied && preview.description.length <= 1200) {
      return commitEdit(source, ref, agent, signal, preview.description)
    }
    return () => { review.value = preview }
  })
}
function saveEdit () {
  if (!review.value || conflict.value) return
  return checked((source, ref, agent, signal) => commitEdit(source, ref, agent, signal, review.value.description))
}
async function commitEdit (source, ref, agent, signal, description) {
  const reference = await source.save(ref, agent, signal, description)
  return () => { snapshot.value = null; chat.setDraft(reference.text, { reference }); props.services.showToast('已补入草稿，未发送消息。') }
}
function sendChecked (input) {
  if (checking.value || reading.value || readFailed.value || review.value || conflict.value || command.value) return false
  if (!chat.draftReference || !props.services.draftSource) return session.send(input)
  return checked(async (source, ref, agent, signal) => {
    await source.resolve(ref, agent, signal)
    return () => { checking.value = false; session.send(input) }
  })
}
function updateNote (value) {
  const reference = chat.draftReference
  chat.setDraft(reference ? reference.text + (value ? `\n${value}` : '') : value, { reference })
}
const entry = shallowRef(null), picking = ref(false)
const candidates = computed(() => {
  const e = entry.value
  return e?.live() ? agents.value.filter(a => e.makerIds.includes(a.agentId) && e.permitted(a.agentId)) : []
})
const canSwitch = computed(() => inChat.value && chat.draftReference && !restoring.value && !occupied.value &&
  entry.value?.reference.code === chat.draftReference.code && candidates.value.length > 1)
function openMaker (intent, live, permitted) {
  if (!live() || props.suspended || !ready.value) {
    props.services.showToast('暂时无法打开密议，请稍后重试。')
    return false
  }
  entry.value = { ...intent, live, permitted }
  if (intent.targetAgentId) return selectMaker(intent.targetAgentId)
  if (!open.value) returnFocus = document.activeElement
  open.value = true
  showList()
  picking.value = true
  return true
}
function switchMaker () {
  const reference = chat.draftReference
  entry.value = { ...entry.value, reference, instruction: reference.text }
  showList()
  picking.value = true
}
function selectMaker (id) {
  const e = entry.value
  if (!e?.live() || !candidates.value.some(a => a.agentId === id)) {
    props.services.showToast('制作好汉已不可用，请返回兵工坊重试。')
    return false
  }
  return prefillTool(id, e.instruction, () => entry.value === e && e.live() && candidates.value.some(a => a.agentId === id), e.reference)
}
async function prefillTool (id, instruction, sourceCurrent = () => true, tool = null) {
  return prefillContent(id, tool?.code ? { kind: 'TOOL_DRAFT', id: tool.code } : null, instruction, sourceCurrent, [], tool)
}
async function prefillContent (id, content, instruction, sourceCurrent = () => true, incoming = [], tool = null) {
  if (typeof instruction !== 'string' || !instruction.trim() || !sourceCurrent() || !openFor(id, content)) return false
  const ticket = entryGeneration
  await session.whenRestored()
  await nextTick()
  const currentEntry = () => ticket === entryGeneration && sourceCurrent() && visible.value && current.value?.agentId === id &&
    !restoring.value && !failed.value && !chat.conversationLoadError && !chat.isConversationBusy && !occupied.value
  if (!currentEntry() || !panel.value) {
    if (ticket === entryGeneration && visible.value) props.services.showToast('暂未带入内容，请在密议就绪后从原页面重试。')
    return false
  }
  const inputs = panel.value.materialDraft().inputs
  const reference = tool?.title && tool.revision && tool.code
    ? { title: tool.title, revision: tool.revision, code: tool.code, text: instruction, draftSha: tool.draftSha, idea: tool.idea } : null
  const previous = chat.draftReference
  if (previous && previous.text === instruction && previous.code === reference?.code &&
      previous.revision === reference.revision && previous.title === reference.title) return true
  if (!previous && chat.draft === instruction && JSON.stringify(inputs) === JSON.stringify(incoming)) return true
  if ((chat.draft || inputs.length) && !globalThis.confirm?.('这段密议已有未发送的文字或资料。替换为本次内容？取消会保留原稿。')) return false
  if (!currentEntry() || !panel.value.applyMaterialDraft(incoming)) return false
  chat.setDraft(instruction, { reference })
  if (reference && !reference.idea && !reading.value) readContent()
  props.services.showToast('已带入内容，请确认后发送。')
  return true
}
function choose (agent, thread, content) {
  if (!ready.value || !session.choose(agent.agentId, thread, content)) return
  entryGeneration++
  picking.value = false
  visited.add(agent.agentId)
  listing.value = false
  focusSheet()
  return true
}
function showList () { picking.value = false; entryGeneration++; listing.value = true; query.value = ''; focusSheet() }
function launch (event) {
  if (dragged && event.detail) return
  open.value = true
  if (total.value) return showList()
  if (!inChat.value && ready.value && agents.value.length === 1) choose(agents.value[0])
  else focusSheet()
}
function close () {
  if (!open.value) return false
  entryGeneration++
  picking.value = false
  open.value = full.value = false
  const target = returnFocus
  returnFocus = null
  nextTick(() => {
    if (!props.suspended && !open.value) (target?.isConnected && target !== document.body ? target : launcher.value)?.focus({ preventScroll: true })
  })
  return true
}
function navigate (target) { close(); emit(target) }
function back () {
  if (full.value) { full.value = false; return true }
  return close()
}
function onKey (event) {
  if (event.defaultPrevented) return
  if (event.key === 'Escape') { event.stopPropagation(); back() }
  else trapPanelFocus(event, dialog.value)
}
watch(() => props.suspended, value => { if (value) close() })
watch([ready, () => props.roster], ([ok, roster]) => {
  if (!ok) return
  const next = roster.filter(isPrivateDockAgent)
  const allowed = new Set(next.map(a => a.agentId))
  const lostCurrent = current.value && !allowed.has(current.value.agentId)
  for (const id of pins) if (!allowed.has(id)) pins.delete(id)
  for (const id of visited) {
    if (allowed.has(id)) continue
    visited.delete(id)
    session.revoke(id)
    for (const [key, view] of views) if (view.id === id) views.delete(key)
  }
  agents.value = next
  if (lostCurrent) { invalidateEdit(); if (!picking.value) showList() }
  else if (open.value && !picking.value && next.length === 1 && !current.value) choose(next[0])
}, { immediate: true })
onBeforeUnmount(() => { entryGeneration++; session.dispose() })
const sending = computed(() => chat.isSubmitting || chat.isAwaitingReply || chat.isStreaming || Boolean(chat.activeRequest && chat.isConversationBusy))
defineExpose({ openMaker, collaborator: session.collaborator, openFor, prefillTool, prefillContent, back, sending, hasWork: computed(() => sending.value || panel.value?.materialOccupied || chat.hasUnsentText || [...views.values()].some(view => view.inputs.length)) })

const position = ref({})
let drag, dragged = false, startY
function beginDrag (event) {
  if (event.button !== 0) return
  dragged = false
  if (props.launcherHost) return
  drag = { x: event.clientX, y: event.clientY, id: event.pointerId }
  event.currentTarget.setPointerCapture(event.pointerId)
}
function moveDrag (event) {
  if (!drag || drag.id !== event.pointerId) return
  if (!dragged && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return
  dragged = true
  position.value = { top: `clamp(12px, ${event.clientY - 24}px, 100% - 118px)`, bottom: 'auto',
    left: `clamp(12px, ${event.clientX - 24}px, 100% - 60px)`, right: 'auto' }
}
function endDrag (event) {
  if (drag && dragged) {
    const height = event.currentTarget.parentElement.clientHeight || window.innerHeight
    position.value = { ...position.value, left: event.clientX < window.innerWidth / 2 ? '12px' : 'calc(100% - 60px)',
      top: `clamp(12px, ${(event.clientY - 24) * 100 / height}%, 100% - 118px)` }
  }
  drag = null
}
function beginSwipe (event) { startY = event.clientY; event.currentTarget.setPointerCapture(event.pointerId) }
function endSwipe (event) {
  if (event.clientY < startY - 36) full.value = true
  if (event.clientY > startY + 36) { if (full.value) full.value = false; else close() }
}
</script>

<style scoped>
.private-dock { position: fixed; z-index: 80; inset: 0 0 auto; height: var(--hall-visual-height, 100dvh); pointer-events: none; color: #482f20; }
.pm-launch, header button, .pm-row button, p button { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; min-width: 44px; border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; }
svg { width: 21px; height: 21px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.pm-launch { pointer-events: auto; position: absolute; bottom: max(18%, 110px); right: 16px; width: 48px; height: 48px; border-radius: 50%; background: #fffaf0; color: #a33724; border: 1px solid #d9b88d; box-shadow: 0 4px 16px #49251430; touch-action: none; }
.pm-count { display:inline-block; padding:2px 6px; border-radius:12px; color:#fff; background:#ab3424; font:600 12px/16px system-ui; }
.pm-launch .pm-count { position:absolute; top:-5px; right:-5px; }
.pm-unread button { width:100%; display:flex; align-items:center; gap:8px; min-height:44px; padding:0 12px 0 48px; color:inherit; font:inherit; background:#f8eedf; border:0; cursor:pointer; }
.pm-launch.inline { position: relative; inset: auto; width: 44px; height: 44px; padding: 0; background: transparent; border: 0; box-shadow: none; touch-action: manipulation; }
.pm-launch.inline .pm-count { top: 0; right: 0; }
.pm-launch svg { width: 26px; height: 26px; }
.pm-shade { position: absolute; inset: 0; pointer-events: auto; background: #38201016; }
.pm-sheet { display: flex; flex-direction: column; position: absolute; bottom: 18px; right: 18px; width: 416px; height: min(720px, 100% - 36px); overflow: hidden; border-radius: 18px; border: 1px solid #d9ba94; background: #fffaf0; box-shadow: 0 12px 46px #391d1133; outline: none; }
header, .pm-row { display: flex; align-items: center; padding: 4px 8px; border-bottom: 1px solid #79572f21; }
strong, b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; flex: 1; }
strong { padding-left: 10px; font-size: 17px; }
.pm-list { overflow: auto; overscroll-behavior: contain; padding: 12px; }
.pm-list input { box-sizing: border-box; width: 100%; min-height: 44px; border: 1px solid #d8baa1; border-radius: 12px; background: #fffdf8; padding: 0 14px; font: inherit; color: inherit; }
.pm-row button:first-child { min-width: 0; flex: 1; gap: 12px; padding: 8px 0; }
.pm-row button[aria-pressed=true] svg { fill: #f4c9a2; }
.pm-face { flex: 0 0 36px; height: 36px; border-radius: 50%; background: #f2e0c3 no-repeat center; }
p { margin: 6px 14px; font-size: 14px; }
p button, small, [aria-pressed=true], header button:hover { color: #a33724; }

.pm-subject { display:flex; align-items:center; padding:0 10px; gap:6px; background:#f8eedf; font-size:13px; }
.pm-subject button { min-height:40px; color:#9c3322; background:none; border:0; font:inherit; cursor:pointer; }
.pm-sandbox { height:32%; min-height:0; overflow:hidden; }
.pm-sandbox :deep(iframe) { width:100%; height:100%; border:0; background:white; }
.pm-tool-card { display:flex; align-items:flex-start; margin:0 0 6px; padding:7px 8px 7px 12px; background:#f9f2e8; border-left:3px solid #a33b28; border-radius:8px; color:#482f20; }
.pm-tool-card details { min-width:0; flex:1; }
.pm-tool-card summary { cursor:pointer; list-style:none; }
.pm-tool-card b,.pm-tool-card small { display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.pm-tool-card b { font-size:14px; line-height:22px; }
.pm-tool-card small { font-size:12px; color:#87533b; }
.pm-tool-card details div { overflow:auto; max-height:14vh; white-space:pre-wrap; overflow-wrap:anywhere; font-size:13px; line-height:1.6; margin-top:6px; }
.pm-tool-card button { background:none; color:inherit; border:none; font-size:20px; width:44px; height:44px; cursor:pointer; }
.pm-tool-card .pm-append { width:auto; flex-shrink:0; font:600 13px system-ui; color:#9c3322; }
.pm-conflict { display:flex; align-items:center; gap:8px; padding:6px 8px; font-size:13px; color:#75452e; }
.pm-conflict button { flex:none; min-height:40px; border:none; color:#9c3322; background:none; font:600 13px system-ui; cursor:pointer; }
.pm-review { max-height:28vh; overflow:auto; padding:8px; font-size:13px; overflow-wrap:anywhere; }
.pm-review small,.pm-review label { display:block; margin-bottom:4px; }
.pm-review textarea { display:block; width:100%; box-sizing:border-box; padding:6px; border:1px solid #d8baa1; border-radius:8px; font:inherit; }
.pm-review button { min-height:40px; padding:0 12px; color:#9c3322; border:0; background:none; cursor:pointer; }
.pm-review button:disabled { opacity:.5; }
.pm-sheet :deep(.composer-send) { margin-left: auto; }
.pm-sheet :deep(.composer-more), .pm-sheet :deep(.composer-inline-voice), .pm-sheet :deep(.composer-context),
.pm-sheet :deep(.context-summary strong), .pm-sheet :deep(.context-summary small) { display: none; }
.pm-sheet :deep(.context-summary em) { display: block; }
.pm-sheet :deep(.panel-toolbar) { flex-direction: row; }
@media (max-width: 799px) {
  .pm-sheet:focus-within { min-height:min(100%, 510px); }
  .pm-subject button { min-height:44px; }
  .pm-sheet :deep(textarea), .pm-sheet input { font-size:16px; }
  .pm-sheet { overscroll-behavior:contain; }
  .pm-shade { background: #24150950; }
  .pm-sheet { bottom: 0; right: 0; width: 100%; height: 68%; box-sizing: border-box; padding-bottom: env(safe-area-inset-bottom); border-radius: 18px 18px 0 0; }
  .pm-handle { flex: 0 0 22px; touch-action: none; }
  .pm-handle::before { content: ''; display: block; margin: 9px auto; height: 4px; width: 40px; background: #cdb79a; border-radius: 3px; }
  header { padding-block: 0; }
  .pm-launch { right: 12px; bottom: max(23%, 132px); }
}
@media (max-height: 520px) {
  .pm-sheet { height:100%; inset-block:0; overflow-y:auto; }
  .pm-handle { display:none; }
  .pm-sandbox { flex:none; min-height:135px; }
  .pm-sheet :deep(.private-discussion-panel) { flex-shrink:0; min-height:225px; }
}
.pm-sheet.full { padding-top:env(safe-area-inset-top); inset: 0; box-sizing: border-box; height: 100%; width: 100%; border-radius: 0; }
.pm-suggestions { overflow-wrap:anywhere; text-align:center; color:#674832; }
.pm-suggestions button { margin:3px; border:1px solid #dacbb9; border-radius:22px; padding:8px 12px; min-height:40px; background:#fffefa; color:#824327; cursor:pointer; font:inherit; }
.pm-suggestions button:disabled { opacity:.55; cursor:default; }
</style>
