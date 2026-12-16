import { computed, ref, watch } from 'vue'
import { useHallChatContext } from './useHallChatContext.js'
import { useHallConversation } from './useHallConversation.js'
import { privateContentThreads, contentKey, parseContentKey } from './privateContentThreads.js'

export const isPrivateDockAgent = agent => Boolean(agent?.boundToMe === true && agent.canOperate === true &&
  !agent.systemAgent && typeof agent.agentId === 'string' && agent.agentId && agent.agentId.trim() === agent.agentId)

// Never borrow the page's task, agent, return checkpoint, voice or outgoing metadata.
export function usePrivateDockSession ({ agents, identityScope, services, blocked, occupied }) {
  const selectedAgent = ref(null), selectedTask = ref(null)
  const { portraitShortName, showToast } = services
  const context = useHallChatContext({ agents, selectedAgent, selectedTask, portraitShortName })
  const { chatContext, conversationTask, chatMode, conversationAgent } = context
  const chat = useHallConversation({ ...services, identityScope, selectedAgent, selectedTask, chatContext,
    conversationTask, chatMode, outgoingMetadata: ref({}), restoreByThread: true })
  const index = privateContentThreads(identityScope.value)
  const remembered = new Map(), activeKey = ref(''), settled = ref(0)
  const subject = computed(() => parseContentKey(activeKey.value))
  const linked = (id, thread) => parseContentKey(index.key(id, thread))
  const stop = watch(chat.conversationId, (thread, before) => {
    if (!thread) { activeKey.value = chat.emptySlot.value; return }
    const id = conversationAgent.value?.agentId
    if (!before && chat.selectedHallConversationId.value !== thread && activeKey.value) {
      index.remember(id, activeKey.value, thread)
    } else activeKey.value = index.key(id, thread)
  }, { flush: 'sync' })
  let retryThread
  let generation = 0
  let restoring = null
  const loading = ref(false), failed = ref('')
  const busy = computed(() => chat.isConversationBusy.value || loading.value || chat.conversationHistoryLoading.value)
  let disposed = false
  const canMove = () => {
    if (busy.value) showToast(`请等待与${portraitShortName(conversationAgent.value)}的密议完成`)
    else if (occupied.value) showToast('请先处理当前密议的附件，再切换话头')
    else return true
    return false
  }
  async function restore (requested) {
    const id = conversationAgent.value?.agentId
    if (!id || disposed || busy.value) return false
    retryThread = requested
    const ticket = ++generation
    loading.value = true
    failed.value = ''
    try {
      let rows = await chat.loadHallConversationHistory()
      if (disposed || ticket !== generation || id !== conversationAgent.value?.agentId) return false
      if (chat.conversationHistoryError.value) {
        failed.value = chat.conversationHistoryError.value
        return false
      }
      const thread = requested || (remembered.has(id) ? remembered.get(id) : rows.find(row => !index.key(id, row.id))?.id)
      while (requested && !rows.some(row => row.id === requested) && chat.conversationHistoryHasMore.value) {
        const size = rows.length
        rows = await chat.loadMoreHallConversationHistory()
        if (disposed || ticket !== generation || id !== conversationAgent.value?.agentId) return false
        if (rows.length <= size) break
      }
      if (!thread) return true
      if (!rows.some(row => row.id === thread)) {
        if (!chat.conversationHistoryError.value && !chat.conversationHistoryHasMore.value) index.remove(thread)
        failed.value = '原话头不在最近记录中，请从议事记录重选或另起话头。'
        return false
      }
      return await chat.selectHallConversation(thread)
    } finally { if (ticket === generation) loading.value = false }
  }
  function choose (id, requested, content) {
    const agent = agents.value.find(item => item.agentId === id && isPrivateDockAgent(item))
    const key = contentKey(content)
    if (disposed || !agent || (content && !key)) return false
    const previous = conversationAgent.value?.agentId
    if (previous === id && !failed.value && (requested ? requested === chat.conversationId.value : key === activeKey.value)) return true
    if (!canMove()) return false
    if (previous && !failed.value && !activeKey.value) remembered.set(previous, chat.conversationId.value)
    if (previous !== id && !context.enterPrivateConversation(agent)) return false
    const target = requested || (key && index.find(id, key))
    activeKey.value = key || index.key(id, target)
    chat.newHallConversation({ notify: false, slot: activeKey.value })
    failed.value = ''
    restoring = key && !target ? Promise.resolve(true) : restore(target)
    return true
  }
  function send (input) {
    const agent = conversationAgent.value
    if (disposed || blocked.value || services.pageBusy?.() || busy.value || failed.value || !isPrivateDockAgent(agent) ||
      chatContext.value.mode !== 'private' || chatContext.value.targetAgentId !== agent.agentId) return false
    const key = activeKey.value, epoch = generation
    return chat.sendHallMessage({ materialRefs: input?.materialRefs || [], onRequestSettled: thread => {
      if (!disposed && epoch === generation && thread === chat.conversationId.value && key === activeKey.value) settled.value++
    } })
  }
  function move (action, id) {
    if (disposed || !canMove()) return
    if (action !== chat.deleteHallConversation) failed.value = ''
    return action(id)
  }
  function refresh () {
    if (busy.value) return
    if (chat.conversationLoadError.value) return chat.retryHallConversation()
    if (failed.value) {
      if (occupied.value) return showToast('请先处理当前密议的附件，再重试读取')
      return restore(retryThread)
    }
    if (chat.conversationId.value) return chat.refreshHallMessagePage()
    return chat.loadHallConversationHistory()
  }
  function revoke (id) {
    if (selectedAgent.value?.agentId === id) {
      activeKey.value = ''
      generation++
      loading.value = false
      failed.value = ''
      context.resetToPublic({ clearSelection: true })
    }
    index.revoke(id)
    remembered.delete(id)
    chat.forgetPrivateDrafts(id)
  }
  function dispose () {
    stop()
    disposed = true
    remembered.clear()
    generation++
    chat.disposeHallConversation()
  }
  function start () {
    if (disposed || !canMove()) return false
    failed.value = activeKey.value = ''
    chat.newHallConversation({ notify: false })
    return true
  }
  return { subject, linked, settled, collaborator: content => index.collaborator(contentKey(content)), chat, conversationAgent, choose, send, failed, loading, dispose, refresh,
    whenRestored: () => restoring, revoke, hasDraft: chat.hasPrivateDraft,
    select: id => move(chat.selectHallConversation, id), start,
    async remove (id) {
      if (!await move(chat.deleteHallConversation, id)) return false
      index.remove(id)
      return true
    } }
}
