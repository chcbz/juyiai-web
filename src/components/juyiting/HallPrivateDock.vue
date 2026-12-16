<template>
  <div v-show="!suspended" class="private-dock">
    <button v-show="!open" ref="launcher" class="pm-launch" type="button" title="密议" :aria-label="total ? `打开密议，${total} 条未读` : '打开密议'"
      :aria-expanded="open" aria-haspopup="dialog" :style="position" @click="launch" @pointerdown="beginDrag" @pointermove="moveDrag"
      @pointerup="endDrag" @pointercancel="endDrag">
      <span v-if="total" class="pm-count">{{ total }}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18 3 21l1-6a9 8 0 1 1 3 3Z"/><path d="M8 9h8m-8 4h5"/></svg>
    </button>
    <div v-show="open" class="pm-shade" @click.self="close">
      <section ref="dialog" class="pm-sheet" :class="{ full }" role="dialog" aria-modal="true" aria-label="密议" tabindex="-1"
        @keydown="onKey">
        <div class="pm-handle" aria-hidden="true" @pointerdown="beginSwipe" @pointerup="endSwipe"></div>
        <header>
          <button v-if="inChat && (agents.length > 1 || total)" type="button" aria-label="返回好汉列表" @click="showList">
            <svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>
          </button>
          <span v-if="inChat" class="pm-face" :style="services.portraitStyle(current)"></span>
          <strong>{{ inChat ? name(current) : '密议' }}</strong>
          <button type="button" :aria-label="full ? '还原密议' : '全屏密议'" @click="full = !full">
            <svg viewBox="0 0 24 24"><path :d="full ? 'M3 9h6V3m12 6h-6V3M3 15h6v6m12-6h-6v6' : 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6'"/></svg>
          </button>
          <button type="button" aria-label="收起密议" @click="close"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg></button>
        </header>
        <p v-if="loading" role="status">正在读取好汉名册…</p>
        <p v-else-if="error" role="alert">名册暂时无法读取。<button type="button" @click="emit('retry')">重试</button></p>
        <p v-else-if="!agents.length">还没有可密议的好汉。<button type="button" @click="navigate('roster')">前往名册</button></p>
        <p v-if="ready && stale" role="status">密议状态未同步。<button type="button" @click="refresh">重试</button></p>
        <div v-show="ready && !inChat" class="pm-list">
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
              <b>{{ t.title || '密议' }}</b><small>{{ t.unreadCount }} 条未读</small>
            </button>
          </div>
          </div>
        </div>
        <p v-if="inChat && pageBusy" role="status">原页面正在处理议事，完成后可发送密议。</p>
        <section v-if="inChat && linked" class="pm-linked" aria-label="草稿密议">
          <div><b>{{ chat.draftReference.title }}</b> · 第 {{ chat.draftReference.revision }} 版
            <button type="button" :disabled="checking" @click="leaveDraft">返回日常密议</button>
          </div>
          <small>仅讨论这份草稿。只有点击「请好汉按此修改」才授权修改简介。</small>
          <div v-for="turn in linkedThread?.turns" :key="turn.request.requestId" class="pm-turn">
            <p>你：{{ turn.request.content }}</p>
            <p v-if="turn.answer">{{ name(current) }}：{{ turn.answer }}</p>
            <small role="status">{{ turn.status }}</small>
          </div>
          <button v-if="pendingTurn" type="button" :disabled="checking" @click="readLinked">查询本次结果</button>
          <button v-if="pendingTurn?.retryable" type="button" :disabled="checking" @click="retryLinked">用原请求重试</button>
          <button v-if="conflict" type="button" :disabled="checking" @click="reloadIdea">核对新版</button>
          <template v-if="review">
            <p v-if="review.previous">上次编辑：{{ review.previous }}</p>
            <p>原简介：{{ review.before }}</p>
            <label>修改后简介<textarea v-model="review.description" rows="4" :disabled="checking || !!pendingTurn" /></label>
            <button :disabled="checking || !!pendingTurn" @click="review = null">取消</button>
            <button :disabled="!canApply" @click="saveEdit">仅保存，不发消息</button>
            <button :disabled="!canApply" @click="sendLinked(true)">请好汉按此修改</button>
          </template>
          <template v-else>
            <label>补充或提问<textarea :value="note" rows="3" :disabled="checking || (!!pendingTurn && !pendingTurn.accepted)" @input="updateNote($event.target.value)" /></label>
            <button v-if="note.trim()" :disabled="linkedBlocked || (command && !command.text)" @click="prepareEdit">{{ command ? '仅补入草稿' : '预览补入' }}</button>
            <button :disabled="linkedBlocked || !!command" @click="sendLinked(false)">发给{{ name(current) }}讨论</button>
          </template>
        </section>
        <PrivateDiscussionPanel v-if="current" v-show="inChat && !linked" ref="panel" embedded-private
          :key="slotKey" :initial-private-inputs="views.get(slotKey)?.inputs"
          :identity-scope="identityScope" :identity-epoch="services.apiStore.authorizationGeneration"
          :selected-agent="current" :target-text="name(current)" :scope-hint="`agent:${current.agentId}`"
          :mention-label="name" :sender-text="chat.senderText" :draft="note" @update:draft="updateNote"
          :has-private-reference="Boolean(chat.draftReference)"
          :conversation-id="chat.conversationId" :conversation-load-error="failed || chat.conversationLoadError"
          :private-send-blocked="Boolean(checking || review || conflict || command || pageBusy || failed || chat.conversationLoadError || chat.conversationHistoryLoading)"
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
          <template #private-tools><slot v-if="visible && !restoring" name="tools" :agent-id="current.agentId" /></template>
        </PrivateDiscussionPanel>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, provide, reactive, ref, shallowRef, toRef, watch } from 'vue'
import { hallPageReturnKey } from '../../composables/juyiting/useHallPageReturn.js'
import { trapPanelFocus } from '../../composables/juyiting/useHallPanels.js'
import { isPrivateDockAgent, usePrivateDockSession, draftTurn, submitTurn, readTurn } from '../../composables/juyiting/usePrivateDockSession.js'
import { usePrivateInbox } from '../../composables/juyiting/usePrivateInbox.js'
import PrivateDiscussionPanel from './PrivateDiscussionPanel.vue'

const props = defineProps({ roster: Array, services: Object, identityScope: String, suspended: Boolean,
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
const keyFor = (id, thread) => JSON.stringify([id, thread || ''])
const slotKey = computed(() => current.value && keyFor(current.value.agentId, chat.conversationId))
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
const { total, count, threads, enabled, draftEnabled, syncing, stale, refresh, togglePin } = usePrivateInbox({
  services: props.services, agents, ready, open, listing, identity: toRef(props, 'identityScope'), current, chat, dialog, active: resumable, pins
})
const linked = computed(() => Boolean(chat.draftReference?.idea && (draftEnabled.value || chat.draftReference.scoped)))
const draftThreads = reactive(new Map())
const linkedKey = computed(() => JSON.stringify([current.value?.agentId, chat.draftReference?.code]))
const linkedThread = computed(() => draftThreads.get(linkedKey.value))
const pendingTurn = computed(() => linkedThread.value?.turns.at(-1)?.pending ? linkedThread.value.turns.at(-1) : null)
const linkedBlocked = computed(() => checking.value || !resumable.value || props.pageBusy || conflict.value || !!pendingTurn.value)
const canApply = computed(() => !linkedBlocked.value && review.value?.description.trim() && review.value.description.length <= 1200 &&
  review.value.description.trim() !== review.value.before.trim())
let pollTimer
function leaveDraft () {
  if (checking.value) return
  if ((note.value || review.value) && !globalThis.confirm?.('返回日常密议会清空本次未提交的编辑，是否继续？')) return
  chat.setDraft('')
}
watch([linkedKey, visible, linked], () => {
  clearTimeout(pollTimer)
  if (visible.value && linked.value && pendingTurn.value) pollTimer = setTimeout(readLinked, 1000)
})
watch([() => props.identityScope, () => props.services.apiStore.authorizationGeneration], () => draftThreads.clear(), { flush: 'sync' })
onBeforeUnmount(() => clearTimeout(pollTimer))
function sendLinked (edit) {
  if (!linked.value || linkedBlocked.value || (edit ? !canApply.value : command.value || review.value)) return
  return checked(async (source, card, agent, signal, original) => {
    await source.resolve(card, agent, signal)
    if (signal.aborted) return
    const key = linkedKey.value
    if (!draftThreads.has(key)) draftThreads.set(key, { turns: [], id: null })
    const thread = draftThreads.get(key)
    const request = draftTurn(card, agent.agentId, thread.id, original, edit ? review.value.description.trim() : undefined)
    thread.turns.push({ request, pending: true, original, status: '正在提交…' })
    const turn = thread.turns.at(-1)
    try {
      turn.accepted = await submitTurn(props.services.chatApi, request, signal)
      thread.id = turn.accepted.conversationId
      turn.status = '已受理，等待好汉回复…'
    } catch (e) {
      if ([400, 403, 404, 409].includes(e.status)) {
        turn.pending = false; turn.status = '未受理，请核对草稿及好汉权限。'
        if (e.status === 409) throw Object.assign(new Error('请先核对新版。'), { code: 'DRAFT_CHANGED' })
        return () => {}
      }
      turn.status = '受理结果未知，请先查询。'
      return () => {}
    }
    return () => { review.value = null; updateNote(''); clearTimeout(pollTimer); pollTimer = setTimeout(readLinked, 1500) }
  })
}
// Only an explicit retry can re-submit, with the original body and idempotency key.
function retryLinked () {
  const turn = pendingTurn.value
  if (!turn?.retryable || turn.accepted || checking.value || !linked.value) return
  return checked(async (source, card, agent, signal, original) => {
    const { contextRef, intent } = turn.request
    if (original !== turn.original || card.draftSha !== contextRef.draftSha || String(card.revision) !== contextRef.version ||
      (intent.description && review.value?.description.trim() !== intent.description)) throw Error('内容已变化，请先查询原请求。')
    await source.resolve(card, agent, signal)
    if (signal.aborted) return
    const accepted = await submitTurn(props.services.chatApi, turn.request, signal)
    return () => {
      turn.accepted = accepted
      turn.retryable = false
      linkedThread.value.id = accepted.conversationId
      turn.status = '已受理，等待好汉回复…'
      review.value = null; updateNote('')
      pollTimer = setTimeout(readLinked, 1500)
    }
  })
}
function readLinked () {
  const turn = pendingTurn.value, thread = linkedThread.value
  if (!turn || !linked.value || !visible.value || checking.value) return
  clearTimeout(pollTimer)
  return checked(async (source, card, agent, signal) => {
    let row
    try { row = await readTurn(props.services.chatApi, turn.request, turn.accepted, signal) } catch (e) {
      if (e.status !== 404 || turn.accepted) throw e
      return () => {
        turn.status = '暂未查到受理记录。可继续查询，或按原内容重试。'
        turn.retryable = true
      }
    }
    const edit = turn.request.intent.description
    let fresh
    if (row.state !== 'RUNNING' && edit) {
      try { fresh = await source.verifyEdit(card, agent, signal, edit) } catch { /* the response alone is not a write receipt */ }
    }
    return () => {
      if (!turn.accepted && turn.original === note.value && (!edit || review.value?.description.trim() === edit)) {
        review.value = null; updateNote('')
      }
      turn.accepted = { conversationId: row.conversationId, generation: row.generation }
      turn.retryable = false
      thread.id = row.conversationId
      if (row.state === 'RUNNING') {
        turn.status = '等待好汉回复…'
        if ((turn.polls = (turn.polls || 0) + 1) < 30) pollTimer = setTimeout(readLinked, 3000)
        return
      }
      turn.pending = false
      turn.answer = row.state === 'RESULT_COMMITTED' ? row.content : ''
      turn.status = turn.answer ? '已回复' : '本次密议未完成。'
      if (edit) {
        turn.status = fresh ? `已核对第 ${fresh.revision} 版简介` : '未能确认修改，请回兵工坊核对。'
        if (fresh) chat.setDraft(fresh.text + (note.value ? `\n${note.value}` : ''), { reference: fresh })
      }
    }
  })
}
const focusSheet = () => nextTick(() => { if (open.value) dialog.value?.focus({ preventScroll: true }) })
let entryGeneration = 0
let returnFocus = null
// A named entry is not a launcher click: never fall back to a different agent.
function openFor (id) {
  const agent = agents.value.find(a => a.agentId === id)
  if (!agent || props.suspended || !ready.value) {
    props.services.showToast('暂时无法打开这位好汉的密议，请稍后重试。')
    return false
  }
  if (!choose(agent)) return false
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
    if (live() && ref.idea && e?.code === 'DRAFT_CHANGED') conflict.value = true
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
  return () => { chat.setDraft(reference.text, { reference }); props.services.showToast('已补入草稿，未发送消息。') }
}
function sendChecked (input) {
  if (linked.value || checking.value || review.value || conflict.value || command.value) return false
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
async function prefillTool (id, instruction, sourceCurrent = () => true, tool = null) {
  if (typeof instruction !== 'string' || !instruction.trim() || !openFor(id)) return false
  const ticket = entryGeneration
  await session.whenRestored()
  await nextTick()
  const currentEntry = () => ticket === entryGeneration && sourceCurrent() && visible.value && current.value?.agentId === id &&
    !restoring.value && !failed.value && !chat.conversationLoadError && !chat.isConversationBusy && !occupied.value
  if (!currentEntry() || !panel.value) {
    if (ticket === entryGeneration && visible.value) props.services.showToast('暂未带入工具说明，请在密议就绪后从兵工坊重试。')
    return false
  }
  const inputs = panel.value.materialDraft().inputs
  const reference = tool?.title && tool.revision && tool.code
    ? { title: tool.title, revision: tool.revision, code: tool.code, text: instruction, draftSha: tool.draftSha, idea: tool.idea, scoped: Boolean(tool.idea && draftEnabled.value) } : null
  const previous = chat.draftReference
  if (previous && previous.text === instruction && previous.code === reference?.code &&
      previous.revision === reference.revision && previous.title === reference.title) return true
  if (!previous && chat.draft === instruction && !inputs.length) return true
  if ((chat.draft || inputs.length) && !globalThis.confirm?.('这段密议已有未发送的文字或资料。替换为工具草稿说明？取消会保留原稿。')) return false
  if (!currentEntry() || !panel.value.applyMaterialDraft([])) return false
  chat.setDraft(instruction, { reference })
  props.services.showToast('已带入工具草稿说明，请确认后发送。')
  return true
}
function choose (agent, thread) {
  if (!ready.value || !session.choose(agent.agentId, thread)) return
  entryGeneration++
  visited.add(agent.agentId)
  listing.value = false
  focusSheet()
  return true
}
function showList () { entryGeneration++; listing.value = true; query.value = ''; focusSheet() }
function launch (event) {
  if (dragged && event.detail) return
  open.value = true
  if (total.value) return showList()
  if (ready.value && agents.value.length === 1) choose(agents.value[0])
  else focusSheet()
}
function close () {
  if (!open.value) return false
  entryGeneration++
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
    for (const key of draftThreads.keys()) if (JSON.parse(key)[0] === id) draftThreads.delete(key)
    for (const [key, view] of views) if (view.id === id) views.delete(key)
  }
  agents.value = next
  if (lostCurrent) { invalidateEdit(); showList() }
  else if (open.value && next.length === 1 && !current.value) choose(next[0])
}, { immediate: true })
onBeforeUnmount(() => { entryGeneration++; session.dispose() })
const sending = computed(() => chat.isSubmitting || chat.isAwaitingReply || chat.isStreaming || Boolean(chat.activeRequest && chat.isConversationBusy))
defineExpose({ openFor, prefillTool, back, sending, hasWork: computed(() => sending.value || panel.value?.materialOccupied || chat.hasUnsentText || [...views.values()].some(view => view.inputs.length)) })

const position = ref({})
let drag, dragged = false, startY
function beginDrag (event) {
  if (event.button !== 0) return
  dragged = false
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
  .pm-shade { background: #24150950; }
  .pm-sheet { bottom: 0; right: 0; width: 100%; height: 68%; box-sizing: border-box; padding-bottom: env(safe-area-inset-bottom); border-radius: 18px 18px 0 0; }
  .pm-handle { flex: 0 0 22px; touch-action: none; }
  .pm-handle::before { content: ''; display: block; margin: 9px auto; height: 4px; width: 40px; background: #cdb79a; border-radius: 3px; }
  header { padding-block: 0; }
  .pm-launch { right: 12px; bottom: max(23%, 132px); }
}
.pm-sheet.full { inset: 0; box-sizing: border-box; height: 100%; width: 100%; border-radius: 0; }
.pm-linked { flex:1; overflow:auto; padding:16px; color:#513826; line-height:1.6; overflow-wrap:anywhere; }
.pm-linked textarea { display:block; box-sizing:border-box; width:100%; padding:10px; border:1px solid #d8baa1; border-radius:8px; font:inherit; }
.pm-linked button { min-height:42px; padding:6px 10px; background:transparent; border:0; color:#9c3322; font:600 14px system-ui; }
.pm-linked button:disabled { opacity:.5; }
.pm-turn { white-space:pre-wrap; border-bottom:1px solid #dbc9b6; margin-bottom:12px; }
</style>
