import { decodeHttpResponse } from '../src/utils/apiEnvelope.js'
import { createApi } from '../src/composables/useHttp.js'
import { armoryDraftSource } from "../src/components/tools/armoryDraftSource.js"
import * as pageReturn from '../src/composables/juyiting/useHallPageReturn.js'
import * as returnState from '../src/utils/pageReturnState.js'
import { BROWSER_SESSION_KEY, browserLogoutPending } from '../src/utils/browserSessionBoundary.js'
import { randomUUID } from 'node:crypto'
import { compile } from './helpers/compile-vue-component.js'
import { useHallTeamDelivery } from '../src/composables/juyiting/useHallTeamDelivery.js'
import * as teamDelivery from '../src/composables/juyiting/hallTeamDelivery.js'
import * as reviewIntent from '../src/composables/juyiting/hallDeliveryReviewIntent.js'
import * as requirementEdit from '../src/composables/juyiting/useHallRequirementEdit.js'
import * as requirementScope from '../src/composables/juyiting/requirementScope.js'
import { useHallRequirementCreate } from '../src/composables/juyiting/useHallRequirementCreate.js'
import { createRequirementCreateIntentStore } from '../src/composables/juyiting/hallRequirementCreateIntent.js'
import { useHallTerminalTextHistory } from '../src/composables/juyiting/useHallTerminalTextHistory.js'
import * as historyWindowHelpers from '../src/composables/juyiting/hallHistoryWindow.js'
import { useHallData } from '../src/composables/juyiting/useHallData.js'
import { useHallPointAndStart, pointAndStartFeedback } from '../src/composables/juyiting/useHallPointAndStart.js'
import { createPointAndStartIntentStore } from '../src/composables/juyiting/hallPointAndStartIntent.js'
import { pointAndStartIntentReadLane } from '../src/composables/juyiting/hallNativeBountyCapability.js'
import { useHallTaskBudget } from '../src/composables/juyiting/useHallTaskBudget.js'
import * as recommendationHelpers from '../src/composables/juyiting/hallAssigneeRecommendation.js'
import { useHallAgentAbilitiesEditor } from '../src/composables/juyiting/useHallAgentAbilitiesEditor.js'
import * as discussionTurnHelpers from '../src/composables/juyiting/hallDiscussionTurns.js'
import { useHallSelectedOutputReview } from '../src/composables/juyiting/useHallSelectedOutputReview.js'
import { selectionKey } from '../src/composables/juyiting/hallSelectedOutputs.js'
import * as assigneeCandidates from '../src/composables/juyiting/hallAssigneeCandidates.js'
import { useExternalServicePolicy } from '../src/composables/juyiting/useExternalServicePolicy.js'
import * as taskPresentation from '../src/composables/juyiting/hallTaskPresentation.js'
import { useHallDeliveryReview } from '../src/composables/juyiting/useHallDeliveryReview.js'
import { useHallAgentProfileCapabilities } from '../src/composables/juyiting/useHallAgentProfileCapabilities.js'
import { currentBountyAssignmentRevision } from '../src/composables/juyiting/hallBountyAssignmentContext.js'
import { useHallSkillCapabilities } from '../src/composables/juyiting/useHallSkillCapabilities.js'
import * as ordinaryCancellation from '../src/composables/juyiting/useHallOrdinaryCancellation.js'
import { bountyInteractionTargetId, useHallChatContext } from '../src/composables/juyiting/useHallChatContext.js'
import { expect } from 'chai'
import { createMemoryHistory, createRouter } from 'vue-router'
import { hasMeaningfulHallLeaveWork } from '../src/composables/juyiting/hallAccountNavigation.js'
import { after, afterEach, before } from 'mocha'
import { readFileSync } from 'fs'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import { resolveLiveMapPreviewActivation } from '../src/composables/juyiting/liveMapPreviewPolicy.js'
import { createEconomyRequestIntentStore } from '../src/composables/juyiting/economyRequestIntent.js'
import { freezePrivateMaterialRefs } from '../src/composables/juyiting/hallPrivateMaterials.js'
import { useHallTaskActions } from '../src/composables/juyiting/useHallTaskActions.js'
import { resolveAccountDisplayName } from '../src/utils/displayName.js'
import { createHydratedIdentityScope, hasHydratedIdentity } from '../src/utils/identityScope.js'

let mount
let Vue
let BottomDock
let BountyPanel
let ChatPanel
let HallMessageWindow
let CommandPanel
let CoordinationPanel
let HallChatComposer
let HallStage
let LibraryPanel
let PersonaCatalogPanel
let SelectedAgentCard
let hallGameMock
let classifyViewportResizeMock
let wenAmount

const globalDomDescriptors = new Map()
const windowDomDescriptors = new Map()
const stagedFrames = new Map()
const mountedWrappers = new Set()
let stagedFrameId = 0
let originalGetBoundingClientRect

const melonLayoutRect = () => ({
  x: 0,
  y: 0,
  top: 0,
  left: 0,
  right: globalThis.window.innerWidth,
  bottom: globalThis.window.innerHeight,
  width: globalThis.window.innerWidth,
  height: globalThis.window.innerHeight,
  toJSON: () => ({})
})

const flushStageFrames = async (limit = 12) => {
  for (let pass = 0; pass < limit && stagedFrames.size; pass += 1) {
    const pending = [...stagedFrames.entries()]
    stagedFrames.clear()
    pending.forEach(([, callback]) => callback(Date.now()))
    await Promise.resolve()
    await Vue?.nextTick?.()
  }
}

const installGlobalDomRuntime = () => {
  for (const key of ['SVGElement', 'Element', 'Node', 'requestAnimationFrame', 'cancelAnimationFrame']) {
    globalDomDescriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key))
  }
  for (const key of ['SVGElement', 'Element', 'Node']) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: globalThis.window?.[key] })
  }
  for (const key of ['requestAnimationFrame', 'cancelAnimationFrame']) {
    windowDomDescriptors.set(key, Object.getOwnPropertyDescriptor(globalThis.window, key))
  }
  globalThis.window.requestAnimationFrame = callback => {
    const id = ++stagedFrameId
    stagedFrames.set(id, callback)
    return id
  }
  globalThis.window.cancelAnimationFrame = id => stagedFrames.delete(id)
  Object.defineProperty(globalThis, 'requestAnimationFrame', { configurable: true, writable: true, value: callback => globalThis.window.requestAnimationFrame(callback) })
  Object.defineProperty(globalThis, 'cancelAnimationFrame', { configurable: true, writable: true, value: handle => globalThis.window.cancelAnimationFrame(handle) })
  originalGetBoundingClientRect = globalThis.window.Element.prototype.getBoundingClientRect
  globalThis.window.Element.prototype.getBoundingClientRect = function () {
    if (this.classList?.contains('melon-layer') && this.dataset?.testLayout !== 'zero') return melonLayoutRect()
    return originalGetBoundingClientRect.call(this)
  }
}
const restoreGlobalDomRuntime = () => {
  stagedFrames.clear()
  if (originalGetBoundingClientRect) globalThis.window.Element.prototype.getBoundingClientRect = originalGetBoundingClientRect
  for (const [key, descriptor] of windowDomDescriptors) {
    if (descriptor) Object.defineProperty(globalThis.window, key, descriptor)
    else delete globalThis.window[key]
  }
  for (const [key, descriptor] of globalDomDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
}

const vueImportToVar = (_line, imports) => {
  const vueBindings = imports.split(',').map((part) => {
    const [name, alias] = part.trim().split(/\s+as\s+/)
    return alias ? `${name}: ${alias}` : name
  }).join(', ')

  return vueBindings ? `var { ${vueBindings} } = Vue` : ''
}

const loadSfc = (relativePath, runtimeAgentApi = { post: async () => { throw new Error('runtime API not configured') }, get: async () => { throw new Error('runtime API not configured') } }, editor = null, delivery = null) => {
  const filename = new URL(relativePath, import.meta.url).pathname
  const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8')
  const { descriptor } = parse(source, { filename })
  const id = `test-${relativePath.replace(/[^a-z0-9]/gi, '-')}`
  const script = compileScript(descriptor, {
    id,
    inlineTemplate: true,
    templateOptions: {
      compilerOptions: {
        isCustomElement: tag => tag === 'var-icon'
      }
    }
  }).content

  const scriptBody = script
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"][^'"]+(useHallPageReturn|pageReturnState)\.js['"];?\s*$/gm, (_, names) => `var { ${names} } = arguments[14]`)
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"][^'"]+hallAssigneeRecommendation.js['"];?\s*$/gm, (_line, names) => `var { ${names} } = arguments[11]`)
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"][^'"]+hallDiscussionTurns.js['"];?\s*$/gm, (_line, names) => `var { ${names} } = arguments[10]`)
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"]@\/composables\/juyiting\/hallAssigneeCandidates\.js['"];?\s*$/gm, (_line, names) => `var { ${names} } = arguments[9]`)
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"]\.\.\/\.\.\/composables\/juyiting\/hallTaskPresentation\.js['"];?\s*$/gm, (_line, names) => `var { ${names} } = arguments[8]`)
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"]\.\.\/\.\.\/composables\/juyiting\/useHallOrdinaryCancellation\.js['"];?\s*$/gm, (_line, names) => `var { ${names} } = ordinaryCancellation`)
    .replace(/^import\s+\{\s*agentApi\s*\}\s+from\s+['"]\.\.\/\.\.\/composables\/useHttp\.js['"];?\s*$/gm, 'var agentApi = runtimeAgentApi')
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"]vue['"];?\s*$/gm, vueImportToVar)
    .replace("import ConversationProposal from './ConversationProposal.vue'", "var ConversationProposal = { template: '<aside />' }")
    .replace(/^import\s+HallMessageWindow\s+from\s+['"]\.\/HallMessageWindow\.vue['"];?\s*$/gm, 'var HallMessageWindow = arguments[12]')
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"][^'"]*hallHistoryWindow\.js['"];?\s*$/gm, (_, names) => `var { ${names} } = arguments[13]`)
    .replace(/^import\s+AgentToken\s+from\s+['"]@\/components\/juyiting\/AgentToken\.vue['"];?\s*$/gm, 'var AgentToken = { template: \'<button class="agent-token" type="button" @click="$emit(\\\'select-agent\\\', agent)"></button>\', props: [\'agent\'] }')
    .replace(/^import\s+\{\s*juyitingGame\s*\}\s+from\s+['"]@\/game\/index\.js['"];?\s*$/gm, 'var juyitingGame = arguments[2]')
    .replace(/^import\s+\{\s*classifyViewportResize\s*\}\s+from\s+['"]@\/game\/camera\/resizePolicy\.js['"];?\s*$/gm, 'var classifyViewportResize = arguments[3]')
    .replace(/^import\s+BountyActionIcon\s+from\s+['"].\/BountyActionIcon\.vue['"];?\s*$/gm, 'var BountyActionIcon = { template: \'<span />\', props: [\'status\'] }')
    .replace(/^import\s+OutputList\s+from\s+['"]\.\.\/outputs\/OutputList\.vue['"];?\s*$/gm, 'var OutputList = { template: \'<section class="output-list-stub" />\', props: [\'source\', \'identityFingerprint\'] }')
    .replace(/^import\s+HallInitialAction\s+from\s+['"].\/HallInitialAction\.vue['"];?\s*$/gm, 'var HallInitialAction = { template: "<section />" }')
    .replace(/^import\s+HallRequirementEditor\s+from\s+['"].\/HallRequirementEditor\.vue['"];?\s*$/gm, 'var HallRequirementEditor = arguments[15] || { template: \'<span />\', props: [\'task\', \'enabled\'] }')
    .replace(/^import\s+HallTaskResources\s+from\s+['"].\/HallTaskResources\.vue['"];?\s*$/gm, 'var HallTaskResources = { template: \'<section class="hall-task-resources-stub" />\' }')
    .replace(/^import\s+TaskMaterialLinks\s+from\s+['"](?:\.\.\/personal-workspace|@\/components\/personal-workspace)\/TaskMaterialLinks\.vue['"];?\s*$/gm, 'var TaskMaterialLinks = { template: \'<section class="task-material-links-stub" />\', props: [\'taskId\', \'identityFingerprint\'] }')
    .replace(/^import\s+\{\s*formatWen(?:,\s*isCanonicalWenAmount)?\s*\}\s+from\s+['"]@\/utils\/wenAmount['"];?\s*$/gm, 'var { formatWen, isCanonicalWenAmount } = arguments[4]')
    .replace(/^import\s+FormalDeliveryList\s+from\s+['"]\.\.\/deliveries\/FormalDeliveryList\.vue['"];?\s*$/gm, 'var FormalDeliveryList = { name: \'FormalDeliveryList\', template: \'<section class="formal-delivery-list-stub" />\', props: [\'taskId\', \'identityFingerprint\'] }')
    .replace(/^import\s+WorkItemPlanPanel\s+from\s+['"]\.\/WorkItemPlanPanel\.vue['"];?\s*$/gm, 'var WorkItemPlanPanel = { template: \'<section class="work-item-plan-stub" />\', props: [\'task\', \'enabled\', \'authorizationGeneration\'] }')
    // The child has dedicated HTTP/interaction coverage. Keep the parent's listeners and props observable.
    .replace("import HallTeamDelivery from './HallTeamDelivery.vue'", `var HallTeamDelivery = arguments[16] || { name: 'HallTeamDelivery', template: '<section class="hall-team-delivery-stub" />', props: ['task', 'active', 'identityScope', 'epoch', 'assignable', 'disabled'], emits: ['exclusive', 'changed', 'review', 'discuss'] }`)
    .replace(/^import\s+TeamRecommendationPanel\s+from\s+['"]\.\/TeamRecommendationPanel\.vue['"];?\s*$/gm, 'var TeamRecommendationPanel = { template: \'<section class="team-recommendation-stub" />\', props: [\'task\', \'authorizationGeneration\'] }')
    .replace(/^import\s+HallDraftEditor\s+from\s+['"]\.\/HallDraftEditor\.vue['"];?\s*$/gm, 'var HallDraftEditor = { template: \'<section class="hall-draft-editor-stub" />\', props: [\'agents\', \'selectedAgent\', \'identityEpoch\'], emits: [\'close\'] }')
    .replace(/^import\s+HallMaterialPicker\s+from\s+['"]\.\/HallMaterialPicker\.vue['"];?\s*$/gm, `var HallMaterialPicker = { data: () => ({ opened: false }), methods: { open() { this.opened = true } }, template: '<section class="hall-material-picker-stub" :data-open="opened" />', props: ['modelValue', 'identityScope', 'identityEpoch', 'disabled'], emits: ['update:modelValue'] }`)
    .replace(/^import\s+HallMaterialThumbnail\s+from\s+['"]\.\/HallMaterialThumbnail\.vue['"];?\s*$/gm, `var HallMaterialThumbnail = { template: '<span class="material-thumbnail-stub" />' }`)
    .replace(/^import\s+HostingRentPanel\s+from\s+['"].\/HostingRentPanel\.vue['"];?\s*$/gm, 'var HostingRentPanel = { template: \'<section class="hosting-rent-stub" />\', props: [\'persona\', \'resolvePersona\', \'requestedMode\'], emits: [\'hosting-confirmed\'] }')
    // Dedicated archive-positions tests cover this child; keep the hall fixture scoped to its parent.
    .replace(/^import\s+ArchivePositions\s+from\s+['"].\/archive\/ArchivePositions\.vue['"];?\s*$/gm, 'var ArchivePositions = Vue.defineComponent({render: () => null})')
    .replace(/^import\s+ArchiveReader\s+from\s+['"].\/archive\/ArchiveReader\.vue['"];?\s*$/gm, 'var ArchiveReader = { template: \'<section class="archive-reader-stub">典籍阅读</section>\' }')
    .replace(/^import\s+(\w+)\s+from\s+['"]@\/assets\/juyiting\/[^'"]+['"];?\s*$/gm, 'var $1 = \'/mock-juyiting-asset.png\'')
    .replace(/^import\s+\{\s*hallPhysicalScene,\s*hallRoomPropVisuals\s*\}\s+from\s+['"]@\/constants\/juyiting['"];?\s*$/gm, 'var hallRoomPropVisuals = []; var hallPhysicalScene = { interactiveZones: [{ key: \'main\', panel: \'chat\', title: \'忠义堂公议\', subtitle: \'厅前公议 / 众好汉\', x: 50, y: 36, w: 12, h: 7, object: \'plaque\', hitShape: \'plaque\' }, { key: \'agents\', panel: \'agents\', title: \'点将册\', subtitle: \'点将调遣\', x: 21, y: 32, w: 13, h: 7, object: \'ledger\' }, { key: \'tasks\', panel: \'tasks\', title: \'悬赏榜\', subtitle: \'榜文\', x: 76, y: 47, w: 19, h: 18, object: \'notice-rack\' }, { key: \'catalog\', panel: \'catalog\', title: \'招贤令\', subtitle: \'遍请豪杰\', x: 14, y: 68, w: 12, h: 7, object: \'banner-flag\' }, { key: \'library\', panel: \'library\', title: \'案卷阁\', subtitle: \'查卷问典\', x: 82, y: 76, w: 22, h: 18, object: \'scroll-shelf\' }, { key: \'back\', panel: null, title: \'整装处\', subtitle: \'兵甲行囊\', x: 67, y: 26, w: 12, h: 8, object: \'rear-gear\' }] }')
    .replace(/^import\s+HallChatComposer\s+from\s+['"].\/HallChatComposer\.vue['"];?\s*$/gm, 'var HallChatComposer = arguments[1]')
    .replace(/^import\s+OutputPreview\s+from\s+['"]\.\.\/outputs\/OutputPreview\.vue['"];?\s*$/gm, 'var OutputPreview = { template: \'<section class="output-preview-stub" />\', props: [\'item\', \'load\', \'contextKey\'] }')
    .replace(/^import\s+\{\s*outputPreviewKind,\s*outputSource,\s*useOutputs\s*\}\s+from\s+['"]\.\.\/\.\.\/composables\/useOutputs\.js['"];?\s*$/gm, 'var { outputPreviewKind, outputSource, useOutputs } = arguments[5]')
    .replace(/^import\s+\{\s*saveOutputBlob\s*\}\s+from\s+['"]\.\.\/\.\.\/utils\/outputDownload\.js['"];?\s*$/gm, 'var { saveOutputBlob } = arguments[5]')
    .replace(/^import\s+\{\s*useApiStore\s*\}\s+from\s+['"]@\/stores\/api['"];?\s*$/gm, 'var { useApiStore } = arguments[5]')
    .replace(/^import\s+\{\s*useGlobalStore\s*\}\s+from\s+['"]@\/stores\/global['"];?\s*$/gm, 'var { useGlobalStore } = arguments[5]')
    .replace(/^import\s+\{\s*usePersonalWorkspace\s*\}\s+from\s+['"]\.\.\/\.\.\/composables\/usePersonalWorkspace\.js['"];?\s*$/gm, 'var { usePersonalWorkspace } = arguments[5]')
    .replace(/^import\s+\{\s*usePersonalWorkspaceExecutionHistory\s*\}\s+from\s+['"]\.\.\/\.\.\/composables\/usePersonalWorkspaceExecution\.js['"];?\s*$/gm, 'var { usePersonalWorkspaceExecutionHistory } = arguments[5]')
    .replace(/^import\s+\{\s*usePersonalWorkspaceTaskLinks\s*\}\s+from\s+['"]\.\.\/\.\.\/composables\/usePersonalWorkspaceTaskLinks\.js['"];?\s*$/gm, 'var { usePersonalWorkspaceTaskLinks } = arguments[5]')
    .replace(/^import\s+\{\s*usePersonalWorkspaceConversationLinks\s*\}\s+from\s+['"]\.\.\/\.\.\/composables\/usePersonalWorkspaceConversationLinks\.js['"];?\s*$/gm, 'var { usePersonalWorkspaceConversationLinks } = arguments[5]')
    .replace(/^import\s+HallMessageParts\s+from\s+['"]\.\/HallMessageParts\.vue['"];?\s*$/gm, 'var HallMessageParts = { template: \'<section class="hall-message-parts-stub" />\', props: [\'parts\', \'conversationId\', \'identityKey\'] }')
    .replace(/^import\s+BountyTextSelectionArchive\s+from\s+['"]\.\/BountyTextSelectionArchive\.vue['"];?\s*$/gm, 'var BountyTextSelectionArchive = { template: \'<section class="bounty-text-selection-archive-stub" />\', props: [\'conversationId\', \'identityKey\', \'message\'] }')
    .replace(/^import\s+HallConversationHistory\s+from\s+['"]\.\/HallConversationHistory\.vue['"];?\s*$/gm, 'var HallConversationHistory = { template: \'<section class="hall-conversation-history-stub" />\', props: [\'conversations\', \'deletingId\', \'disabled\', \'error\', \'hasMore\', \'loading\', \'selectedId\'] }')
    .replace(/^import\s+BountyTypedOutcomeCard\s+from\s+['"]\.\/BountyTypedOutcomeCard\.vue['"];?\s*$/gm, 'var BountyTypedOutcomeCard = { template: \'<section class="bounty-typed-outcome-card-stub" />\', props: [\'projection\'], emits: [\'reply\', \'confirm-proposal\'] }')
    .replace(/^import\s+HallVoiceControls\s+from\s+['"].\/HallVoiceControls\.vue['"];?\s*$/gm, 'var HallVoiceControls = { template: \'<div class="hall-voice-controls-stub"></div>\', props: [\'voice\'] }')
    .replace(/^import\s+HallAccountEntry\s+from\s+['"]\.\/HallAccountEntry\.vue['"];?\s*$/gm, 'var HallAccountEntry = { name: \'HallAccountEntry\', template: \'<button class="hall-account-entry-stub" type="button"></button>\', props: [\'avatar\', \'compact\', \'displayName\', \'disabled\'], emits: [\'open-profile\'] }')
    .replace(/^import\s+\{\s*marked\s*\}\s+from\s+['"]marked['"];?\s*$/gm, 'var marked = Object.assign(value => value, { setOptions: () => {}, parse: value => value })')
    .replace(/^import\s+DOMPurify\s+from\s+['"]dompurify['"];?\s*$/gm, 'var DOMPurify = { sanitize: value => value }')
    .replace(/^import\s+WorkspaceWriteRecovery\s+from\s+['"][^'"]+['"];?\s*$/gm, "var WorkspaceWriteRecovery = { template: '<section />', props: ['pending'], emits: ['retry'] }")
  .replace('export default', 'return')

  const unresolvedImports = scriptBody.match(/^import\s.+$/gm)
  if (unresolvedImports?.length) throw new SyntaxError(`Unsupported SFC imports in ${relativePath}: ${unresolvedImports.join(', ')}`)

  return new Function('Vue', 'HallChatComposer', 'juyitingGame', 'classifyViewportResize', 'wenAmount', 'chatPanelDependencies', 'ordinaryCancellation', 'runtimeAgentApi', scriptBody)(Vue, HallChatComposer, hallGameMock, classifyViewportResizeMock, wenAmount, chatPanelDependencies, ordinaryCancellation, runtimeAgentApi, taskPresentation, assigneeCandidates, discussionTurnHelpers, recommendationHelpers, HallMessageWindow, historyWindowHelpers, { ...pageReturn, ...returnState }, editor, delivery)
}

const stubs = {
  'var-dialog': true,
  'var-icon': { template: '<i />' }
}

// ChatPanel's delivery adapters are covered by dedicated contract tests. Component tests
// substitute network-bound surfaces, keeping this SFC test focused on presentation behavior.
let chatPanelDependencies
const createChatPanelDependencies = () => {
  const directory = () => ({
    links: Vue.ref([]), nextCursor: Vue.ref(null), listState: Vue.ref('empty'), loading: Vue.ref(false),
    pendingWrites: Vue.ref([]), writeNotice: Vue.ref(''), retryWrite: async () => null, actionState: Vue.ref('idle'), error: Vue.ref(''), load: async () => true, loadMore: async () => false,
    attach: async () => null, detach: async () => null, dispose: () => {}
  })
  return {
    outputPreviewKind: () => 'none',
    outputSource: (...parts) => parts,
    useOutputs: () => ({
      state: Vue.ref('ready'), message: Vue.ref(''), items: Vue.ref([]), loading: Vue.ref(false),
      cacheKey: Vue.ref(''), refresh: async () => true, preview: async () => new Blob(), download: async () => new Blob()
    }),
    saveOutputBlob: () => {},
    useApiStore: () => ({ authorizationGeneration: 0 }),
    useGlobalStore: () => ({ user: {}, getUserId: '', getOpenid: '' }),
    usePersonalWorkspace: () => ({
      loading: Vue.ref(false), listState: Vue.ref('empty'), error: Vue.ref(''), items: Vue.ref([]),
      detail: Vue.ref(null), refresh: async () => true, select: async () => null, dispose: () => {}
    }),
    usePersonalWorkspaceExecutionHistory: () => ({
      rosterState: Vue.ref('ready'), capabilityState: Vue.ref('ready'), capabilityError: Vue.ref(''),
      rosterError: Vue.ref(''), selectedAgent: Vue.ref(null), allowedMimeTypes: Vue.ref([]),
      generationEnabled: Vue.ref(false), executionState: Vue.ref('idle'), execution: Vue.ref(null),
      completionNotice: Vue.ref(''), error: Vue.ref(''), loadCapabilities: async () => true,
      loadAgents: async () => true, selectAgent: () => {}, create: async () => null,
      adoptExecution: () => false, revokeInputs: async () => null, dispose: () => {}
    }),
    usePersonalWorkspaceTaskLinks: directory,
    usePersonalWorkspaceConversationLinks: directory
  }
}

const makeHallStageProps = (overrides = {}) => ({
  agentKey: agent => agent.agentId,
  agentStyle: () => ({}),
  portraitName: agent => agent.name,
  portraitShortName: agent => agent.name,
  portraitStyle: () => ({}),
  roleClass: () => '',
  statusClass: () => '',
  statusText: () => '',
  tasksTotal: 3,
  visibleAgents: [],
  ...overrides
})

const cssRule = (source, selector) => {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = source.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`))
  return match?.[1] || ''
}

const deferred = () => {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const flushPromises = async () => {
  await Promise.resolve()
  await Promise.resolve()
  await Vue.nextTick()
  await flushStageFrames()
}

const waitForStageReady = async () => {
  for (let pass = 0; pass < 3; pass += 1) await flushPromises()
}

after(() => restoreGlobalDomRuntime())
afterEach(() => {
  restoreHallVisibility?.()
  restoreHallVisibility = null
  for (const wrapper of mountedWrappers) wrapper.unmount()
  mountedWrappers.clear()
  stagedFrames.clear()
})

// Shared by the component and actual-mounted Hall suites, including targeted runs.
before(async () => {
  installGlobalDomRuntime()
  const { mount: rawMount } = await import('@vue/test-utils')
  mount = (...args) => {
    const wrapper = rawMount(...args)
    const unmount = wrapper.unmount.bind(wrapper)
    wrapper.unmount = () => {
      mountedWrappers.delete(wrapper)
      return unmount()
    }
    mountedWrappers.add(wrapper)
    void Promise.resolve().then(() => flushStageFrames())
    return wrapper
  }
  Vue = await import('vue')
  chatPanelDependencies = createChatPanelDependencies()
  wenAmount = await import('../src/utils/wenAmount.js')
  ;({ classifyViewportResize: classifyViewportResizeMock } = await import('../src/game/camera/resizePolicy.js'))
  hallGameMock = {
    destroy: () => {},
    mount: async (_container, options = {}) => {
      options.onReady?.()
    },
    setSelectedAgent: () => {},
    start: () => {},
    syncAgents: () => {}
  }
  BottomDock = loadSfc('../src/components/juyiting/BottomDock.vue')
  BountyPanel = loadSfc('../src/components/juyiting/BountyPanel.vue')
  HallChatComposer = loadSfc('../src/components/juyiting/HallChatComposer.vue')
  HallMessageWindow = loadSfc('../src/components/juyiting/HallMessageWindow.vue')
  ChatPanel = loadSfc('../src/components/juyiting/ChatPanel.vue')
  CommandPanel = loadSfc('../src/components/juyiting/CommandPanel.vue')
  CoordinationPanel = loadSfc('../src/components/juyiting/CoordinationPanel.vue')
  HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
  LibraryPanel = loadSfc('../src/components/juyiting/LibraryPanel.vue')
  PersonaCatalogPanel = loadSfc('../src/components/juyiting/PersonaCatalogPanel.vue')
  SelectedAgentCard = loadSfc('../src/components/juyiting/SelectedAgentCard.vue')
})

const selectedBudget = (wrapper, task, agents, overrides = {}) => ({ state: 'READY', taskVersion: task.taskVersion, taskId: task.id,
  scope: `${wrapper.props('authorizationGeneration')}\u0000${wrapper.props('identityScope')}`, idsKey: JSON.stringify(agents.map(a => a.agentId).sort()),
  quotesByAgentId: new Map(agents.map(a => [a.agentId, overrides[a.agentId] ?? a.taskQuote])) })
const syntheticTaskQuote = () => ({ state: 'AVAILABLE', quoteId: 'fixture-quote', recommendationId: 'fixture-recommendation', amount: { amountMinor: '13', currency: 'WEN' }, unavailableReason: null })

describe('JuyiHall component behavior', () => {

  it('classifies panel layouts for desktop, landscape touch, and portrait touch viewports', async () => {
    const { classifyPanelLayout } = await import('../src/composables/juyiting/useHallPanels.js')

    expect(classifyPanelLayout({ isMobileCoarse: false, experienceMode: 'portrait-command' })).to.equal('center-modal')
    expect(classifyPanelLayout({ isMobileCoarse: true, experienceMode: 'landscape-map' })).to.equal('full-window')
    expect(classifyPanelLayout({ isMobileCoarse: true, experienceMode: 'portrait-command' })).to.equal('full-window')
  })

  it('locks every SelectedAgentCard action and pointer surface during voice capture', async () => {
    const props = {
      abilityText: () => '军情推演',
      agent: { agentId: 'wuyong', name: '吴用', status: 'idle' },
      locked: true,
      portraitName: () => '智多星',
      portraitStyle: () => ({}),
      statusText: () => '候令'
    }
    const wrapper = mount(SelectedAgentCard, { props, global: { stubs } })
    const hallSource = readFileSync(new URL('../src/components/world/JuyiHall.vue', import.meta.url), 'utf8')

    expect(hallSource).to.include(':locked="voiceInteractionLocked"')
    expect(wrapper.attributes('inert')).to.equal('')
    expect(wrapper.attributes('aria-disabled')).to.equal('true')
    expect(wrapper.findAll('button')).to.have.length(2)
    wrapper.findAll('button').forEach(button => expect(button.attributes('disabled')).to.equal(''))
    await wrapper.find('.card-close').trigger('click')
    await wrapper.find('.card-action').trigger('click')
    await wrapper.trigger('pointerdown')
    expect(wrapper.emitted('close-card')).to.equal(undefined)
    expect(wrapper.emitted('open-agents')).to.equal(undefined)

    await wrapper.setProps({ locked: false })
    expect(wrapper.attributes('inert')).to.equal(undefined)
    expect(wrapper.attributes('aria-disabled')).to.equal(undefined)
    wrapper.findAll('button').forEach(button => expect(button.attributes('disabled')).to.equal(undefined))
    await wrapper.find('.card-close').trigger('click')
    await wrapper.find('.card-action').trigger('click')
    expect(wrapper.emitted('close-card')).to.have.length(1)
    expect(wrapper.emitted('open-agents')).to.have.length(1)
    wrapper.unmount()
  })

  it('exposes accessible modal dialog wiring and focus lifecycle hooks', () => {
    const source = readFileSync(new URL('../src/components/world/JuyiHall.vue', import.meta.url), 'utf8')

    expect(source).to.include(`:role="renderedWorkbenchPage ? 'region' : 'dialog'"`)
    expect(source).to.include(`:aria-modal="renderedWorkbenchPage ? null : 'true'"`)
    expect(source).to.include(`:aria-labelledby="renderedWorkbenchPage ? null : panelTitleId"`)
    expect(source).to.include('aria-label="关闭面板"')
    expect(source).to.include('@keydown="handlePanelKeydown"')
    expect(source).to.include('restorePanelFocus')
  })

  it('focuses and traps a modal panel then restores the prior focus', async () => {
    const { focusHallPanel, restorePanelFocus, trapPanelFocus } = await import('../src/composables/juyiting/useHallPanels.js')
    const prior = document.createElement('button')
    const panel = document.createElement('section')
    const first = document.createElement('button')
    const last = document.createElement('input')
    panel.tabIndex = -1
    panel.append(first, last)
    document.body.append(prior, panel)
    prior.focus()

    try {
      focusHallPanel(panel)
      expect(document.activeElement).to.equal(first)
      last.focus()
      const forward = new global.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
      trapPanelFocus(forward, panel)
      expect(document.activeElement).to.equal(first)
      first.focus()
      const backward = new global.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })
      trapPanelFocus(backward, panel)
      expect(document.activeElement).to.equal(last)
      restorePanelFocus(prior)
      expect(document.activeElement).to.equal(prior)
    } finally {
      prior.remove()
      panel.remove()
    }
  })

  it('keeps panel layout a pure experience-mode projection', async () => {
    const { useHallPanels } = await import('../src/composables/juyiting/useHallPanels.js')
    const experienceMode = Vue.ref('portrait-command')
    const isMobileCoarse = Vue.ref(true)
    const Harness = {
      setup() {
        const { panelLayout } = useHallPanels({ experienceMode, isMobileCoarse })
        return () => Vue.h('div', { class: panelLayout.value }, panelLayout.value)
      }
    }
    const wrapper = mount(Harness)
    await Vue.nextTick()
    expect(wrapper.classes()).to.include('full-window')
    experienceMode.value = 'landscape-map'
    await Vue.nextTick()
    expect(wrapper.classes()).to.include('full-window')
    wrapper.unmount()
  })

  it('wires the exact responsive panel class and immediate HallStage interaction lock', () => {
    const source = readFileSync(new URL('../src/components/world/JuyiHall.vue', import.meta.url), 'utf8')

    expect(source).to.include(':interaction-locked="isPanelSessionActive || voiceInteractionLocked"')
    expect(source).to.include(':class="[`panel-${renderedPanel}`, `layout-${panelLayout}`]"')
    expect(source).to.include('layout-full-window')
    expect(source).not.to.include('panel-orientation')
    expect(source).to.include('panelReturnPanel')
    expect(source).to.include('layout-center-modal')
  })

  it('locks and unlocks map interaction immediately for panels and cleans up on unmount', async () => {
    const lockCalls = []
    hallGameMock = {
      destroy: () => {},
      mount: async (_container, options = {}) => options.onReady?.(),
      setInteractionLocked: (...args) => lockCalls.push(args),
      setSelectedAgent: () => {}, start: () => {}, syncAgents: () => {}, syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const wrapper = mount(HallStage, { global: { stubs }, props: makeHallStageProps({ interactionLocked: true }) })
    await flushPromises()
    await wrapper.setProps({ interactionLocked: false })
    wrapper.unmount()

    expect(lockCalls).to.deep.include.members([[true, 'panel'], [false, 'panel']])
    expect(lockCalls.at(-1)).to.deep.equal([true, 'destroy'])
  })

  it('waits for a nonzero melon layout before publishing scene readiness', async () => {
    hallGameMock = {
      destroy: () => {},
      mount: async (_container, options = {}) => options.onReady?.(),
      setInteractionLocked: () => {}, start: () => {}, syncAgents: () => {}, syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const wrapper = mount(HallStage, { global: { stubs }, props: makeHallStageProps() })
    const melonLayer = wrapper.find('.melon-layer')
    melonLayer.element.dataset.testLayout = 'zero'

    try {
      await flushPromises()
      expect(wrapper.find('.hall-board').classes()).not.to.include('is-melon-ready')

      expect(stagedFrames.size).to.be.greaterThan(0)
    } finally {
      wrapper.unmount()
    }
  })

  it('classifies visual viewport keyboard resizing without fitting the map transform', async () => {
    const originalVisualViewport = global.window.visualViewport
    const originalInnerWidth = global.window.innerWidth
    const originalInnerHeight = global.window.innerHeight
    const visualListeners = []
    const resizeCalls = []
    let visualHeight = 800
    Object.defineProperty(global.window, 'innerWidth', { configurable: true, value: 500 })
    Object.defineProperty(global.window, 'innerHeight', { configurable: true, value: 800 })
    Object.defineProperty(global.window, 'visualViewport', { configurable: true, value: {
      get height() { return visualHeight },
      addEventListener: (_event, callback) => visualListeners.push(callback),
      removeEventListener: () => {}
    } })
    hallGameMock = {
      destroy: () => {}, mount: async (_container, options = {}) => options.onReady?.(),
      resizeViewport: change => resizeCalls.push(change), setInteractionLocked: () => {},
      setSelectedAgent: () => {}, start: () => {}, syncAgents: () => {}, syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')

    try {
      const wrapper = mount(HallStage, { attachTo: document.body, global: { stubs }, props: makeHallStageProps() })
      await flushPromises()
      const input = document.createElement('input')
      document.body.appendChild(input)
      input.focus()
      visualHeight = 560
      visualListeners.forEach(listener => listener())
      await flushPromises()

      expect(resizeCalls.at(-1)).to.include({ kind: 'keyboard', width: 500, height: 560 })
      expect(hallGameMock.fitToViewport).to.equal(undefined)
      wrapper.unmount()
      input.remove()
    } finally {
      Object.defineProperty(global.window, 'visualViewport', { configurable: true, value: originalVisualViewport })
      Object.defineProperty(global.window, 'innerWidth', { configurable: true, value: originalInnerWidth })
      Object.defineProperty(global.window, 'innerHeight', { configurable: true, value: originalInnerHeight })
    }
  })

  it('coalesces resize races, keeps keyboard close classified, and requires an explicit orientation signal', async () => {
    const originals = {
      innerWidth: global.window.innerWidth,
      innerHeight: global.window.innerHeight,
      visualViewport: global.window.visualViewport,
      requestAnimationFrame: global.window.requestAnimationFrame,
      cancelAnimationFrame: global.window.cancelAnimationFrame
    }
    const visualListeners = []
    const frames = new Map()
    const resizeCalls = []
    let frameId = 0
    let visualHeight = 800
    Object.defineProperty(global.window, 'innerWidth', { configurable: true, value: 500, writable: true })
    Object.defineProperty(global.window, 'innerHeight', { configurable: true, value: 800, writable: true })
    Object.defineProperty(global.window, 'visualViewport', { configurable: true, value: {
      get height() { return visualHeight },
      addEventListener: (_event, callback) => visualListeners.push(callback),
      removeEventListener: () => {}
    } })
    global.window.requestAnimationFrame = callback => { frames.set(++frameId, callback); return frameId }
    global.window.cancelAnimationFrame = id => frames.delete(id)
    const flushFrame = () => {
      const pending = [...frames.entries()]
      frames.clear()
      pending.forEach(([, callback]) => callback(0))
    }
    hallGameMock = {
      destroy: () => {}, mount: async (_container, options = {}) => options.onReady?.(),
      resizeViewport: change => resizeCalls.push(change), setInteractionLocked: () => {},
      setSelectedAgent: () => {}, start: () => {}, syncAgents: () => {}, syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    let wrapper
    const input = document.createElement('input')
    document.body.appendChild(input)

    try {
      wrapper = mount(HallStage, { attachTo: document.body, global: { stubs }, props: makeHallStageProps() })
      for (let pass = 0; pass < 5; pass += 1) {
        await flushPromises()
        flushFrame()
      }
      await flushPromises()
      resizeCalls.length = 0
      input.focus()
      global.window.innerHeight = 560
      global.window.dispatchEvent(new global.window.Event('resize'))
      expect(resizeCalls).to.have.length(0)
      visualHeight = 560
      visualListeners.forEach(listener => listener())
      flushFrame()
      expect(resizeCalls).to.have.length(1)
      expect(resizeCalls[0].kind).to.equal('keyboard')

      input.blur()
      global.window.innerHeight = 800
      visualHeight = 800
      global.window.dispatchEvent(new global.window.Event('resize'))
      visualListeners.forEach(listener => listener())
      flushFrame()
      expect(resizeCalls.at(-1).kind).to.equal('keyboard')

      resizeCalls.length = 0
      global.window.innerWidth = 800
      global.window.innerHeight = 500
      visualHeight = 500
      global.window.dispatchEvent(new global.window.Event('resize'))
      visualListeners.forEach(listener => listener())
      await flushPromises()
      flushFrame()
      await flushPromises()
      expect(resizeCalls.filter(call => call.kind === 'layout')).to.have.length(1)
      expect(resizeCalls).to.have.length(1)
    } finally {
      wrapper?.unmount()
      input.remove()
      Object.defineProperty(global.window, 'innerWidth', { configurable: true, value: originals.innerWidth })
      Object.defineProperty(global.window, 'innerHeight', { configurable: true, value: originals.innerHeight })
      Object.defineProperty(global.window, 'visualViewport', { configurable: true, value: originals.visualViewport })
      global.window.requestAnimationFrame = originals.requestAnimationFrame
      global.window.cancelAnimationFrame = originals.cancelAnimationFrame
    }
  })

  it('shows loading, times out at 15 seconds, retries fresh, and ignores stale ready callbacks', async () => {
    const originalSetTimeout = global.window.setTimeout
    const originalClearTimeout = global.window.clearTimeout
    const timers = []
    const readyCallbacks = []
    const lockCalls = []
    let destroyCalls = 0
    let syncCalls = 0
    global.window.setTimeout = (callback, delay) => {
      timers.push({ callback, delay, cleared: false })
      return timers.length
    }
    global.window.clearTimeout = id => { if (timers[id - 1]) timers[id - 1].cleared = true }
    hallGameMock = {
      destroy: () => { destroyCalls += 1 },
      mount: (_container, options = {}) => {
        readyCallbacks.push(options.onReady)
        return readyCallbacks.length === 1 ? new Promise(() => {}) : Promise.resolve()
      },
      setInteractionLocked: (...args) => lockCalls.push(args), setSelectedAgent: () => {}, start: () => {},
      syncAgents: () => { syncCalls += 1 }, syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')

    try {
      const wrapper = mount(HallStage, { global: { stubs }, props: makeHallStageProps() })
      await Vue.nextTick()
      expect(wrapper.text()).to.include('聚义地图加载中…')
      expect(timers[0].delay).to.equal(15000)
      expect(lockCalls).to.deep.include([true, 'loading'])

      timers[0].callback()
      await Vue.nextTick()
      expect(wrapper.text()).to.include('地图加载超时，请重试')
      expect(lockCalls).to.deep.include([false, 'loading'])
      expect(destroyCalls).to.equal(1)
      await wrapper.find('.scene-error button').trigger('click')
      await flushPromises()
      expect(destroyCalls).to.equal(1)
      readyCallbacks[1]()
      await flushPromises()
      const syncAfterFreshReady = syncCalls
      readyCallbacks[0]()
      await flushPromises()

      expect(syncCalls).to.equal(syncAfterFreshReady)
      wrapper.unmount()
      expect(destroyCalls).to.equal(2)
      expect(timers.every(timer => timer.cleared || timer.delay !== 15000)).to.equal(true)
    } finally {
      global.window.setTimeout = originalSetTimeout
      global.window.clearTimeout = originalClearTimeout
    }
  })

  it('keeps HallStage loading unless JuyitingGame confirms a built scene and publishes success once', async () => {
    const { JuyitingGame } = await import('../src/game/JuyitingGame.js')
    const makeContractGame = (sceneBuildState) => {
      const game = new JuyitingGame()
      let activeStage = null
      let sceneReadyCallback = null
      let readyCount = 0
      const me = {
        game: { viewport: { width: 960, height: 640 } },
        state: {
          USER: 100,
          PLAY: 0,
          set: (_id, stage) => { activeStage = stage },
          change: () => activeStage?.onResetEvent?.(),
          pause: () => {}
        },
        video: { destroy: () => {} }
      }
      const scene = {
        sceneBuildState,
        onReady: callback => { sceneReadyCallback = callback },
        onResetEvent: () => {
          if (scene.sceneBuildState === 'ready') sceneReadyCallback?.()
        },
        onDestroyEvent: () => {},
        setInteractionLocked: () => {},
        setSelectedAgent: () => {},
        syncAgents: () => {},
        syncHotspots: () => {}
      }
      game.mount = async (_container, options = {}) => {
        const mountToken = ++game._generation
        game._mountToken = mountToken
        game._me = me
        game._hallScene = scene
        game._callbacks = {
          ...options,
          onReady: () => {
            readyCount += 1
            options.onReady?.()
          }
        }
        scene.onReady(() => game._publishReadyIfSceneBuilt(mountToken))
        game._startGame(me, mountToken)
        return { ready: true }
      }
      return { game, readyCount: () => readyCount }
    }

    const failed = makeContractGame('failed')
    hallGameMock = failed.game
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const failedWrapper = mount(HallStage, { global: { stubs }, props: makeHallStageProps() })
    await new Promise(resolve => setTimeout(resolve, 240))
    await Vue.nextTick()
    expect(failed.readyCount()).to.equal(0)
    expect(failedWrapper.find('.hall-board').classes()).not.to.include('is-melon-ready')
    expect(failedWrapper.find('.scene-loading').exists()).to.equal(true)
    failedWrapper.unmount()

    const succeeded = makeContractGame('ready')
    hallGameMock = succeeded.game
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const succeededWrapper = mount(HallStage, { global: { stubs }, props: makeHallStageProps() })
    await new Promise(resolve => setTimeout(resolve, 240))
    await Vue.nextTick()
    expect(succeeded.readyCount()).to.equal(1)
    expect(succeededWrapper.find('.hall-board').classes()).to.include('is-melon-ready')
    expect(succeededWrapper.find('.scene-loading').exists()).to.equal(false)
    succeededWrapper.unmount()
  })

  it('keeps timeout terminal when the old mount resolves late and retries one fresh mount', async () => {
    const originalSetTimeout = global.window.setTimeout
    const originalClearTimeout = global.window.clearTimeout
    const timers = []
    const oldMount = deferred()
    const readyCallbacks = []
    const lockCalls = []
    let mountCalls = 0
    let startCalls = 0
    let destroyCalls = 0
    global.window.setTimeout = (callback, delay) => { timers.push({ callback, delay }); return timers.length }
    global.window.clearTimeout = () => {}
    hallGameMock = {
      destroy: () => { destroyCalls += 1 },
      mount: async (_container, options = {}) => {
        mountCalls += 1
        readyCallbacks.push(options.onReady)
        if (mountCalls === 1) await oldMount.promise
      },
      setInteractionLocked: (...args) => lockCalls.push(args), setSelectedAgent: () => {},
      start: () => { startCalls += 1 }, syncAgents: () => {}, syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    let wrapper
    try {
      wrapper = mount(HallStage, { global: { stubs }, props: makeHallStageProps() })
      await Vue.nextTick()
      timers.find(timer => timer.delay === 15000).callback()
      await Vue.nextTick()
      expect(destroyCalls).to.equal(1)
      expect(wrapper.emitted('simulation-reset')).to.have.length(1)
      const lockCountAfterTimeout = lockCalls.length
      oldMount.resolve()
      await flushPromises()
      readyCallbacks[0]()
      await flushPromises()
      expect(startCalls).to.equal(0)
      expect(lockCalls).to.have.length(lockCountAfterTimeout)

      await wrapper.find('.scene-error button').trigger('click')
      await flushPromises()
      expect(mountCalls).to.equal(2)
      expect(destroyCalls).to.equal(1)
      expect(wrapper.emitted('simulation-reset')).to.have.length(2)
    } finally {
      wrapper?.unmount()
      global.window.setTimeout = originalSetTimeout
      global.window.clearTimeout = originalClearTimeout
    }
  })

  it('passes rollback mode into the game mount and declares lifecycle reset wiring', async () => {
    let mountOptions
    hallGameMock = {
      destroy: () => {},
      mount: async (_container, options = {}) => {
        mountOptions = options
        options.onReady?.()
      },
      setInteractionLocked: () => {}, setSelectedAgent: () => {},
      start: () => {}, syncAgents: () => {}, syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const wrapper = mount(HallStage, {
      global: { stubs },
      props: makeHallStageProps({ simulationEnabled: false })
    })
    await flushPromises()

    expect(mountOptions.simulationEnabled).to.equal(false)
    expect(readFileSync(new URL('../src/components/world/JuyiHall.vue', import.meta.url), 'utf8'))
      .to.include('@simulation-reset="resetSimulationLifecycle"')
    wrapper.unmount()
  })

  it('restarts a timed-out replacement engine from a fresh authoritative snapshot', async () => {
    const { useHallCommandQueue } = await import('../src/composables/juyiting/useHallCommandQueue.js')
    const { useHallSceneState } = await import('../src/composables/juyiting/useHallSceneState.js')
    const originalSetTimeout = global.window.setTimeout
    const originalClearTimeout = global.window.clearTimeout
    const timers = []
    const engines = [[], []]
    let mountIndex = 0
    const movementRuntime = {
      sceneId: 'juyiting-main', movementSchemaVersion: '1', navGraphVersion: 'graph-v1',
      spriteManifestVersion: 'persona-sheets-v1', width: 400, height: 300,
      regions: [
        { regionId: 'main-seat' },
        { regionId: 'council-table' }
      ],
      nodes: [], edges: [], obstacles: [],
      slots: [{
        stableId: 'home-songjiang', slotId: 'home-songjiang', regionId: 'main-seat',
        point: { x: 20, y: 20 }, personaCode: 'songjiang', kind: 'home'
      }]
    }
    const authoritativeSnapshot = {
      sceneId: 'juyiting-main', sceneVersion: 16,
      states: [{
        agentId: 'agent-songjiang', personaCode: 'songjiang',
        behavior: 'moving_to_discussion', targetRegionId: 'council-table',
        stateVersion: 16, startedAt: 1_000, expectedArrivalAt: 5_000, phase: 'moving'
      }]
    }
    global.window.setTimeout = (callback, delay) => {
      timers.push({ callback, delay })
      return timers.length
    }
    global.window.clearTimeout = () => {}
    hallGameMock = {
      destroy: () => {},
      mount: async (_container, options = {}) => {
        mountIndex += 1
        options.onReady?.()
      },
      getMovementRuntime: () => movementRuntime,
      enqueueMovementCommands: ([command]) => {
        engines[mountIndex - 1].push(command)
        return [{ accepted: true }]
      },
      cancelMovement: () => true,
      setInteractionLocked: () => {}, setSelectedAgent: () => {},
      start: () => {}, syncAgents: () => {}, syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const commandQueue = useHallCommandQueue()
    const sceneState = useHallSceneState({ commandQueue, now: () => 2_000 })
    const Harness = {
      setup() {
        const onSimulationReady = ({ movementRuntime: map, simulation }) => {
          sceneState.setMapRuntime(map)
          commandQueue.setSimulation(simulation)
          sceneState.applySnapshot(authoritativeSnapshot)
        }
        const onSimulationReset = () => {
          commandQueue.setSimulation(null)
          sceneState.reset()
        }
        return () => Vue.h(HallStage, {
          ...makeHallStageProps(),
          onSimulationReady,
          onSimulationReset
        })
      }
    }
    let wrapper
    try {
      wrapper = mount(Harness, { global: { stubs } })
      await waitForStageReady()
      expect(engines[0]).to.have.length(1)

      timers.find(timer => timer.delay === 15000).callback()
      await Vue.nextTick()
      await wrapper.find('.scene-error button').trigger('click')
      await flushPromises()

      expect(mountIndex).to.equal(2)
      expect(engines[1]).to.have.length(1)
      expect(engines[1][0]).to.include({ agentId: 'agent-songjiang', stateVersion: 16 })
    } finally {
      wrapper?.unmount()
      global.window.setTimeout = originalSetTimeout
      global.window.clearTimeout = originalClearTimeout
    }
  })

  it('blocks stage actions while loading and reapplies the loading lock after mount resolves', async () => {
    const pendingMount = deferred()
    const lockCalls = []
    const zoomCalls = []
    const resetCalls = []
    let readyCallback
    hallGameMock = {
      destroy: () => {},
      mount: async (_container, options = {}) => {
        readyCallback = options.onReady
        await pendingMount.promise
      },
      resetToMainHall: () => resetCalls.push(true),
      setInteractionLocked: (...args) => lockCalls.push(args),
      setSelectedAgent: () => {}, start: () => {}, syncAgents: () => {}, syncHotspots: () => {},
      zoomBy: delta => zoomCalls.push(delta)
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const wrapper = mount(HallStage, { global: { stubs }, props: makeHallStageProps({ isMobileCoarse: true }) })
    const board = wrapper.find('.hall-board')

    await board.trigger('keydown', { key: '+' })
    await board.trigger('keydown', { key: '0' })
    await wrapper.find('.orientation-action').trigger('click')
    expect(zoomCalls).to.deep.equal([])
    expect(resetCalls).to.deep.equal([])

    pendingMount.resolve()
    await waitForStageReady()
    expect(lockCalls.filter(call => call[0] === true && call[1] === 'loading')).to.have.length(2)

    readyCallback()
    await flushPromises()
    expect(lockCalls.filter(call => call[0] === false && call[1] === 'loading')).to.have.length(1)
    wrapper.unmount()
  })

  it('shows an accessible return-main-hall control away from preset and hides it during a panel lock', async () => {
    let resetCalls = 0
    hallGameMock = {
      destroy: () => {}, mount: async (_container, options = {}) => options.onReady?.(),
      getCameraSnapshot: () => ({ presetKey: 'desktop', transform: { zoom: 1, offsetX: 0, offsetY: 0 } }),
      resetToMainHall: () => { resetCalls += 1 }, setInteractionLocked: () => {},
      setSelectedAgent: () => {}, start: () => {}, syncAgents: () => {}, syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const wrapper = mount(HallStage, { global: { stubs }, props: makeHallStageProps() })
    await flushPromises()
    await wrapper.find('.hall-board').trigger('wheel')
    await Vue.nextTick()

    const button = wrapper.find('.return-main-hall')
    expect(button.attributes('aria-label')).to.equal('回主厅')
    expect(button.attributes('title')).to.equal('回主厅')
    await button.trigger('click')
    expect(resetCalls).to.equal(1)
    await wrapper.setProps({ interactionLocked: true })
    expect(wrapper.find('.return-main-hall').exists()).to.equal(false)
    wrapper.unmount()
  })

  it('uses screen-to-world center math for return visibility at non-unit zoom', async () => {
    const originalInnerWidth = global.window.innerWidth
    const originalInnerHeight = global.window.innerHeight
    Object.defineProperty(global.window, 'innerWidth', { configurable: true, value: 500 })
    Object.defineProperty(global.window, 'innerHeight', { configurable: true, value: 800 })
    const snapshot = {
      presetKey: 'mobilePortrait',
      transform: { zoom: 1.25, offsetX: -727.5, offsetY: 12.5 }
    }
    hallGameMock = {
      destroy: () => {}, mount: async (_container, options = {}) => options.onReady?.(),
      getCameraSnapshot: () => snapshot, setInteractionLocked: () => {}, setSelectedAgent: () => {},
      start: () => {}, syncAgents: () => {}, syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')

    let wrapper
    try {
      wrapper = mount(HallStage, { global: { stubs }, props: makeHallStageProps() })
      await waitForStageReady()
      expect(wrapper.find('.return-main-hall').exists()).to.equal(false)

      snapshot.transform = { zoom: 1.25, offsetX: -791.25, offsetY: 12.5 }
      await wrapper.find('.hall-board').trigger('wheel')
      await waitForStageReady()
      expect(wrapper.find('.return-main-hall').exists()).to.equal(true)
    } finally {
      wrapper?.unmount()
      Object.defineProperty(global.window, 'innerWidth', { configurable: true, value: originalInnerWidth })
      Object.defineProperty(global.window, 'innerHeight', { configurable: true, value: originalInnerHeight })
    }
  })

  it('throttles return refresh, polls reset completion, and cancels callbacks on unmount', async () => {
    const originalRaf = global.window.requestAnimationFrame
    const originalCancelRaf = global.window.cancelAnimationFrame
    const originalInnerWidth = global.window.innerWidth
    const originalInnerHeight = global.window.innerHeight
    const originalResizeObserver = Object.getOwnPropertyDescriptor(global.window, 'ResizeObserver')
    const viewportRect = { x: 0, y: 0, top: 0, left: 0, right: 960, bottom: 640, width: 960, height: 640, toJSON: () => ({}) }
    const frames = new Map()
    let frameId = 0
    let snapshotCalls = 0
    let resetCalls = 0
    let animation = null
    class FixtureResizeObserver {
      constructor(callback) { this.callback = callback }
      observe(target) { this.callback([{ target, contentRect: viewportRect }]) }
      disconnect() {}
    }
    Object.defineProperty(global.window, 'innerWidth', { configurable: true, value: 960 })
    Object.defineProperty(global.window, 'innerHeight', { configurable: true, value: 640 })
    Object.defineProperty(global.window, 'ResizeObserver', { configurable: true, value: FixtureResizeObserver })
    global.window.requestAnimationFrame = callback => { frames.set(++frameId, callback); return frameId }
    global.window.cancelAnimationFrame = id => frames.delete(id)
    const runNextFrame = () => {
      const entry = frames.entries().next().value
      if (!entry) return null
      frames.delete(entry[0])
      entry[1](0)
      return entry[1]
    }
    const pumpFrames = async (limit = 8) => {
      for (let pass = 0; pass < limit; pass += 1) {
        await flushPromises()
        if (!frames.size) return
        runNextFrame()
      }
      await flushPromises()
      expect(frames.size, `viewport fixture did not settle within ${limit} frames`).to.equal(0)
    }
    hallGameMock = {
      destroy: () => {}, mount: async (_container, options = {}) => options.onReady?.(),
      getCameraSnapshot: () => {
        snapshotCalls += 1
        return { presetKey: 'desktop', animation, transform: { zoom: 1, offsetX: 0, offsetY: 0 } }
      },
      resetToMainHall: () => { resetCalls += 1; animation = { startedAt: 0, durationMs: 200 } },
      setInteractionLocked: () => {}, setSelectedAgent: () => {}, start: () => {}, syncAgents: () => {}, syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    let wrapper
    try {
      wrapper = mount(HallStage, { global: { stubs }, props: makeHallStageProps() })
      wrapper.find('.melon-layer').element.getBoundingClientRect = () => viewportRect
      await pumpFrames()
      const baseline = snapshotCalls
      await wrapper.find('.hall-board').trigger('wheel')
      await wrapper.find('.hall-board').trigger('wheel')
      expect(frames.size).to.equal(1)
      runNextFrame()
      expect(snapshotCalls).to.equal(baseline + 1)

      await wrapper.find('.return-main-hall').trigger('click')
      expect(resetCalls).to.equal(1)
      runNextFrame()
      expect(frames.size).to.equal(1)
      animation = null
      const staleCallback = runNextFrame()
      expect(frames.size).to.equal(0)
      const beforeUnmount = snapshotCalls
      wrapper.unmount()
      wrapper = null
      staleCallback?.(0)
      expect(snapshotCalls).to.equal(beforeUnmount)
    } finally {
      wrapper?.unmount()
      global.window.requestAnimationFrame = originalRaf
      global.window.cancelAnimationFrame = originalCancelRaf
      Object.defineProperty(global.window, 'innerWidth', { configurable: true, value: originalInnerWidth })
      Object.defineProperty(global.window, 'innerHeight', { configurable: true, value: originalInnerHeight })
      if (originalResizeObserver) Object.defineProperty(global.window, 'ResizeObserver', originalResizeObserver)
      else delete global.window.ResizeObserver
    }
  })

  it('renders the hall scene body as a melonJS canvas shell without DOM room or agent layers', () => {
    const wrapper = mount(HallStage, {
      global: { stubs },
      props: makeHallStageProps()
    })
    const stageSource = readFileSync(new URL('../src/components/juyiting/HallStage.vue', import.meta.url), 'utf8')
    const board = wrapper.find('.hall-board')

    expect(wrapper.find('.melon-layer').exists()).to.equal(true)
    expect(board.attributes('aria-label')).to.equal('聚义 melonJS 场景，可使用加减号缩放，0 复位')
    expect(board.attributes('tabindex')).to.equal('0')
    expect(wrapper.find('.map-world').exists()).to.equal(false)
    expect(wrapper.find('.hall-room').exists()).to.equal(false)
    expect(wrapper.find('.room-prop-layer').exists()).to.equal(false)
    expect(wrapper.find('.agent-token').exists()).to.equal(false)
    expect(stageSource).not.to.include('hallBoardRef')
  })

  it('forwards keyboard zoom controls to the melonJS game layer', async () => {
    const zoomCalls = []
    const resetCalls = []
    hallGameMock = {
      destroy: () => {},
      mount: async (_container, options = {}) => {
        options.onReady?.()
      },
      resetToMainHall: () => resetCalls.push(true),
      setSelectedAgent: () => {},
      start: () => {},
      syncAgents: () => {},
      syncHotspots: () => {},
      zoomBy: delta => zoomCalls.push(delta)
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const wrapper = mount(HallStage, {
      global: { stubs },
      props: makeHallStageProps()
    })
    await waitForStageReady()
    const board = wrapper.find('.hall-board')

    await board.trigger('keydown', { key: '+' })
    await board.trigger('keydown', { key: '-' })
    await board.trigger('keydown', { key: '0' })

    expect(zoomCalls).to.deep.equal([0.12, -0.12])
    expect(resetCalls).to.have.length(1)
  })

  it('leaves mobile touch drag and pinch gestures to the melonJS scene layer', async () => {
    const panCalls = []
    const zoomCalls = []
    hallGameMock = {
      destroy: () => {},
      mount: async (_container, options = {}) => {
        options.onReady?.()
      },
      panBy: (dx, dy) => panCalls.push([dx, dy]),
      resetTransform: () => {},
      setSelectedAgent: () => {},
      start: () => {},
      syncAgents: () => {},
      syncHotspots: () => {},
      zoomBy: delta => zoomCalls.push(delta)
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const wrapper = mount(HallStage, {
      global: { stubs },
      props: makeHallStageProps()
    })
    const board = wrapper.find('.hall-board')

    expect(board.attributes()).not.to.have.property('ontouchstart')
    await board.trigger('touchmove', {
      touches: [{ clientX: 128, clientY: 116 }],
      preventDefault: () => {}
    })

    expect(panCalls).to.deep.equal([])
    expect(zoomCalls).to.deep.equal([])
  })

  it('renders HallStage from the supplied experience mode and delegates orientation requests', async () => {
    hallGameMock = {
      destroy: () => {}, mount: async (_container, options = {}) => options.onReady?.(),
      setSelectedAgent: () => {}, start: () => {}, syncAgents: () => {}, syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const wrapper = mount(HallStage, {
      global: { stubs },
      props: makeHallStageProps({
        experienceMode: 'portrait-command',
        isMobileCoarse: true,
        orientationHint: '请旋转手机横屏查看'
      })
    })
    await waitForStageReady()

    expect(wrapper.find('.hall-board').classes()).to.include('is-scene-portrait')
    expect(wrapper.find('.orientation-hint').text()).to.equal('请旋转手机横屏查看')
    await wrapper.find('.orientation-action').trigger('click')
    expect(wrapper.emitted('request-landscape')).to.have.length(1)

    await wrapper.setProps({ experienceMode: 'landscape-map', orientationHint: '' })
    expect(wrapper.find('.hall-board').classes()).to.include('is-scene-landscape')
    expect(wrapper.find('.orientation-action').exists()).to.equal(true)
    expect(readFileSync(new URL('../src/components/juyiting/HallStage.vue', import.meta.url), 'utf8'))
      .to.include("emit(sceneMode.value === 'landscape' ? 'request-portrait' : 'request-landscape')")

    await wrapper.setProps({ isMobileCoarse: false })
    expect(wrapper.find('.orientation-action').exists()).to.equal(false)
    wrapper.unmount()
  })

  it('mounts exactly one account control in each non-readonly stage mode and forwards its event', async () => {
    hallGameMock = {
      destroy: () => {}, mount: async (_container, options = {}) => options.onReady?.(),
      setSelectedAgent: () => {}, start: () => {}, syncAgents: () => {}, syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const portrait = mount(HallStage, {
      global: { stubs },
      props: makeHallStageProps({ experienceMode: 'portrait-command' })
    })
    await waitForStageReady()
    expect(portrait.findAll('.hall-account-entry-stub')).to.have.length(1)
    expect(portrait.find('.stage-header-account.hall-account-entry-stub').exists()).to.equal(true)
    expect(portrait.find('.stage-landscape-account.hall-account-entry-stub').exists()).to.equal(false)
    portrait.findComponent({ name: 'HallAccountEntry' }).vm.$emit('open-profile')
    await Vue.nextTick()
    expect(portrait.emitted('open-profile')).to.have.length(1)
    portrait.unmount()

    const landscape = mount(HallStage, {
      global: { stubs },
      props: makeHallStageProps({ experienceMode: 'landscape-map' })
    })
    await waitForStageReady()
    expect(landscape.findAll('.hall-account-entry-stub')).to.have.length(1)
    expect(landscape.find('.stage-header-account.hall-account-entry-stub').exists()).to.equal(false)
    expect(landscape.find('.stage-landscape-account.hall-account-entry-stub').exists()).to.equal(true)
    landscape.findComponent({ name: 'HallAccountEntry' }).vm.$emit('open-profile')
    await Vue.nextTick()
    expect(landscape.emitted('open-profile')).to.have.length(1)
    landscape.unmount()
  })

  it('keeps the stage replay control discreet and forwards its invoking element upstream', () => {
    const source = readFileSync(new URL('../src/components/juyiting/HallStage.vue', import.meta.url), 'utf8')

    expect(source).to.include('class="tool-action onboarding-replay"')
    expect(source).to.include("emit('open-onboarding', target)")
  })

  it('uses supported Varlet icons for the orientation toggle', () => {
    const source = readFileSync(new URL('../src/components/juyiting/HallStage.vue', import.meta.url), 'utf8')

    expect(source).not.to.include('crop-landscape')
    expect(source).not.to.include("sceneMode === 'landscape' ? 'phone'")
    expect(source).to.include('class="orientation-glyph"')
    expect(source).to.include("'is-glyph-portrait': sceneMode === 'landscape'")
    expect(source).to.include("'is-glyph-landscape': sceneMode !== 'landscape'")
  })

  it('keeps the orientation glyph visible when mobile tool labels are hidden', () => {
    const source = readFileSync(new URL('../src/components/juyiting/HallStage.vue', import.meta.url), 'utf8')

    expect(source).to.include('class="tool-label"')
    expect(source).to.include('.tool-action .tool-label')
    expect(source).not.to.include('.tool-action span {\n    display: none;')
  })

  it('uses available glyphs and accessible names for immersive overview and toolbox entries', () => {
    const source = readFileSync(new URL('../src/components/juyiting/HallStage.vue', import.meta.url), 'utf8')
    const icons = readFileSync(new URL('../node_modules/@varlet/icons/dist/css/varlet-icons.scss', import.meta.url), 'utf8')
    for (const icon of ['format-list-checkbox', 'map-marker-outline', 'wrench']) {
      expect(source).to.include(icon)
      expect(icons).to.include(`.var-icon-${icon}::before`)
    }
    expect(source).to.include(`:aria-label="homeMode === 'map' ? '办事概览' : '厅中实景'"`)
    expect(source).not.to.include('view-dashboard-outline')
    expect(source).not.to.include('briefcase-variant-outline')
  })

  it('keeps the floating stage header compact so it does not cover the hall map', () => {
    const source = readFileSync(new URL('../src/components/juyiting/HallStage.vue', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
    const headerRule = cssRule(source, '.stage-header')

    expect(headerRule).to.include('right: auto;')
    expect(headerRule).to.include('width: fit-content;')
    expect(headerRule).to.include('max-width: min(420px, calc(100% - 36px));')
    expect(headerRule).to.include('background: rgba(35, 24, 16, 0.38)')
    expect(source).to.include('@media (max-width: 640px)')
    expect(source).to.include('max-width: calc(100% - 16px);')
    expect(source).to.include('.stage-heading .eyebrow {\n    display: none;')
    expect(source).to.include("'is-virtual-landscape': virtualLandscape")
    expect(source).to.include('setVirtualViewport?.(props.virtualLandscape ? stageViewportNow() : null)')
    const hallSource = readFileSync(new URL('../src/components/world/JuyiHall.vue', import.meta.url), 'utf8')
    expect(hallSource).to.include('.juyi-page.is-virtual-landscape')
    expect(hallSource).to.include('transform: rotate(90deg) translateY(-100%);')
    expect(source).to.include('.hall-stage:has(.hall-board.is-scene-landscape) .stage-header {\n  top: 4px;')
    expect(source).to.include('.hall-stage:has(.hall-board.is-scene-landscape) .stage-heading .eyebrow {\n  display: none;')
    expect(source).to.include('.hall-stage:has(.hall-board.is-scene-landscape) .tool-action .tool-label {\n  display: none;')
  })

  it('renders the recruit entry and persona catalog actions', async () => {
    const personas = [
      { personaCode: 'songjiang', name: '宋江', title: '及时雨', rankNo: 1, starName: '天魁星', systemAgent: true, abilities: ['dispatch'] },
      { personaCode: 'wuyong', name: '吴用', title: '智多星', rankNo: 3, starName: '天机星', canBind: true, abilities: ['planning'] },
      { personaCode: 'linchong', name: '林冲', title: '豹子头', rankNo: 6, starName: '天雄星', boundToMe: true, abilities: ['battle'] }
    ]
    const catalog = mount(PersonaCatalogPanel, {
      global: { stubs },
      props: {
        personas,
        portraitName: persona => `${persona.name}·${persona.title}`,
        portraitStyle: () => ({})
      }
    })

    expect(catalog.text()).to.include('3 位待请豪杰')
    expect(catalog.text()).to.include('宋江')
    expect(catalog.text()).to.include('头领')
    expect(catalog.text()).to.include('吴用')
    expect(catalog.text()).to.include('请上梁山')
    expect(catalog.text()).to.include('林冲')
    expect(catalog.text()).to.include('移除好汉')

    await catalog.find('.catalog-action.primary').trigger('click')
    expect(catalog.findAll('.catalog-actions.is-choosing')).to.have.length(1)
    await catalog.findAll('button').find(button => button.text() === '暂不选择').trigger('click')
    expect(catalog.find('.catalog-actions.is-choosing').exists()).to.equal(false)
    await catalog.find('.catalog-action.primary').trigger('click')
    expect(catalog.text()).to.include('择个接应去处')
    expect(catalog.text()).to.include('平台托管')
    expect(catalog.text()).to.include('自行部署')

    await catalog.find('.catalog-action.primary').trigger('click')
    expect(catalog.emitted('bind-persona')).to.equal(undefined)
    expect(catalog.find('.hosting-rent-stub').exists()).to.equal(true)
    await catalog.find('.catalog-action.primary').trigger('click')
    await catalog.findAll('button').find(button => button.text() === '自行部署').trigger('click')
    expect(catalog.emitted('bind-persona')).to.equal(undefined)
    const rent = catalog.findComponent('.hosting-rent-stub')
    expect(rent.exists()).to.equal(true)
    expect(rent.props('requestedMode')).to.equal('local')
    expect(rent.props('persona')).to.deep.equal(personas[1])
    const receipt = { agentId: 'local-fixture', mode: 'local' }
    rent.vm.$emit('hosting-confirmed', receipt)
    expect(catalog.emitted('hosting-confirmed')[0]).to.deep.equal([receipt])
    catalog.unmount()
  })

  it('keeps hotspot labels in scene constants instead of the HallStage DOM', () => {
    const source = readFileSync(new URL('../src/constants/juyiting.js', import.meta.url), 'utf8')
    const sceneSource = readFileSync(new URL('../src/constants/juyitingScene.js', import.meta.url), 'utf8')
    const stageSource = readFileSync(new URL('../src/components/juyiting/HallStage.vue', import.meta.url), 'utf8')

    for (const label of ['忠义堂公议', '点将册', '悬赏榜', '招贤令', '案卷阁', '整装处']) {
      expect(source).to.include(`title: '${label}'`)
    }

    for (const oldLabel of ['榜文房', '招贤馆', '藏书阁']) {
      expect(source).not.to.include(`title: '${oldLabel}'`)
      expect(sceneSource).not.to.include(`label: '${oldLabel}'`)
    }

    for (const label of ['忠义堂公议', '点将册', '悬赏榜', '招贤令', '案卷阁', '整装处']) {
      expect(stageSource).not.to.include(label)
    }
    expect(stageSource).not.to.include('object-visual')
  })

  it('does not import DOM scene assets or AgentToken in HallStage', () => {
    const stageSource = readFileSync(new URL('../src/components/juyiting/HallStage.vue', import.meta.url), 'utf8')

    expect(stageSource).not.to.include('AgentToken')
    expect(stageSource).not.to.include('@/assets/juyiting/')
    expect(stageSource).not.to.include('hallPhysicalScene')
    expect(stageSource).not.to.include('hallRoomPropVisuals')
  })

  it('syncs scene agents to the melonJS game layer when ready', async () => {
    const syncedAgents = []
    const syncedHotspots = []
    const selectedAgentIds = []
    hallGameMock = {
      destroy: () => {},
      mount: async (_container, options = {}) => {
        options.onReady?.()
      },
      setSelectedAgent: agentId => selectedAgentIds.push(agentId),
      start: () => {},
      syncAgents: agents => syncedAgents.push(agents),
      syncHotspots: hotspots => syncedHotspots.push(hotspots)
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const sceneAgents = [
      { agentId: 'songjiang', name: '宋江', x: 50, y: 45 },
      { agentId: 'linchong', name: '林冲', x: 34, y: 63 }
    ]
    const sceneHotspots = [
      { id: 'bountyBoard', state: 'active', feedbackText: '荐单已出' }
    ]

    const wrapper = mount(HallStage, {
      global: { stubs },
      props: makeHallStageProps({
        sceneAgents,
        sceneHotspots,
        visibleAgents: []
      })
    })
    await waitForStageReady()

    expect(syncedAgents).to.deep.include(sceneAgents)
    expect(syncedHotspots).to.deep.include(sceneHotspots)
    expect(wrapper.find('.hall-board').classes()).to.include('is-melon-ready')
    expect(wrapper.find('.map-world').exists()).to.equal(false)

    const updatedAgents = [{ agentId: 'wuyong', name: '吴用', x: 42, y: 52 }]
    const updatedHotspots = [{ id: 'catalog', state: 'active' }]
    const selectedAgent = { agentId: 'wuyong', name: '吴用' }
    await wrapper.setProps({
      sceneAgents: updatedAgents,
      sceneHotspots: updatedHotspots,
      selectedAgent
    })
    await Vue.nextTick()

    expect(syncedAgents).to.deep.include(updatedAgents)
    expect(syncedHotspots).to.deep.include(updatedHotspots)
    expect(selectedAgentIds).to.deep.include('wuyong')
  })

  it('keeps the melonJS layer filling the hall board without leaving unused page space', () => {
    const source = readFileSync(new URL('../src/components/juyiting/HallStage.vue', import.meta.url), 'utf8')
    const boardRule = cssRule(source, '.hall-board')
    const melonRule = cssRule(source, '.melon-layer')

    expect(boardRule).not.to.include('aspect-ratio: 1672 / 941')
    expect(boardRule).to.include('flex: 1 1 auto')
    expect(boardRule).to.include('width: 100%')
    expect(melonRule).to.include('inset: 0')
    expect(melonRule).to.include('width: 100%')
    expect(melonRule).to.include('height: 100%')
    expect(melonRule).not.to.include('transform')
    expect(cssRule(source, '.melon-layer :deep(canvas)')).to.include('display: block')
    expect(source).not.to.include('--map-offset-x')
    expect(source).not.to.include('--map-zoom')
  })

  it('wires melonJS agent clicks back to Vue selection', async () => {
    let clickHandler
    hallGameMock = {
      destroy: () => {},
      mount: async (_container, options = {}) => {
        clickHandler = options.onAgentClick
        options.onReady?.()
      },
      setSelectedAgent: () => {},
      start: () => {},
      syncAgents: () => {},
      syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const sceneAgents = [{ agentId: 'linchong', name: '林冲', x: 34, y: 63 }]
    const wrapper = mount(HallStage, {
      global: { stubs },
      props: makeHallStageProps({
        sceneAgents,
        visibleAgents: []
      })
    })

    await waitForStageReady()

    clickHandler({ agentId: 'linchong' })

    expect(wrapper.emitted('select-agent')[0]).to.deep.equal([sceneAgents[0]])
  })

  it('wires melonJS hotspot clicks back to Vue panel routing', async () => {
    let hotspotHandler
    hallGameMock = {
      destroy: () => {},
      mount: async (_container, options = {}) => {
        hotspotHandler = options.onHotspotClick
        options.onReady?.()
      },
      setSelectedAgent: () => {},
      start: () => {},
      syncAgents: () => {},
      syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const wrapper = mount(HallStage, {
      global: { stubs },
      props: makeHallStageProps()
    })

    await waitForStageReady()

    hotspotHandler({ panel: 'tasks' })

    expect(wrapper.emitted('open-panel')[0]).to.deep.equal(['tasks'])
  })

  it('does not expose ground-click movement controls from the melonJS layer', async () => {
    let mountOptions
    hallGameMock = {
      destroy: () => {},
      mount: async (_container, options = {}) => {
        mountOptions = options
        options.onReady?.()
      },
      setSelectedAgent: () => {},
      start: () => {},
      syncAgents: () => {},
      syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const wrapper = mount(HallStage, {
      global: { stubs },
      props: makeHallStageProps()
    })

    expect(mountOptions).not.to.have.property('onWalkRequest')
    expect(wrapper.emitted('move-agent')).to.equal(undefined)
  })

  it('shows a scene error and retries melonJS mounting without restoring DOM rooms', async () => {
    let mountCalls = 0
    let destroyCalls = 0
    const originalWarn = console.warn
    console.warn = () => {}
    hallGameMock = {
      destroy: () => {
        destroyCalls += 1
      },
      mount: async (_container, options = {}) => {
        mountCalls += 1
        if (mountCalls === 1) throw new Error('boom')
        options.onReady?.()
      },
      setSelectedAgent: () => {},
      start: () => {},
      syncAgents: () => {},
      syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')

    try {
      const wrapper = mount(HallStage, {
        global: { stubs },
        props: makeHallStageProps()
      })

      await Promise.resolve()
      await Vue.nextTick()

      expect(wrapper.find('.scene-error').text()).to.include('聚义场景暂不可用')
      expect(wrapper.find('.map-world').exists()).to.equal(false)
      expect(wrapper.find('.hall-room').exists()).to.equal(false)

      await wrapper.find('.scene-error button').trigger('click')
      await flushPromises()

      expect(destroyCalls).to.equal(1)
      expect(mountCalls).to.equal(2)
      expect(wrapper.find('.hall-board').classes()).to.include('is-melon-ready')
      expect(wrapper.find('.scene-error').exists()).to.equal(false)
    } finally {
      console.warn = originalWarn
    }
  })

  it('prevents overlapping melonJS retry mounts while retry is pending', async () => {
    let mountCalls = 0
    let destroyCalls = 0
    const pendingRetry = deferred()
    const originalWarn = console.warn
    console.warn = () => {}
    hallGameMock = {
      destroy: () => {
        destroyCalls += 1
      },
      mount: async (_container, options = {}) => {
        mountCalls += 1
        if (mountCalls === 1) throw new Error('boom')
        await pendingRetry.promise
        options.onReady?.()
      },
      setSelectedAgent: () => {},
      start: () => {},
      syncAgents: () => {},
      syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')

    try {
      const wrapper = mount(HallStage, {
        global: { stubs },
        props: makeHallStageProps()
      })
      await flushPromises()

      const retryButton = wrapper.find('.scene-error button')
      await retryButton.trigger('click')
      await Vue.nextTick()

      expect(wrapper.find('.scene-loading').exists()).to.equal(true)

      expect(destroyCalls).to.equal(1)
      expect(mountCalls).to.equal(2)

      pendingRetry.resolve()
      await flushPromises()

      expect(wrapper.find('.hall-board').classes()).to.include('is-melon-ready')
      expect(wrapper.find('.scene-error').exists()).to.equal(false)
    } finally {
      console.warn = originalWarn
    }
  })

  it('ignores stale melonJS ready callbacks after HallStage unmounts', async () => {
    let readyHandler
    let syncedAgents = 0
    hallGameMock = {
      destroy: () => {},
      mount: async (_container, options = {}) => {
        readyHandler = options.onReady
      },
      setSelectedAgent: () => {},
      start: () => {},
      syncAgents: () => {
        syncedAgents += 1
      },
      syncHotspots: () => {}
    }
    HallStage = loadSfc('../src/components/juyiting/HallStage.vue')
    const wrapper = mount(HallStage, {
      global: { stubs },
      props: makeHallStageProps({
        sceneAgents: [{ agentId: 'songjiang', name: '宋江', x: 50, y: 45 }]
      })
    })

    await flushPromises()
    wrapper.unmount()
    readyHandler()

    expect(syncedAgents).to.equal(0)
  })

  it('opens panels and clears locked contexts from BottomDock', async () => {
    const wrapper = mount(BottomDock, {
      global: { stubs },
      props: {
        activePanel: 'tasks',
        agentsTotal: 18,
        tasksTotal: 5,
        selectedAgent: { agentId: 'agent-wuyong', name: 'Wu Yong' },
        selectedTask: { id: 'task-1', title: 'Inspect the camp' },
        agentLabel: 'Strategist / Wu Yong'
      }
    })

    const buttons = wrapper.findAll('button')
    await buttons[0].trigger('click')
    await buttons[6].trigger('click')
    await buttons[7].trigger('click')

    expect(wrapper.emitted('open-panel')[0]).to.deep.equal(['command'])
    expect(wrapper.emitted('clear-agent')).to.have.length(1)
    expect(wrapper.emitted('clear-task')).to.have.length(1)
    expect(wrapper.text()).to.include('Strategist / Wu Yong')
    expect(wrapper.text()).to.include('Inspect the camp')
  })

  it('preselects the first assignable evidence-backed recommendation and keeps loading and error recovery', async () => {
    const task = { id: 'rating-task', title: '统计成绩', status: 'open', taskVersion: '1' }
    const agents = Array.from({ length: 4 }, (_, i) => ({ agentId: `a${i}`, displayName: `好汉${i}`,
      isMine: i !== 1, availability: 'online', recommendationEvidence: i < 2 ? [{ id: 'skill:image', label: '图片生成' }] : [], recommendationReason: `理由${i}`, taskQuote: syntheticTaskQuote() }))
    const state = { state: 'READY', result: { taskId: task.id, taskVersion: task.taskVersion, observedAt: 1, retrievalMode: 'HYBRID' } }
    const wrapper = mount(BountyPanel, { global: { stubs }, slots: { 'detail-actions': '<button class="detail-action">密议</button>' }, props: {
      embeddedHall: true, tasks: [task], selectedTask: task, recommendedAgents: agents,
      recommendationState: state, abilityText: () => '', canAssign: (_, agent) => agent.agentId !== 'a0',
      formatTime: v => v, portraitName: a => a.displayName, portraitStyle: () => ({}),
      taskStateClass: () => '', taskStatusText: () => '待承办', taskStatusCount: () => 1, taskStatusFilters: []
    } })
    try {
      const card = wrapper.get('.task-card')
      expect(card.find('.task-excerpt').exists()).to.equal(false)
      expect(card.text()).not.to.include('未指定能力要求')
      await wrapper.setProps({ detailAllowed: false })
      expect(card.attributes('tabindex')).to.equal(undefined)
      await card.trigger('keydown.enter')
      expect(wrapper.find('.bounty-modal').exists()).to.equal(false)
      await wrapper.setProps({ detailAllowed: true })
      expect(card.attributes('tabindex')).to.equal('0')
      expect(wrapper.find('.detail-action').exists()).to.equal(false)
      await card.trigger('keydown.space')
      expect(wrapper.get('.bounty-modal-header .detail-action').text()).to.equal('密议')
      await wrapper.setProps({ taskBudget: selectedBudget(wrapper, task, agents.slice(1)) })
      expect(wrapper.find('[aria-label="刷新承办候选"]').exists()).to.equal(false)
      expect(wrapper.get('.matter-selected-reason').text()).to.equal('理由1')
      expect(wrapper.get('.matter-advice-card').text()).to.include('默认推荐')
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
      await wrapper.get('.matter-agent-toggle').trigger('click')
      expect(wrapper.findAll('.matter-candidate-card')).to.have.length(3)
      expect(wrapper.findAll('.matter-candidate-card')[0].text()).to.include('图片生成')
      expect(wrapper.findAll('.matter-candidate-card').map(card => card.attributes('aria-pressed'))).to.deep.equal(['true', 'false', 'false'])
      expect(wrapper.emitted('request-budgets').at(-1)).to.deep.equal([task, ['a1','a2','a3']])
      expect(wrapper.find('.matter-recommendation').exists()).to.equal(false)
      expect(wrapper.find('.recommendation-understanding').exists()).to.equal(false)
      expect(wrapper.find('.matter-candidate-filters').exists()).to.equal(false)
      expect(wrapper.text()).not.to.include('确认后，将需求和所选资料')
      await wrapper.setProps({ recommendationState: { state: 'LOADING', result: null }, recommendedAgents: [] })
      expect(wrapper.get('.recommendation-status').text()).to.equal('正在为你挑选合适的好汉…')
      expect(wrapper.find('.recommendation-spinner').exists()).to.equal(true)
      expect(wrapper.find('.matter-agent-toggle, .matter-primary-action, .recommendation-hint').exists()).to.equal(false)
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
      expect(wrapper.find('.recommendation-understanding').exists()).to.equal(false)
      expect(wrapper.find('.matter-recommendation button').exists()).to.equal(false)
      await wrapper.setProps({ recommendationState: { state: 'DEGRADED', result: { retrievalMode: 'UNAVAILABLE' } }, recommendedAgents: agents.slice(3) })
      expect(wrapper.get('.matter-assignee-row').text()).to.include('暂不能推荐，可手选')
      expect(wrapper.find('.matter-recommendation').exists()).to.equal(false)
      await wrapper.setProps({ recommendationState: { state: 'DEGRADED', result: { ...state.result, retrievalMode: 'LEXICAL_ONLY' } }, recommendedAgents: agents })
      expect(wrapper.get('.recommendation-status').text()).to.include('仍可查看候选并手动选择')
      for (const state of ['ERROR', 'STALE']) {
        await wrapper.setProps({ recommendationState: { state, result: null } })
        await wrapper.findAll('.matter-candidate-card')[0].trigger('click')
        expect(wrapper.find('.matter-candidates').exists()).to.equal(false)
        await wrapper.get('.matter-recommendation button').trigger('click')
        expect(wrapper.get('.matter-candidate-card[aria-pressed="true"]').text()).to.include('好汉1')
      }
      expect(wrapper.emitted('refresh-recommendation')).to.have.length(2)
      await wrapper.setProps({ recommendationState: { state: 'NO_MATCH', result: { ...state.result, observedAt: 2 } }, recommendedAgents: agents.slice(2), taskBudget: { state: 'IDLE' } })
      expect(wrapper.find('.matter-recommendation').exists()).to.equal(false)
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      await wrapper.findAll('.matter-candidate-card')[1].trigger('click')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      await wrapper.setProps({ taskBudget: selectedBudget(wrapper, task, agents.slice(2)) })
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
      await wrapper.get('.matter-primary-action').trigger('click')
      expect(wrapper.emitted('assign-task')[0][1].agentId).to.equal('a3')
    } finally { wrapper.unmount() }
  })

  it('keeps the resource summary on a recommendation reread but never across versions or identities', async () => {
    const task = { id: 'unmatched', status: 'open', taskVersion: '1' }
    const wrapper = mount(BountyPanel, { global: { stubs }, props: {
      embeddedHall: true, tasks: [task], selectedTask: task, candidatesTaskId: task.id, identityScope: 'owner',
      recommendationState: { state: 'NO_CANDIDATES' }, canAssign: () => false, abilityText: () => '', formatTime: v => v,
      portraitName: a => a.displayName, portraitStyle: () => ({}), taskStateClass: () => '', taskStatusText: () => '',
      taskStatusCount: () => 1, taskStatusFilters: []
    } })
    const summary = () => wrapper.get('.matter-advice-card dl').text()
    const read = async () => {
      wrapper.findComponent('.hall-task-resources-stub').vm.$emit('summary', { taskId: task.id, materials: 2, outputs: 1 })
      await Vue.nextTick()
      expect(summary()).to.include('2 份资料')
    }
    try {
      wrapper.vm.openTask(task); await Vue.nextTick(); await read()
      await wrapper.get('.matter-recommend-again').trigger('click')
      await wrapper.setProps({ selectedTask: { ...task }, recommendationState: { state: 'NO_MATCH' } })
      expect(summary()).to.include('2 份资料')
      await wrapper.setProps({ selectedTask: { ...task, taskVersion: '2' } })
      expect(summary()).to.include('见下方资料与成果')
      await read()
      await wrapper.setProps({ identityScope: 'other' })
      wrapper.vm.openTask(task); await Vue.nextTick()
      expect(summary()).not.to.include('2 份资料')
    } finally { wrapper.unmount() }
  })

  it('shows one copy of a short request and shared no-match feedback without merging individual offers', async () => {
    const task = { id: 'short', title: '校对公告', description: '校对公告', status: 'open', taskVersion: '1' }
    const agents = ['甲', '乙'].map((displayName, i) => ({ agentId: `a${i}`, displayName, recommendationEvidence: [],
      recommendationReason: '共同原因', taskQuote: syntheticTaskQuote() }))
    const wrapper = mount(BountyPanel, { global: { stubs }, props: {
      embeddedHall: true, tasks: [task], selectedTask: task, recommendedAgents: agents, candidatesTaskId: task.id,
      recommendationState: { state: 'NO_MATCH' }, canAssign: () => true, abilityText: () => '', formatTime: v => v,
      portraitName: a => a.displayName, portraitStyle: () => ({}), taskStateClass: () => '', taskStatusText: () => '',
      taskStatusCount: () => 1, taskStatusFilters: []
    } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      await wrapper.setProps({ taskBudget: selectedBudget(wrapper, task, agents) })
      const card = () => wrapper.get('.matter-advice-card')
      expect(card().text().split(task.title)).to.have.length(2)
      expect(card().findAll('.matter-short-edits button').map(b => b.text())).to.deep.equal(['改标题', '改描述'])
      expect(card().findAll('.matter-common-reason')).to.have.length(1)
      const offers = card().findAll('.matter-candidate-card')
      expect(offers).to.have.length(2)
      for (const offer of offers) {
        expect(offer.text()).not.to.include('共同原因')
        expect(offer.text()).to.include('本次固定报价')
        expect(offer.attributes('aria-pressed')).to.equal('false')
      }
      const count = wrapper.emitted('request-budgets').length
      await wrapper.setProps({ recommendedAgents: [agents[0], { ...agents[1], recommendationReason: '单独原因' }] })
      expect(card().find('.matter-common-reason').exists()).to.equal(false)
      expect(card().text()).to.include('共同原因').and.include('单独原因')
      await wrapper.setProps({ recommendedAgents: [{ ...agents[0], recommendationEvidence: [{ id: 'skill', label: '文字校对' }] }, agents[1]],
        recommendationState: { state: 'DEGRADED' } })
      expect(card().text()).to.include('文字校对').and.include('共同原因')
      await wrapper.setProps({ recommendedAgents: [{ ...agents[0], availability: 'unavailable' }, { ...agents[1], availability: 'online' }],
        recommendationState: { state: 'READY' } })
      expect(card().findAll('.matter-candidate-card')).to.have.length(2)
      expect(card().find('.matter-roster-summary button').exists()).to.equal(false)
      expect(wrapper.emitted('request-budgets')).to.have.length(count)
      await wrapper.setProps({ pointAndStartBusy: true })
      expect(card().find('.matter-short-edits').exists()).to.equal(false)
      await wrapper.setProps({ pointAndStartBusy: false, selectedTask: { ...task, description: '校对公告，保留格式' } })
      expect(card().get('.matter-request').text()).to.equal('校对公告，保留格式')
      expect(card().findAll('.matter-edit-row button')).to.have.length(2)
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
    } finally { wrapper.unmount() }
  })

  it('recovers a quote batch before selection without changing eligibility or implying a recommendation', async () => {
    const task = { id: 'unmatched', status: 'open', taskVersion: '1' }
    const agents = ['甲', '乙'].map((displayName, i) => ({ agentId: `a${i}`, displayName, taskQuote: syntheticTaskQuote() }))
    const wrapper = mount(BountyPanel, { global: { stubs }, props: {
      embeddedHall: true, tasks: [task], selectedTask: task, assigneeCandidates: agents, candidatesTaskId: task.id,
      recommendationState: { state: 'NO_MATCH' }, canAssign: () => true, abilityText: () => '', formatTime: v => v,
      portraitName: a => a.displayName, portraitStyle: () => ({}), taskStateClass: () => '', taskStatusText: () => '',
      taskStatusCount: () => 1, taskStatusFilters: []
    } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      const prices = selectedBudget(wrapper, task, agents)
      const setState = state => wrapper.setProps({ taskBudget: { ...prices, state, quotesByAgentId: new Map() } })
      expect(wrapper.get('.matter-advice-card dl').text()).to.include('暂无推荐，可手选')
      const budgetCount = wrapper.emitted('request-budgets').length
      await wrapper.get('.matter-recommend-again').trigger('click')
      expect(wrapper.emitted('refresh-recommendation')).to.have.length(1)
      await wrapper.setProps({ recommendationState: { state: 'LOADING' } })
      expect(wrapper.find('.matter-recommend-again').exists()).to.equal(false)
      await wrapper.setProps({ recommendationState: { state: 'NO_MATCH' } })
      expect(wrapper.emitted('request-budgets')).to.have.length(budgetCount)
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
      for (const [state, mode] of [['LOADING'], ['ERROR', 'retry'], ['REFRESHING'], ['REFRESH_FAILED', 'refresh'], ['STALE', 'renew'], ['REJECTED', 'renew'], ['INACCESSIBLE']]) {
        await setState(state)
        expect(wrapper.findAll('.matter-quote')).to.have.length(1)
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
        expect(wrapper.find('.matter-quote button').exists()).to.equal(Boolean(mode))
        expect(wrapper.get('.matter-candidates').text()).not.to.include('报价')
        if (!mode) continue
        await wrapper.get('.matter-quote button').trigger('click')
        expect(wrapper.emitted('request-budgets').at(-1)).to.deep.equal([task, ['a0','a1'], mode])
      }
      await setState('STALE')
      await wrapper.setProps({ recommendationState: { state: 'STALE', unverified: true } })
      expect(wrapper.get('.matter-recommendation').text()).to.include('名单未能核实')
      expect(wrapper.find('.matter-assignee-row .matter-recommend-again').exists()).to.equal(false)
      await wrapper.setProps({ recommendationState: { state: 'NO_MATCH' } })
      await wrapper.setProps({ taskBudget: { ...prices, scope: 'old', state: 'ERROR' } })
      expect(wrapper.find('.matter-quote').exists()).to.equal(false)
      await wrapper.setProps({ taskBudget: prices })
      expect(wrapper.find('.matter-quote').exists()).to.equal(false)
      expect(wrapper.findAll('.matter-candidate-card[aria-pressed=true]')).to.have.length(0)
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      expect(wrapper.get('.matter-candidates').text()).to.include('本次固定报价 13文')
      await wrapper.findAll('.matter-candidate-card')[1].trigger('click')
      await setState('ERROR')
      expect(wrapper.get('.matter-quote button').text()).to.equal('重试报价')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      await wrapper.setProps({ taskBudget: prices })
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由乙承办')
      expect(wrapper.get('.matter-quote small').text()).to.include('验收后扣除')
      await setState('REJECTED')
      expect(wrapper.get('.matter-quote').text()).to.include('原报价已失效')
      expect(wrapper.get('.matter-quote button').text()).to.equal('重新取价')
      expect(wrapper.get('.matter-advice-card').text()).not.to.include('13文')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      await wrapper.get('.matter-quote button').trigger('click')
      expect(wrapper.emitted('request-budgets').at(-1)).to.deep.equal([task, ['a0','a1'], 'renew'])
      await wrapper.setProps({ taskBudget: prices })
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由乙承办')
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
    } finally { wrapper.unmount() }
  })

  it('progressively discloses asynchronous recommendations and preserves explicit expansion', async () => {
    const task = { id: 'collapse-task', status: 'open', taskVersion: '1' }
    const a = { agentId: 'a', displayName: '林冲', recommendationReason: '能够读取图片', taskQuote: { state: 'AVAILABLE', quoteId: 'qa', recommendationId: 'r1', amount: { amountMinor: '13', currency: 'WEN' }, unavailableReason: null } }
    const b = { agentId: 'b', displayName: '吴用', recommendationReason: '资料不足', taskQuote: { state: 'AVAILABLE', quoteId: 'qb', recommendationId: 'r1', amount: { amountMinor: '0', currency: 'WEN' }, unavailableReason: null } }
    const wrapper = mount(BountyPanel, { attachTo: document.body, global: { stubs }, props: {
      embeddedHall: true, selectedTask: task, tasks: [task], identityScope: 'one', authorizationGeneration: 1,
      recommendedAgents: [], assigneeCandidates: [a, b], recommendationState: { state: 'LOADING' },
      canAssign: () => true, abilityText: () => '', formatTime: v => v, portraitName: a => a.displayName,
      portraitStyle: () => ({}), taskStateClass: () => '', taskStatusText: () => '', taskStatusCount: () => 1, taskStatusFilters: []
    } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      expect(wrapper.get('.matter-agent-toggle').attributes('aria-expanded')).to.equal('false')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      const ranked = [{ ...a, recommendationEvidence: [{ id: 'image', label: '图片' }] }, b]
      await wrapper.setProps({ recommendedAgents: ranked, recommendationState: { state: 'READY', result: { taskId: 'previous', taskVersion: task.taskVersion } } })
      expect(wrapper.emitted('request-budgets')).to.deep.equal([[task, ['a','b']]])
      await wrapper.setProps({ recommendationState: { state: 'READY', result: { taskId: task.id, taskVersion: task.taskVersion } } })
      expect(wrapper.emitted('request-budgets')).to.deep.equal([[task, ['a','b']]])
      expect(wrapper.find('.matter-selected-reason').exists()).to.equal(false)
      expect(wrapper.get('.matter-primary-action').text()).to.equal('请选择承办人')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      // The open modal may itself consume the last navigation layer.
      await wrapper.setProps({ taskBudget: selectedBudget(wrapper, task, [a,b]), detailAllowed: false })
      expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 13文')
      // Subsequent identity transitions start a new navigation stack with room to open a detail.
      await wrapper.setProps({ detailAllowed: true })
      await wrapper.setProps({ taskBudget: selectedBudget(wrapper, task, [a,b], { a: { state: 'UNAVAILABLE', quoteId: null, recommendationId: 'r1', amount: null, unavailableReason: 'MODEL_PRICE_MISSING' } }) })
      expect(wrapper.find('.matter-selected-reason').exists()).to.equal(false)
      expect(wrapper.get('.matter-primary-action').text()).to.equal('请选择承办人')
      expect(wrapper.findAll('.matter-candidate-card')[0].text()).to.include('暂无法报价')
      expect(wrapper.get('.matter-quote button').text()).to.equal('重新取价')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      await wrapper.setProps({ taskBudget: selectedBudget(wrapper, task, [a,b]) })
      await wrapper.get('.matter-primary-action').trigger('click')
      expect(wrapper.emitted('assign-task')[0]).to.deep.equal([task, ranked[0]])
      await wrapper.get('.matter-agent-toggle').trigger('click')
      expect(wrapper.get('.matter-agent-toggle').text()).to.equal('收起候选列表')
      await wrapper.setProps({ recommendedAgents: [{ ...a }, b] })
      expect(wrapper.findAll('.matter-candidate-card').map(card => card.text())).to.satisfy(rows => rows[0].includes('13文') && rows[1].includes('0文'))
      const beforeSwitch = wrapper.emitted('request-budgets').length
      await wrapper.findAll('.matter-candidate-card')[1].trigger('click')
      expect(wrapper.find('.matter-candidate-card').exists()).to.equal(false)
      expect(wrapper.get('.matter-advice-card').text()).to.include('已选承办')
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由吴用承办')
      expect(wrapper.emitted('request-budgets')).to.have.length(beforeSwitch)
      expect(document.activeElement).to.equal(wrapper.get('.matter-agent-toggle').element)
      expect(wrapper.emitted('assign-task')).to.have.length(1)
      // A detail reread (e.g. reconciling a stale quote) replaces the object even if its
      // version did not change. It is not a new choice, nor consent to quote the default agent.
      const requestsBeforeDetail = wrapper.emitted('request-budgets').length
      await wrapper.setProps({ selectedTask: { ...task, title: '核对后的详情' },
        taskBudget: { ...selectedBudget(wrapper, task, [a,b]), state: 'STALE', quotesByAgentId: new Map() } })
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由吴用承办')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      expect(wrapper.get('.matter-quote').text()).to.include('请重新取价')
      expect(wrapper.emitted('request-budgets')).to.have.length(requestsBeforeDetail)
      await wrapper.get('.matter-quote button').trigger('click')
      expect(wrapper.emitted('request-budgets').at(-1)).to.deep.equal([{ ...task, title: '核对后的详情' }, ['a','b'], 'renew'])
      await wrapper.setProps({ recommendedAgents: [ranked[0], { ...b }] })
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由吴用承办')
      await wrapper.setProps({ pointAndStartBusy: true })
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      expect(wrapper.get('.matter-agent-toggle').element.disabled).to.equal(true)
      await wrapper.setProps({ pointAndStartBusy: false, recommendedAgents: [], assigneeCandidates: [a], recommendationState: { state: 'NO_MATCH' } })
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      expect(wrapper.get('.matter-agent-toggle').attributes('aria-expanded')).to.equal('true')
      for (const change of [{ identityScope: 'two' }, { authorizationGeneration: 2 }, { selectedTask: { ...task, taskVersion: '2' } }, { selectedTask: { ...task, id: 'other' } }]) {
        await wrapper.setProps({ assigneeCandidates: [a, b], recommendationState: { state: 'NO_MATCH' } })
        if (wrapper.get('.matter-agent-toggle').attributes('aria-expanded') === 'false') await wrapper.get('.matter-agent-toggle').trigger('click')
        await wrapper.findAll('.matter-candidate-card')[1].trigger('click')
        expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由吴用承办')
        await wrapper.setProps(change)
        if (change.identityScope || change.authorizationGeneration) expect(wrapper.find('.matter-agent-toggle').exists()).to.equal(false)
        wrapper.vm.openTask(change.selectedTask || task); await Vue.nextTick()
        expect(wrapper.get('.matter-agent-toggle').attributes('aria-expanded')).to.equal('true')
        expect(wrapper.get('.matter-primary-action').text()).to.equal('请选择承办人')
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      }
    } finally { wrapper.unmount() }
  })

  it('requires a new choice when the preferred or manually selected agent leaves the current list', async () => {
    const task = { id: 'change-list', status: 'open', taskVersion: '1' }
    const a = { agentId: 'a', displayName: '甲', recommendationEvidence: [{ id: 'skill', label: '校对' }], taskQuote: syntheticTaskQuote() }
    const b = { agentId: 'b', displayName: '乙', taskQuote: { ...syntheticTaskQuote(), quoteId: 'other', amount: { amountMinor: '1', currency: 'WEN' } } }
    const wrapper = mount(BountyPanel, { global: { stubs }, props: {
      embeddedHall: true, tasks: [task], selectedTask: task, recommendedAgents: [a], candidatesTaskId: task.id,
      recommendationState: { state: 'READY', result: { taskId: task.id, taskVersion: task.taskVersion } },
      canAssign: () => true, abilityText: () => '', formatTime: v => v, portraitName: a => a.displayName,
      portraitStyle: () => ({}), taskStateClass: () => '', taskStatusText: () => '', taskStatusCount: () => 1, taskStatusFilters: []
    } })
    const roster = agents => wrapper.setProps({ assigneeCandidates: agents, taskBudget: selectedBudget(wrapper, task, agents) })
    const assertNeedsChoice = () => {
      expect(wrapper.get('.matter-advice-card dl').text()).to.include('请重新选择承办人')
      expect(wrapper.get('.matter-candidate-card').attributes('aria-pressed')).to.equal('false')
      expect(wrapper.get('.matter-candidate-card').text()).to.include('本次固定报价 13文')
      expect(wrapper.find('.matter-quote').exists()).to.equal(false)
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
    }
    try {
      wrapper.vm.openTask(task, null, b.agentId); await Vue.nextTick()
      await roster([a]); assertNeedsChoice()
      await roster([a, b])
      expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 1文')
      await wrapper.get('.matter-agent-toggle').trigger('click')
      await wrapper.findAll('.matter-candidate-card')[1].trigger('click')
      await roster([a]); assertNeedsChoice()
      await wrapper.get('.matter-candidate-card').trigger('click')
      await roster([a, b])
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由甲承办')
      expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 13文')
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
    } finally { wrapper.unmount() }
  })

  // Captured from TeamDeliveryCanaryTest.indexedOrdinaryManagedInstallToSignedQuote.
  // Discovery and quote order differ; only the quote belonging to the selected Agent may travel on confirmation.
  const recheckColdRoster = async manual => {
    const [cold, installed, priced] = ['new-order-quote-01', 'before-confirm', 'after-baseline'].map(name =>
      JSON.parse(readFileSync(new URL(`./fixtures/billing/hall-supply/${name}.json`, import.meta.url), 'utf8')))
    const selectedTask = Vue.ref(cold.task), keys = [], path = `/tasks/${cold.task.id}`
    let wire = cold
    const data = useHallData({ selectedTask, selectedAgent: Vue.ref(null), identityScope: 'owner',
      authorizationGeneration: 1, normalizeStatus: v => v, log: { warn () {} }, agentApi: {
        get: async url => url === `${path}/assignee-candidates` ? wire.candidates.data : wire.task,
        create: async (url, body, options) => {
          expect(body.expectedTaskVersion).to.equal(wire.task.taskVersion)
          if (url === `${path}/recommend`) return options.onSuccess(wire.recommend.data)
          expect(url).to.equal(`${path}/quotes`)
          expect(body.agentIds).to.deep.equal(wire.quotes.data.quotes.map(q => q.agentId))
          keys.push(options.headers['Idempotency-Key'])
          return wire.quotes.data
        }
      } })
    await data.loadTaskRecommendations()
    const props = () => ({ tasks: [selectedTask.value], selectedTask: selectedTask.value, taskBudget: data.budget.value,
      assigneeCandidates: data.assigneeCandidates.value, recommendedAgents: data.recommendedAgents.value,
      recommendationState: data.recommendationState.value })
    const wrapper = mount(BountyPanel, { global: { stubs }, props: {
      ...props(), embeddedHall: true, identityScope: 'owner', authorizationGeneration: 1, canAssign: data.canAssign,
      abilityText: () => '', formatTime: v => v, portraitName: a => a.displayName, portraitStyle: () => ({}),
      taskStateClass: () => '', taskStatusText: () => '', taskStatusCount: () => 1, taskStatusFilters: []
    } })
    try {
      wrapper.vm.openTask(selectedTask.value); await Vue.nextTick()
      const events = () => wrapper.emitted('request-budgets')
      const confirm = () => wrapper.get('.matter-primary-action')
      const fetchPrice = async () => {
        await data.requestBudgets(...events().at(-1)); await wrapper.setProps(props())
        expect(data.budget.value.state).to.equal('READY')
      }
      await fetchPrice()
      expect(data.recommendationState.value.state).to.equal('NO_MATCH')
      expect(wrapper.get('.matter-assignee-row').text()).to.include('暂无推荐，可手选')
      const cards = wrapper.findAll('.matter-candidate-card')
      expect(cards).to.have.length(2)
      for (const card of cards) {
        expect(card.attributes('aria-pressed')).to.equal('false')
        expect(card.text()).to.include('本次固定报价 1文')
      }
      expect(confirm().element.disabled).to.equal(true)
      const original = data.budget.value.quotesByAgentId
      const other = installed.recommend.data.recommendations.find(row => !row.evidence.length).agent
      if (manual) {
        await cards.find(card => card.text().includes(other.name)).trigger('click')
        expect(confirm().text()).to.equal(`确认由${other.name}承办`)
        expect(wrapper.find('.matter-candidates').exists()).to.equal(false)
      }
      wire = installed
      await wrapper.get('.matter-recommend-again').trigger('click')
      expect(wrapper.emitted('refresh-recommendation')).to.have.length(1)
      const refresh = data.loadTaskRecommendations(selectedTask.value, { refresh: true })
      await wrapper.setProps(props())
      expect(wrapper.find('.matter-recommend-again').exists()).to.equal(false)
      expect(confirm().element.disabled).to.equal(true)
      await confirm().trigger('click')
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
      await refresh; await wrapper.setProps(props())
      expect(data.recommendationState.value.state).to.equal('READY')
      const match = data.recommendedAgents.value[0]
      expect(match.recommendationEvidence[0].kind).to.equal('INSTALLED_SKILL')
      expect(confirm().text()).to.equal(`确认由${manual ? other.name : match.displayName}承办`)
      expect(confirm().element.disabled).to.equal(false)
      if (manual) {
        expect(wrapper.get('.matter-candidate-card[aria-pressed=true]').text()).to.include(other.name)
        const first = wrapper.get('.matter-candidate-card')
        expect(first.text()).to.include(match.recommendationEvidence[0].label)
        expect(first.attributes('aria-pressed')).to.equal('false')
        await first.trigger('click')
        expect(confirm().text()).to.equal(`确认由${match.displayName}承办`)
      }
      expect(events()).to.have.length(1); expect(data.budget.value.quotesByAgentId).to.equal(original)
      await wrapper.get('.matter-quote button').trigger('click')
      expect(events().at(-1)[2]).to.equal('renew'); await fetchPrice()
      expect(data.budget.value.quotesByAgentId.get(match.agentId).quoteId).not.to.equal(original.get(match.agentId).quoteId)
      expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 1文')
      // The confirmed requirement is a different version even with the same two Agents.
      wire = priced
      expect(await data.loadTaskDetail(selectedTask.value, { minimumTaskVersion: '1' })).to.equal(true)
      await data.loadTaskRecommendations(); await wrapper.setProps(props())
      expect(confirm().element.disabled).to.equal(true)
      expect(wrapper.text()).not.to.include('本次固定报价 1文')
      expect(events()).to.have.length(3); await fetchPrice()
      expect(new Set(keys).size).to.equal(3)
      expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 7文')
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
      await confirm().trigger('click')
      expect(wrapper.emitted('assign-task')).to.have.length(1)
      const [task, chosen] = wrapper.emitted('assign-task')[0]
      expect(task.taskVersion).to.equal('1'); expect(chosen.agentId).to.equal(match.agentId)
      expect(chosen.taskQuote).to.deep.equal(priced.quotes.data.quotes.find(q => q.agentId === chosen.agentId))
    } finally { wrapper.unmount(); data.dispose() }
  }
  it('keeps a cold external roster unselected, then separates new evidence, explicit repricing and a new scope version on the same order', () => recheckColdRoster(false))
  it('rechecks an unmatched manual choice in place without switching to the new match or renewing its quote', () => recheckColdRoster(true))
  for (const [fixture, wen] of [['hall-pair', '7'], ['hall-inline', '4']]) {
    const read = prefix => JSON.parse(readFileSync(new URL(`./fixtures/billing/${prefix}${fixture}.json`, import.meta.url), 'utf8'))
    it(`withdraws ${fixture} after explicit renewal and requires a fresh price and consent after re-enable`, async () => {
      const initial = read(''), disabled = read('off-'), restored = read('on-')
      const { task } = initial, keys = []
      let wire = initial
      const data = useHallData({ selectedTask: Vue.ref(task), selectedAgent: Vue.ref(null), identityScope: 'owner',
        authorizationGeneration: 1, normalizeStatus: v => v, log: { warn () {} }, agentApi: {
          get: async url => url.endsWith('/assignee-candidates') ? wire.candidates.data : wire.task,
          create: async (url, body, options) => {
            if (url.endsWith('/recommend')) return options.onSuccess(wire.recommend.data)
            expect(url).to.equal(`/tasks/${task.id}/quotes`)
            expect(body.agentIds).to.deep.equal(wire.quotes.data.quotes.map(q => q.agentId))
            keys.push(options.headers['Idempotency-Key'])
            return wire.quotes.data
          }
        } })
      await data.loadTaskRecommendations()
      const props = () => ({ taskBudget: data.budget.value, assigneeCandidates: data.assigneeCandidates.value,
        recommendedAgents: data.recommendedAgents.value, recommendationState: data.recommendationState.value })
      const wrapper = mount(BountyPanel, { global: { stubs }, props: {
        embeddedHall: true, tasks: [task], selectedTask: task, identityScope: 'owner', authorizationGeneration: 1,
        ...props(), canAssign: data.canAssign, abilityText: () => '', formatTime: v => v, portraitName: a => a.displayName,
        portraitStyle: () => ({}), taskStateClass: () => '', taskStatusText: () => '', taskStatusCount: () => 1, taskStatusFilters: []
      } })
      try {
        wrapper.vm.openTask(task); await Vue.nextTick()
        const events = () => wrapper.emitted('request-budgets')
        const fetchPrice = async () => {
          await data.requestBudgets(...events().at(-1)); await wrapper.setProps(props())
        }
        const renew = async () => {
          await wrapper.get('.matter-quote button').trigger('click')
          expect(events().at(-1)[2]).to.equal('renew')
          await fetchPrice()
        }
        const confirm = () => wrapper.get('.matter-primary-action')
        await fetchPrice()
        expect(wrapper.get('.matter-quote').text()).to.include(`本次固定报价 ${wen}文`)
        wire = disabled
        await renew()
        expect(confirm().element.disabled).to.equal(true)
        expect(wrapper.text()).not.to.include('本次固定报价')
        expect(data.recommendationState.value.state).to.equal('READY')
        expect(wrapper.get('.matter-assignee-row').text()).to.include('暂无可用报价')
        expect(confirm().text()).to.equal('暂不能确认承办')
        await wrapper.get('.matter-recommend-again').trigger('click')
        expect(wrapper.emitted('refresh-recommendation')).to.have.length(1)
        await data.loadTaskRecommendations(task, { refresh: true }); await wrapper.setProps(props())
        expect(data.recommendationState.value.state).to.equal('NO_MATCH')
        expect(wrapper.get('.matter-quote').text()).to.include('当前候选人均暂不能承办')
        await wrapper.get('.matter-recommend-again').trigger('click')
        expect(wrapper.emitted('refresh-recommendation')).to.have.length(2)
        wire = restored
        await data.loadTaskRecommendations(task, { refresh: true }); await wrapper.setProps(props())
        expect(data.recommendationState.value.state).to.equal('READY')
        expect(events()).to.have.length(2)
        expect(confirm().element.disabled).to.equal(true)
        await renew()
        expect(keys).to.have.length(3); expect(new Set(keys).size).to.equal(3)
        expect(confirm().element.disabled).to.equal(false)
        expect(wrapper.emitted('assign-task')).to.equal(undefined)
        await confirm().trigger('click')
        const [, agent] = wrapper.emitted('assign-task')[0]
        const current = restored.quotes.data.quotes.find(q => q.agentId === agent.agentId)
        expect(agent.taskQuote).to.deep.equal(current)
        expect(current.quoteId).not.to.equal(initial.quotes.data.quotes.find(q => q.agentId === agent.agentId).quoteId)
      } finally { wrapper.unmount(); data.dispose() }
    })
    it(`shows the confirmed ${fixture} recommendation and forwards its ${wen} wen quote only on explicit confirmation`, async () => {
      const { task, candidates, recommend, quotes } = read('')
      for (const envelope of [candidates, recommend, quotes]) {
        expect(envelope.protocolVersion).to.equal(1)
        expect(envelope.code).to.equal('E0')
      }
      for (const { agent } of recommend.data.recommendations) {
        expect(agent.boundToMe).to.equal(false)
        expect(agent.canOperate).to.equal(false)
      }
      const calls = [], path = `/tasks/${task.id}`
      const data = useHallData({ selectedTask: Vue.ref(task), selectedAgent: Vue.ref(null), identityScope: 'owner',
        authorizationGeneration: 1, normalizeStatus: v => v, log: { warn () {} }, agentApi: {
          get: async url => { expect(url).to.equal(`${path}/assignee-candidates`); return candidates.data },
          create: async (url, body, options) => {
            calls.push([url, body])
            if (url === `${path}/recommend`) return options.onSuccess(recommend.data)
            expect(url).to.equal(`${path}/quotes`)
            return quotes.data
          }
        } })
      await Vue.nextTick() // useHallData starts the owner-scoped picker on selection.
      expect(data.candidatesError.value).to.equal('')
      const ids = data.assigneeCandidates.value.map(a => a.agentId).sort()
      expect(ids).to.have.length(2)
      await data.loadTaskRecommendations()
      expect(data.recommendationState.value.state).to.equal('READY')
      const [match, other] = data.recommendedAgents.value
      expect(match.recommendationEvidence[0].kind).to.equal('INSTALLED_SKILL')
      expect(other.recommendationEvidence).to.deep.equal([])
      const wrapper = mount(BountyPanel, { global: { stubs }, props: {
        embeddedHall: true, tasks: [task], selectedTask: task, identityScope: 'owner', authorizationGeneration: 1,
        assigneeCandidates: data.assigneeCandidates.value, recommendedAgents: data.recommendedAgents.value,
        recommendationState: data.recommendationState.value, canAssign: data.canAssign, abilityText: () => '',
        formatTime: v => v, portraitName: a => a.displayName, portraitStyle: () => ({}), taskStateClass: () => '',
        taskStatusText: () => '', taskStatusCount: () => 1, taskStatusFilters: []
      } })
      try {
        wrapper.vm.openTask(task); await Vue.nextTick()
        const confirm = () => wrapper.get('.matter-primary-action')
        expect(confirm().element.disabled).to.equal(true)
        await data.requestBudgets(...wrapper.emitted('request-budgets').at(-1))
        expect(data.budget.value.state).to.equal('READY')
        await wrapper.setProps({ taskBudget: data.budget.value })
        expect(confirm().text()).to.equal(`确认由${match.displayName}承办`)
        expect(wrapper.get('.matter-quote').text()).to.include(`本次固定报价 ${wen}文`)
        await wrapper.get('.matter-agent-toggle').trigger('click')
        const cards = wrapper.findAll('.matter-candidate-card')
        expect(cards[1].text()).to.include('暂不能承办此事项')
        await cards[1].trigger('click')
        expect(confirm().element.disabled).to.equal(true)
        await wrapper.get('.matter-agent-toggle').trigger('click')
        await wrapper.findAll('.matter-candidate-card')[0].trigger('click')
        expect(confirm().element.disabled).to.equal(false)
        expect(wrapper.emitted('assign-task')).to.equal(undefined)
        await confirm().trigger('click')
        expect(wrapper.emitted('assign-task')).to.have.length(1)
        const [selected, agent] = wrapper.emitted('assign-task')[0]
        expect(selected.id).to.equal(task.id)
        expect(agent.agentId).to.equal(match.agentId)
        expect(agent.taskQuote).to.deep.equal(quotes.data.quotes.find(q => q.agentId === match.agentId))
        expect(calls).to.deep.equal([[`${path}/recommend`, { expectedTaskVersion: task.taskVersion }],
          [`${path}/quotes`, { expectedTaskVersion: task.taskVersion, agentIds: ids }]])
      } finally { wrapper.unmount(); data.dispose() }
    })
  }

  it('never defaults a priced lexical candidate after its evidence disappears, but keeps manual choice', async () => {
    const fixture = JSON.parse(readFileSync(new URL('./fixtures/billing/task-recommendation.json', import.meta.url), 'utf8')).data
    const task = { id: fixture.taskId, status: 'open', taskVersion: fixture.taskVersion }
    const hit = { id: 'public-skill:1', kind: 'INSTALLED_SKILL', label: '通知核对', description: '核对通知', available: true }
    let evidence = [hit]
    const data = useHallData({ selectedTask: Vue.ref(task), selectedAgent: Vue.ref(null), identityScope: 'owner',
      authorizationGeneration: 1, normalizeStatus: v => v, log: { warn () {} }, agentApi: {
        get: async url => url.endsWith('/assignee-candidates') ? { items: [], nextAfterAgentId: null } : task,
        create: async (_, __, options) => options.onSuccess({ ...fixture, state: 'DEGRADED', retrievalMode: 'LEXICAL_ONLY',
          degradedReasons: ['CAPABILITY_VECTOR_INCOMPLETE'], recommendations: ['甲', '乙'].map((name, i) => ({
            agent: { ...fixture.recommendations[0].agent, agentId: `a${i}`, name, boundToMe: false, canOperate: false },
            evidence: i ? evidence : [], reason: i && evidence.length ? '核对通知' : '暂无匹配', gaps: []
          })) })
      } })
    const props = () => ({ assigneeCandidates: data.assigneeCandidates.value, recommendedAgents: data.recommendedAgents.value,
      recommendationState: data.recommendationState.value })
    await data.loadTaskRecommendations()
    const wrapper = mount(BountyPanel, { global: { stubs }, props: {
      embeddedHall: true, tasks: [task], selectedTask: task, identityScope: 'owner', authorizationGeneration: 1,
      ...props(), canAssign: data.canAssign, abilityText: () => '', formatTime: v => v, portraitName: a => a.displayName,
      portraitStyle: () => ({}), taskStateClass: () => '', taskStatusText: () => '', taskStatusCount: () => 1, taskStatusFilters: []
    } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      const agents = data.recommendedAgents.value.map(a => ({ ...a, taskQuote: { ...syntheticTaskQuote(), quoteId: `q-${a.agentId}` } }))
      await wrapper.setProps({ taskBudget: selectedBudget(wrapper, task, agents) })
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由乙承办')
      evidence = []
      await data.loadTaskRecommendations(task, { refresh: true }); await wrapper.setProps(props())
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      const cards = wrapper.findAll('.matter-candidate-card')
      expect(cards).to.have.length(2)
      for (const card of cards) {
        expect(card.attributes('aria-pressed')).to.equal('false')
        expect(card.text()).to.include('本次固定报价 13文')
      }
      await cards[0].trigger('click')
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由甲承办')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
    } finally { wrapper.unmount(); data.dispose() }
  })

  it('rechecks the same roster after a quote 404 and preserves the manual choice until explicit renewal', async () => {
    const task = { id: 'opt-out', status: 'open', taskVersion: '1' }
    const calls = [], keys = []
    const recommendations = ['甲', '乙'].map((name, i) => ({
      agent: { agentId: `a${i}`, name, status: 'online', canOperate: false, boundToMe: false, abilities: [] },
      reason: '有核对能力', gaps: [], evidence: [{ id: `s${i}`, kind: 'INSTALLED_SKILL', label: '核对', description: '核对材料', available: true }]
    }))
    const data = useHallData({ selectedTask: Vue.ref(task), selectedAgent: Vue.ref(null), identityScope: 'owner',
      authorizationGeneration: 1, normalizeStatus: v => v, log: { warn () {} }, agentApi: {
        get: async url => {
          if (url.endsWith('/assignee-candidates')) return { items: [], nextAfterAgentId: null }
          calls.push('detail'); return task
        },
        create: async (url, body, opts) => {
          calls.push(url.split('/').at(-1))
          if (url.endsWith('/recommend')) return opts.onSuccess({ taskId: task.id, taskVersion: '1', state: 'READY',
            candidateSetComplete: true, retrievalMode: 'HYBRID', rankingVersion: 'v1', observedAt: 1, degradedReasons: [], recommendations })
          keys.push(opts.headers['Idempotency-Key'])
          if (keys.length === 1) throw Object.assign(new Error(), { status: 404 })
          return { taskId: task.id, taskVersion: '1', observedAt: 2, quotes: body.agentIds.map(agentId => ({ ...syntheticTaskQuote(), agentId, quoteId: `q-${agentId}` })) }
        }
      } })
    await data.loadTaskRecommendations()
    const props = () => ({ taskBudget: data.budget.value, assigneeCandidates: data.assigneeCandidates.value,
      recommendedAgents: data.recommendedAgents.value, recommendationState: data.recommendationState.value })
    const wrapper = mount(BountyPanel, { global: { stubs }, props: {
      embeddedHall: true, tasks: [task], selectedTask: task, identityScope: 'owner', authorizationGeneration: 1,
      ...props(), canAssign: data.canAssign, abilityText: () => '', formatTime: v => v, portraitName: a => a.displayName,
      portraitStyle: () => ({}), taskStateClass: () => '', taskStatusText: () => '', taskStatusCount: () => 1, taskStatusFilters: []
    } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      const events = () => wrapper.emitted('request-budgets')
      await data.requestBudgets(...events().at(-1)); await wrapper.setProps(props())
      expect(wrapper.get('.matter-quote').text()).to.include('暂时无法报价')
      expect(wrapper.find('.matter-quote button').exists()).to.equal(false)
      await wrapper.findAll('.matter-candidate-card')[1].trigger('click')
      await wrapper.get('.matter-recommend-again').trigger('click')
      expect(wrapper.emitted('refresh-recommendation')).to.have.length(1)
      const refresh = data.loadTaskRecommendations(task, { refresh: true })
      await wrapper.setProps(props()); await refresh; await wrapper.setProps(props())
      expect(events()).to.have.length(1)
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      expect(wrapper.get('.matter-quote button').text()).to.equal('重新取价')
      await wrapper.get('.matter-quote button').trigger('click')
      expect(events()[1]).to.deep.equal([task, ['a0', 'a1'], 'renew'])
      await Promise.all([data.requestBudgets(...events()[1]), data.requestBudgets(...events()[1])]); await wrapper.setProps(props())
      expect(calls).to.deep.equal(['recommend', 'quotes', 'detail', 'recommend', 'quotes'])
      expect(keys[1]).not.to.equal(keys[0])
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由乙承办')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
    } finally { wrapper.unmount(); data.dispose() }
  })

  it('keeps a withdrawn quote retired through an in-flight failure and same-key replay, not a new price request', async () => {
    const task = { id: 'same-roster', taskVersion: '1' }, keys = []
    const prices = useHallTaskBudget({ getTask: () => task, eligible: () => true, identity: () => 'buyer',
      api: { create: async (url, body, { headers }) => {
        keys.push(headers['Idempotency-Key'])
        if (keys.length === 1) throw new Error('lost')
        return { taskId: task.id, taskVersion: task.taskVersion, observedAt: 1, quotes: [{ ...syntheticTaskQuote(), agentId: 'a1' }] }
      } } })
    const pending = prices.requestBudgets(task, ['a1'])
    prices.retireQuote('a1'); await pending
    expect(prices.budget.value.state).to.equal('ERROR')
    await prices.requestBudgets(task, ['a1'], 'retry')
    expect(prices.budget.value.state).to.equal('READY')
    expect(prices.budget.value.retired.has('a1')).to.equal(true)
    await prices.requestBudgets(task, ['a1'], 'renew')
    expect(keys[0]).to.equal(keys[1]).and.not.equal(keys[2])
    expect(prices.budget.value.state).to.equal('READY')
    expect(prices.budget.value.retired.size).to.equal(0)
  })

  it('freezes a reduced quote request for replay and checks the exact submitted set', async () => {
    const task = { id: 'switch', taskVersion: '1' }, roster = ['a', 'b'], suspended = new Set(roster), calls = []
    const prices = useHallTaskBudget({ getTask: () => task, identity: () => 'buyer', eligible: () => true, suspended,
      api: { create: async (url, body, { headers }) => {
        calls.push({ body, headers })
        if (calls.length === 1) throw new Error('lost')
        const ids = calls.length === 2 ? ['a'] : body.agentIds
        return { taskId: task.id, taskVersion: task.taskVersion, observedAt: 1,
          quotes: ids.map(agentId => ({ ...syntheticTaskQuote(), agentId, quoteId: 'price-' + agentId })) }
      } } })
    await prices.requestBudgets(task, roster)
    expect(calls).to.have.length(0)
    suspended.delete('b')
    await prices.requestBudgets(task, roster)
    expect(calls[0].body.agentIds).to.deep.equal(['b'])
    suspended.clear()
    await prices.requestBudgets(task, roster, 'retry')
    expect(calls[1]).to.deep.equal(calls[0])
    expect(prices.budget.value.state).to.equal('ERROR') // wrong person, same count
    await prices.requestBudgets(task, roster, 'retry')
    expect(calls[2]).to.deep.equal(calls[0])
    expect([...prices.budget.value.quotesByAgentId.keys()]).to.deep.equal(['b'])
    expect(prices.budget.value.retired.has('a')).to.equal(true)
    await prices.requestBudgets(task, roster, 'renew')
    expect(calls[3].body.agentIds).to.deep.equal(roster)
    expect(calls[3].headers['Idempotency-Key']).not.to.equal(calls[0].headers['Idempotency-Key'])
    expect(prices.budget.value.retired.size).to.equal(0)
  })

  it('renews an entirely mismatched roster only on demand, then uses the new quote without assigning', async () => {
    const task = { id: 'same-roster', status: 'open', taskVersion: '1' }
    const agents = ['甲', '乙'].map((displayName, i) => ({ agentId: `a${i}`, displayName, recommendationEvidence: [] }))
    const requests = []
    const prices = useHallTaskBudget({ getTask: () => task, eligible: () => true, identity: () => '1\u0000owner',
      api: { create: async (url, body, { headers }) => {
        requests.push({ url, body, headers })
        const recommendationId = `batch-${requests.length}`
        const quotes = body.agentIds.map(agentId => requests.length === 2 && agentId === 'a1'
          ? { ...syntheticTaskQuote(), agentId, recommendationId }
          : { agentId, recommendationId, state: 'UNAVAILABLE', unavailableReason: 'CAPABILITY_MISMATCH' })
        return { taskId: task.id, taskVersion: task.taskVersion, observedAt: requests.length, quotes }
      } } })
    const wrapper = mount(BountyPanel, { global: { stubs }, props: {
      embeddedHall: true, tasks: [task], selectedTask: task, identityScope: 'owner', authorizationGeneration: 1,
      recommendedAgents: agents, recommendationState: { state: 'NO_MATCH' }, canAssign: () => true,
      abilityText: () => '', formatTime: v => v, portraitName: a => a.displayName, portraitStyle: () => ({}),
      taskStateClass: () => '', taskStatusText: () => '', taskStatusCount: () => 1, taskStatusFilters: []
    } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      const events = () => wrapper.emitted('request-budgets')
      await prices.requestBudgets(...events().at(-1))
      await wrapper.setProps({ taskBudget: prices.budget.value })
      expect(wrapper.get('.matter-quote').text()).to.include('当前候选人均暂不能承办')
      expect(wrapper.get('.matter-candidates').text()).not.to.include('暂不能承办此事项')
      await wrapper.get('.matter-recommend-again').trigger('click')
      await wrapper.setProps({ recommendedAgents: agents.map(a => ({ ...a, recommendationEvidence: [{ id: 'skill' }] })),
        recommendationState: { state: 'READY', result: { taskId: task.id, taskVersion: task.taskVersion } } })
      expect(events()).to.have.length(1)
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      expect(wrapper.get('.matter-quote button').text()).to.equal('重新取价')
      await wrapper.get('.matter-quote button').trigger('click')
      expect(events()).to.have.length(2)
      expect(events()[1]).to.deep.equal([task, ['a0', 'a1'], 'renew'])
      await Promise.all([prices.requestBudgets(...events()[1]), prices.requestBudgets(...events()[1])])
      expect(requests).to.have.length(2)
      expect(requests[1].url).to.equal('/tasks/same-roster/quotes')
      expect(requests[1].body).to.deep.equal(requests[0].body)
      for (const key of ['Idempotency-Key', 'X-Request-Id']) expect(requests[1].headers[key]).not.to.equal(requests[0].headers[key])
      await wrapper.setProps({ taskBudget: prices.budget.value })
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由乙承办')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
      expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 13文')
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
    } finally { wrapper.unmount() }
  })

  const mountQuotedPeers = () => {
    const fixture = JSON.parse(readFileSync(new URL('./fixtures/billing/task-quote-availability.json', import.meta.url), 'utf8'))
    const task = { id: 'task', taskVersion: '7', status: 'open' }
    const agents = ['a', 'b'].map((agentId, i) => ({ agentId, displayName: ['甲', '乙'][i], recommendationEvidence: [{ id: `skill${i}` }] }))
    const wrapper = mount(BountyPanel, { global: { stubs }, props: {
      embeddedHall: true, tasks: [task], selectedTask: task, identityScope: 'owner', authorizationGeneration: 1,
      recommendedAgents: agents, recommendationState: { state: 'READY', result: { taskId: task.id, taskVersion: task.taskVersion } },
      canAssign: () => true, abilityText: () => '', formatTime: v => v, portraitName: a => a.displayName,
      portraitStyle: () => ({}), taskStateClass: () => '', taskStatusText: () => '', taskStatusCount: () => 1, taskStatusFilters: []
    } })
    const api = createApi('/agent'), authStore = { authorizationGeneration: 1, token: async () => 'synthetic-test-only' }
    const create = (path, body, opts) => api.create(path, body, { ...opts, authStore, rum: false })
    const prices = useHallTaskBudget({ getTask: () => task, eligible: () => true, identity: () => '1\u0000owner',
      api: { create } })
    return { fixture, task, wrapper, prices, create }
  }

  it('uses the quoted peer without replacing an explicit choice when another candidate cannot take new work', async () => {
    const { fixture, task, wrapper, prices } = mountQuotedPeers()
    const savedFetch = globalThis.fetch
    const wires = []
    globalThis.fetch = async (url, config) => {
      const requestId = config.headers['X-Request-Id']
      wires.push({ url, requestId, body: JSON.parse(config.body) })
      return new Response(JSON.stringify({ ...fixture, requestId }),
        { status: 200, headers: { 'content-type': 'application/json', 'x-request-id': requestId } })
    }
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      const events = wrapper.emitted('request-budgets')
      await prices.requestBudgets(...events.at(-1))
      expect(wires).to.have.length(1)
      expect(wires[0].url).to.match(/\/agent\/tasks\/task\/quotes$/)
      expect(wires[0].body).to.deep.equal({ protocolVersion: 1, requestId: wires[0].requestId,
        data: { expectedTaskVersion: '7', agentIds: ['a', 'b'] } })
      expect(prices.budget.value.state).to.equal('READY')
      await wrapper.setProps({ taskBudget: prices.budget.value })
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由乙承办')
      expect(wrapper.get('.matter-quote').text()).to.include('7文')
      if (!wrapper.find('.matter-candidate-card').exists()) await wrapper.get('.matter-agent-toggle').trigger('click')
      await wrapper.findAll('.matter-candidate-card')[0].trigger('click')
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由甲承办')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      expect(wrapper.get('.matter-quote').text()).to.include('暂无法报价')
      expect(wrapper.text()).not.to.include('CANDIDATE_UNAVAILABLE')
      await wrapper.get('.matter-quote button').trigger('click')
      expect(events.at(-1)).to.deep.equal([task, ['a', 'b'], 'renew'])
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
    } finally { globalThis.fetch = savedFetch; wrapper.unmount() }
  })

  it('retires the rejected price through the HTTP adapter and only renews on click without switching the chosen agent', async () => {
    const rejection = JSON.parse(readFileSync(new URL('./fixtures/billing/point-quote-rejected.json', import.meta.url), 'utf8'))
    const { fixture, task, wrapper, prices, create } = mountQuotedPeers()
    const flow = useHallPointAndStart({ actorScopeKey: 'point-lease', storage: window.sessionStorage,
      canAssign: () => true, createIdempotencyKey: randomUUID, agentApi: { create,
        get: async path => path.endsWith('/requirements/current') ? { taskId: task.id, taskVersion: task.taskVersion,
          requirementRevision: '1', title: '核对通知', description: null, contentSha256: 'a'.repeat(64), source: 'CREATE' } : task } })
    const savedFetch = globalThis.fetch
    const wires = []
    globalThis.fetch = async (url, config) => {
      const requestId = config.headers['X-Request-Id']
      const confirm = url.endsWith('/point-and-deliberate')
      wires.push({ url, key: config.headers['Idempotency-Key'], body: JSON.parse(config.body).data })
      return new Response(JSON.stringify({ ...(confirm ? rejection : fixture), requestId }),
        { status: confirm ? 409 : 200, headers: { 'content-type': 'application/json', 'x-request-id': requestId } })
    }
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      const events = wrapper.emitted('request-budgets')
      await prices.requestBudgets(...events.at(-1))
      await wrapper.setProps({ taskBudget: prices.budget.value })
      if (!wrapper.find('.matter-candidate-card').exists()) await wrapper.get('.matter-agent-toggle').trigger('click')
      await wrapper.findAll('.matter-candidate-card')[1].trigger('click')
      await wrapper.get('.matter-primary-action').trigger('click')
      const [selected, agent] = wrapper.emitted('assign-task')[0]
      expect(await flow.start({ task: selected, agent })).to.equal(false)
      expect(flow.state.value).to.include({ status: 'QUOTE_REJECTED', intent: null })
      expect(wires[1].body).to.include({ targetAgentId: 'b', quoteId: 'quote-b', recommendationId: 'batch' })
      prices.rejectBudgetQuote(agent.agentId, agent.taskQuote)
      await wrapper.setProps({ taskBudget: prices.budget.value })
      expect(wrapper.get('.matter-quote').text()).to.include('原报价已失效')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      expect(wires).to.have.length(2)
      // A fresh batch has a qualified peer, but the user's choice still controls confirmation.
      fixture.data.quotes = fixture.data.quotes.map((row, index) => ({ ...row, agentId: ['b', 'a'][index],
        recommendationId: 'next', quoteId: row.quoteId ? 'quote-a' : null }))
      await wrapper.get('.matter-quote button').trigger('click')
      expect(events.at(-1)).to.deep.equal([task, ['a', 'b'], 'renew'])
      await prices.requestBudgets(...events.at(-1))
      await wrapper.setProps({ taskBudget: prices.budget.value })
      expect(wires).to.have.length(3)
      expect(wires[2].url).to.equal(wires[0].url)
      expect(wires[2].key).not.to.equal(wires[0].key)
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由乙承办')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      expect(wrapper.get('.matter-quote').text()).to.include('暂无法报价')
      expect(wrapper.emitted('assign-task')).to.have.length(1)
    } finally { globalThis.fetch = savedFetch; flow.dispose(); wrapper.unmount() }
  })

  it('defaults to a quoted recommendation, retains unavailable candidates and never replaces a manual choice', async () => {
    const task = { id: 'quoted-default', status: 'open', taskVersion: '1' }
    const agents = ['甲', '乙'].map((name, i) => ({ agentId: `a${i}`, displayName: name,
      recommendationEvidence: [{ id: `skill${i}`, label: '已发布技能' }], taskQuote: syntheticTaskQuote() }))
    const unavailable = { state: 'UNAVAILABLE', recommendationId: 'r1', unavailableReason: 'CAPABILITY_MISMATCH', amount: null, quoteId: null }
    const wrapper = mount(BountyPanel, { global: { stubs }, props: {
      embeddedHall: true, tasks: [task], selectedTask: task, recommendedAgents: agents,
      recommendationState: { state: 'READY', result: { taskId: task.id, taskVersion: task.taskVersion } },
      canAssign: () => true, abilityText: () => '', formatTime: v => v, portraitName: a => a.displayName,
      portraitStyle: () => ({}), taskStateClass: () => '', taskStatusText: () => '', taskStatusCount: () => 1, taskStatusFilters: []
    } })
    try {
      wrapper.vm.openTask(task); await Vue.nextTick()
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      await wrapper.setProps({ taskBudget: selectedBudget(wrapper, task, agents, { a0: unavailable }) })
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由乙承办')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
      if (!wrapper.find('.matter-candidate-card').exists()) await wrapper.get('.matter-agent-toggle').trigger('click')
      expect(wrapper.findAll('.matter-candidate-card')).to.have.length(2)
      expect(wrapper.findAll('.matter-candidate-card')[0].text()).to.include('暂不能承办此事项')
      const requests = wrapper.emitted('request-budgets').length
      await wrapper.findAll('.matter-candidate-card')[0].trigger('click')
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由甲承办')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      await wrapper.setProps({ taskBudget: selectedBudget(wrapper, task, agents) })
      expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由甲承办')
      expect(wrapper.emitted('request-budgets')).to.have.length(requests)
      // A new version clears the explicit choice and may not reuse old prices.
      const next = { ...task, taskVersion: '2' }
      await wrapper.setProps({ selectedTask: next })
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      await wrapper.setProps({ recommendationState: { state: 'READY', result: { taskId: next.id, taskVersion: next.taskVersion } },
        taskBudget: selectedBudget(wrapper, next, agents, { a0: unavailable, a1: unavailable }) })
      expect(wrapper.get('.matter-primary-action').text()).to.equal('暂不能确认承办')
      expect(wrapper.get('.matter-recommend-again').text()).to.equal('重新推荐')
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
    } finally { wrapper.unmount() }
  })

  it('UI parity selects an explicit candidate without assigning until confirmation and keeps secondary phases reachable', async () => {
    const task = { id: 'parity-task', title: '需求', status: 'open', taskVersion: '1', requiredAbilities: [] }
    const agents = ['吴用', '林冲'].map((name, i) => ({ agentId: `agent-${i}`, name, status: 'online', canOperate: true, taskQuote: syntheticTaskQuote() }))
    const wrapper = mount(BountyPanel, { global: { stubs }, props: {
      embeddedHall: true, tasks: [task], selectedTask: task, recommendedAgents: agents, operableAgents: agents,
      abilityText: () => '', canAssign: (task, agent) => Boolean(task && agent), formatTime: v => v,
      portraitName: a => a.name, portraitStyle: () => ({}), taskAgentMatchScore: () => 90,
      taskStateClass: () => '', taskStatusText: () => '待承办', taskStatusCount: () => 1,
      taskStatusFilters: [{ label: '待承办', value: 'PENDING_ASSIGNMENT' }, { label: '历史', value: 'HISTORY' }, { label: '待核对', value: 'UNKNOWN' }]
    } })
    try {
      expect(wrapper.findAll('.task-status-tabs button')).to.have.length(1)
      await wrapper.get('.panel-toolbar .task-status-secondary').trigger('click')
      expect(wrapper.emitted('set-status-filter')).to.equal(undefined)
      await wrapper.findAll('.task-secondary-filters button').at(-1).trigger('click')
      expect(wrapper.emitted('set-status-filter')).to.deep.equal([['UNKNOWN']])
      await wrapper.setProps({ taskStatusFilter: 'UNKNOWN' })
      expect(wrapper.findAll('.task-secondary-filters button')).to.have.length(2)
      await wrapper.find('.task-card').trigger('click')
      expect(wrapper.text()).to.include('事项进展')
      await wrapper.findAll('.matter-candidates button')[1].trigger('click')
      await wrapper.setProps({ taskBudget: selectedBudget(wrapper, task, agents) })
      expect(wrapper.emitted('assign-task')).to.equal(undefined)
      await wrapper.get('.matter-primary-action').trigger('click')
      expect(wrapper.emitted('assign-task')).to.deep.equal([[task, agents[1]]])
      await wrapper.setProps({ pointAndStartBusy: true })
      expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
      await wrapper.setProps({ pointAndStartBusy: false }); wrapper.vm.openTask({ ...task, id: 'second' }); await Vue.nextTick()
      expect(wrapper.find('.matter-candidates').exists()).to.equal(true)
    } finally { wrapper.unmount() }
  })

  it('keeps all manual candidates without filters and shows only authoritative emptiness', async () => {
    const task = { id: 'manual-task', taskVersion: '1', status: 'open', title: '需求' }
    const candidates = [{ agentId: 'a', displayName: '林冲', isMine: true, availability: 'online' },
      { agentId: 'b', displayName: '吴用', isMine: false, availability: 'offline', providerDisplayName: '他人' }]
    const wrapper = mount(BountyPanel, { global: { stubs }, props: {
      embeddedHall: true, tasks: [task], selectedTask: task, assigneeCandidates: candidates,
      candidatesTaskId: task.id, recommendedAgents: [], recommendationState: { state: 'NO_MATCH' },
      abilityText: () => '', canAssign: () => true, formatTime: v => v, portraitName: a => a.name,
      portraitStyle: () => ({}), taskStateClass: () => '', taskStatusText: () => '待承办',
      taskStatusCount: () => 1, taskStatusFilters: []
    } })
    await wrapper.find('.task-card').trigger('click')
    expect(wrapper.find('.no-agent-recruitment').exists()).to.equal(false)
    expect(wrapper.findAll('.matter-candidate-card')).to.have.length(2)
    await wrapper.findAll('.matter-candidate-card')[1].trigger('click')
    expect(wrapper.emitted('assign-task')).to.equal(undefined)
    expect(wrapper.find('.matter-candidate-filters').exists()).to.equal(false)
    expect(wrapper.findAll('.matter-candidate-card')).to.have.length(0)
    expect(wrapper.get('.matter-primary-action').text()).to.equal('确认由吴用承办')
    await wrapper.get('.matter-agent-toggle').trigger('click')
    await wrapper.get('.matter-primary-action').trigger('click')
    expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
    expect(wrapper.text()).to.include('尚未取得报价')
    expect(wrapper.emitted('assign-task')).to.equal(undefined)
    await wrapper.setProps({ recommendationState: { state: 'LOADING' } })
    expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
    expect(wrapper.get('.matter-candidate-card').element.disabled).to.equal(false)
    await wrapper.get('.matter-candidate-card').trigger('click')
    expect(wrapper.emitted('request-budgets').at(-1)[1]).to.deep.equal(['a','b'])
    expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
    expect(wrapper.emitted('assign-task')).to.equal(undefined)
    await wrapper.setProps({ recommendationState: { state: 'NO_MATCH' }, assigneeCandidates: [], candidatesLoading: true })
    expect(wrapper.find('.no-agent-recruitment').exists()).to.equal(false)
    await wrapper.setProps({ candidatesLoading: false, candidatesError: '网络错误' })
    expect(wrapper.find('.no-agent-recruitment').exists()).to.equal(false)
    await wrapper.setProps({ candidatesError: '', candidatesNextAfterAgentId: 'next' })
    expect(wrapper.find('.no-agent-recruitment').exists()).to.equal(false)
    expect(wrapper.find('.matter-agent-toggle').exists()).to.equal(true)
    expect(wrapper.find('.matter-primary-action').exists()).to.equal(false)
    await wrapper.setProps({ candidatesNextAfterAgentId: null, candidatesTaskId: null })
    expect(wrapper.find('.matter-agent-toggle, .matter-candidate-picker, .matter-primary-action').exists()).to.equal(false)
    expect(wrapper.find('.no-agent-recruitment').exists()).to.equal(false)
    await wrapper.setProps({ candidatesTaskId: task.id })
    expect(wrapper.find('.no-agent-recruitment').exists()).to.equal(true)
    expect(wrapper.get('.matter-advice-card dl').text()).to.include('暂无可选承办人')
    await wrapper.setProps({ recommendationState: { state: 'NO_CANDIDATES' } })
    await wrapper.get('.matter-recommend-again').trigger('click')
    expect(wrapper.emitted('refresh-recommendation')).to.have.length(1)
    expect(wrapper.emitted('assign-task')).to.equal(undefined)
    expect(wrapper.find('.matter-agent-toggle').exists()).to.equal(false)
    expect(wrapper.find('.matter-primary-action').exists()).to.equal(false)
    wrapper.unmount()
  })

  it('emits explicit recommendation actions from BountyPanel', async () => {
    const selectedTask = {
      id: 'task-1',
      title: 'Inspect the camp',
      status: 'open',
      description: 'Inspect every outpost',
      requiredAbilities: ['planning']
    }
    const agent = {
      agentId: 'agent-wuyong',
      name: 'Wu Yong',
      status: 'online',
      abilities: ['planning']
    }
    const wrapper = mount(BountyPanel, {
      global: { stubs },
      props: {
        tasks: [selectedTask],
        selectedTask,
        selectedAgent: null,
        recommendedAgents: [agent],
        taskAgentOptions: ['planning'],
        taskStatusFilters: [],
        abilityText: item => (item.abilities || []).join(' / '),
        canAssign: (task, targetAgent) => Boolean(task && targetAgent),
        formatTime: value => value,
        portraitName: item => item.name,
        portraitStyle: () => ({}),
        taskAgentMatchScore: () => 98,
        taskStateClass: () => 'is-open',
        taskStatusCount: () => 1,
        taskStatusText: status => status
      }
    })

    await wrapper.find('.task-card').trigger('click')

    expect(wrapper.text()).to.include('议事')
    expect(wrapper.text()).to.include('进入议事')
    expect(wrapper.text()).not.to.include('单独议事')
    expect(wrapper.text()).not.to.include('传令议事')

    const actionButtons = wrapper.findAll('.recommended-agent-actions button')
    await actionButtons[0].trigger('click')
    await actionButtons[1].trigger('click')
    await actionButtons[2].trigger('click')
    expect(wrapper.find('.auto-assign-task').exists()).to.equal(false)

    expect(wrapper.emitted('select-agent')[0]).to.deep.equal([agent])
    expect(actionButtons[1].element.disabled).to.equal(true)
    expect(wrapper.emitted('assign-task')).to.equal(undefined)
    expect(wrapper.emitted('brief-selected-task')[0]).to.deep.equal([selectedTask, agent])
    expect(wrapper.emitted('auto-assign-task')).to.equal(undefined)
  })

  it('does not reopen BountyPanel detail modal from a stale selected task', async () => {
    const selectedTask = {
      id: 'task-1',
      title: 'Inspect the camp',
      status: 'open',
      description: 'Inspect every outpost',
      requiredAbilities: ['planning']
    }
    const wrapper = mount(BountyPanel, {
      global: { stubs },
      props: {
        tasks: [selectedTask],
        selectedTask,
        selectedAgent: null,
        recommendedAgents: [],
        taskAgentOptions: ['planning'],
        taskStatusFilters: [],
        abilityText: item => (item.abilities || []).join(' / '),
        canAssign: (task, targetAgent) => Boolean(task && targetAgent),
        formatTime: value => value,
        portraitName: item => item.name,
        portraitStyle: () => ({}),
        taskAgentMatchScore: () => 98,
        taskStateClass: () => 'is-open',
        taskStatusCount: () => 1,
        taskStatusText: status => status
      }
    })

    expect(wrapper.find('.bounty-modal-overlay').exists()).to.equal(false)

    await wrapper.find('.task-card').trigger('click')

    expect(wrapper.find('.bounty-modal-overlay').exists()).to.equal(true)
    expect(wrapper.emitted('select-task')[0]).to.deep.equal([selectedTask])
  })

  it('keeps BountyPanel discussion and archive without multi-assign or task creation', async () => {
    const selectedTask = {
      id: 'task-1',
      title: 'Inspect the camp',
      status: 'assigned',
      description: 'Inspect every outpost',
      assignedAgentIds: ['agent-wuyong'],
      assignedTarget: { agentId: 'agent-wuyong', displayName: 'Wu Yong', providerDisplayName: null, isMine: true, availability: 'online' }
    }
    const agents = [
      { agentId: 'agent-wuyong', name: 'Wu Yong', status: 'online', abilities: ['planning'] },
      { agentId: 'agent-linchong', name: 'Lin Chong', status: 'online', abilities: ['execute'] }
    ]
    const wrapper = mount(BountyPanel, {
      global: { stubs },
      props: {
        tasks: [selectedTask],
        selectedTask,
        selectedAgent: null,
        recommendedAgents: agents,
        operableAgents: agents,
        taskAgentOptions: ['planning'],
        taskStatusFilters: [],
        abilityText: item => (item.abilities || []).join(' / '),
        canAssign: () => true,
        formatTime: value => value,
        portraitName: item => item.name,
        portraitStyle: () => ({}),
        taskAgentMatchScore: () => 98,
        taskStateClass: () => 'is-open',
        taskStatusCount: () => 1,
        taskStatusText: status => status
      }
    })

    expect(wrapper.vm.openCreateRequirement).to.equal(undefined)
    expect(wrapper.find('.task-create-form').exists()).to.equal(false)
    await wrapper.find('.task-card').trigger('click')
    expect(wrapper.find('.assignee-check').exists()).to.equal(false)
    expect(wrapper.find('.assign-selected-agents').exists()).to.equal(false)
    await wrapper.find('.discuss-task-button').trigger('click')
    await wrapper.find('.archive-task-button').trigger('click')

    expect(wrapper.emitted('create-task')).to.equal(undefined)
    expect(wrapper.emitted('assign-task')).to.equal(undefined)
    expect(wrapper.emitted('discuss-task')[0]).to.deep.equal([selectedTask, selectedTask.assignedTarget])
    expect(wrapper.emitted('archive-task')[0]).to.deep.equal([selectedTask])
  })

  it('prioritizes and deduplicates the selected hosted agent in embedded matter assignment', async () => {
    const selectedTask = {
      id: 'task-hosted',
      title: 'Hosted point flow',
      status: 'open',
      description: 'Produce a short plain-text result',
      requiredAbilities: []
    }
    const hostedAgent = {
      agentId: 'agent-gongsunsheng',
      taskQuote: syntheticTaskQuote(),
      name: '公孙胜',
      status: 'online',
      boundToMe: true,
      canOperate: true,
      systemAgent: false,
      abilities: []
    }
    const legacyAgent = {
      agentId: 'agent-wuyong',
      name: '吴用',
      status: 'online',
      canOperate: true,
      abilities: ['planning']
    }
    const wrapper = mount(BountyPanel, {
      global: { stubs },
      props: {
        embeddedHall: true,
        tasks: [selectedTask],
        selectedTask,
        selectedAgent: hostedAgent,
        recommendedAgents: [{ ...hostedAgent }, legacyAgent],
        operableAgents: [hostedAgent, legacyAgent],
        taskAgentOptions: [],
        taskStatusFilters: [],
        abilityText: item => (item.abilities || []).join(' / '),
        canAssign: (task, agent) => Boolean(task && agent),
        formatTime: value => value,
        portraitName: item => item.name,
        portraitStyle: () => ({}),
        taskAgentMatchScore: () => 98,
        taskStateClass: () => 'is-open',
        taskStatusCount: () => 1,
        taskStatusText: status => status
      }
    })

    await wrapper.find('.task-card').trigger('click')

    const buttons = wrapper.findAll('.matter-candidates button')
    expect(buttons.map(button => button.get('strong').text())).to.deep.equal(['公孙胜', '吴用'])
    expect(wrapper.emitted('assign-task')).to.equal(undefined)

    await buttons[0].trigger('click')
    await wrapper.setProps({ taskBudget: selectedBudget(wrapper, selectedTask, [hostedAgent,legacyAgent]) })
    expect(wrapper.emitted('assign-task')).to.equal(undefined)
    await wrapper.get('.matter-primary-action').trigger('click')
    expect(wrapper.emitted('assign-task')[0]).to.deep.equal([selectedTask, hostedAgent])
  })

  it('keeps completed embedded matters closable by exposing archive and then showing the archived receipt', async () => {
    const selectedTask = {
      id: 'task-399',
      title: 'Mobile closure report',
      status: 'completed',
      description: 'Produce and accept a formal PDF',
      assignedAgentId: 'agent-wuyong',
      assignedAgentIds: ['agent-wuyong']
    }
    const agent = { agentId: 'agent-wuyong', name: '吴用', status: 'online', abilities: ['planning'] }
    const wrapper = mount(BountyPanel, {
      global: { stubs },
      props: {
        embeddedHall: true,
        tasks: [selectedTask],
        selectedTask,
        selectedAgent: agent,
        recommendedAgents: [agent],
        operableAgents: [agent],
        taskAgentOptions: ['planning'],
        taskStatusFilters: [],
        abilityText: item => (item.abilities || []).join(' / '),
        canAssign: () => true,
        formatTime: value => value,
        portraitName: item => item.name,
        portraitStyle: () => ({}),
        taskAgentMatchScore: () => 98,
        taskStateClass: () => 'task-state-done',
        taskStatusCount: () => 1,
        taskStatusText: status => status
      }
    })

    await wrapper.find('.task-card').trigger('click')
    expect(wrapper.find('.bounty-back-button').attributes('aria-label')).to.equal('返回事项列表')
    expect(wrapper.find('.bounty-modal-header h3').text()).to.equal('事项详情')
    expect(wrapper.find('.matter-archive-action').text()).to.equal('收入案卷')
    await wrapper.find('.matter-archive-action').trigger('click')
    expect(wrapper.emitted('archive-task')[0]).to.deep.equal([selectedTask])

    await wrapper.setProps({ tasks: [{ ...selectedTask, status: 'archived' }], selectedTask: { ...selectedTask, status: 'archived' } })
    expect(wrapper.find('.matter-archive-action').exists()).to.equal(false)
    expect(wrapper.find('.matter-archive-note').text()).to.include('办事 → 已归档')
  })

  it('keeps discussion disabled for unassigned bounty tasks with a readable hint', async () => {
    const selectedTask = {
      id: 'task-1',
      title: 'Inspect the camp',
      status: 'open',
      description: 'Inspect every outpost',
      assignedAgentIds: []
    }
    const wrapper = mount(BountyPanel, {
      global: { stubs },
      props: {
        tasks: [selectedTask],
        selectedTask,
        selectedAgent: null,
        recommendedAgents: [],
        taskAgentOptions: ['planning'],
        taskStatusFilters: [],
        abilityText: item => (item.abilities || []).join(' / '),
        canAssign: () => false,
        formatTime: value => value,
        portraitName: item => item.name,
        portraitStyle: () => ({}),
        taskAgentMatchScore: () => 98,
        taskStateClass: () => 'is-open',
        taskStatusCount: () => 1,
        taskStatusText: status => status
      }
    })

    await wrapper.find('.task-card').trigger('click')

    const discussButton = wrapper.find('.discuss-task-button')
    await discussButton.trigger('click')

    expect(discussButton.attributes('disabled')).to.not.equal(undefined)
    expect(wrapper.text()).to.include('此榜文尚未点将，暂不可开议')
    expect(wrapper.emitted('discuss-task')).to.equal(undefined)
  })

  it('loads one older message page on demand without a competing panel scroll correction', async () => {
    const wrapper = mount(ChatPanel, { global: { stubs }, props: {
      agents: [], draft: '', conversationId: '100', messagePageHasMore: true,
      mentionLabel: agent => agent.name, senderText: message => message.sender,
      messages: [{ localId: '3', sender: 'USER', content: 'latest' }]
    } })
    const box = wrapper.get('.hall-messages').element
    let height = 400
    Object.defineProperty(box, 'scrollHeight', { configurable: true, get: () => height })
    box.scrollTop = 25
    const button = wrapper.get('.message-history-page button')
    await button.trigger('click')
    expect(wrapper.emitted('load-older-messages')).to.have.length(1)
    await wrapper.setProps({ messagePageLoading: true })
    expect(button.attributes('disabled')).not.to.equal(undefined)
    height = 700
    await wrapper.setProps({ messages: [{ localId: '1', sender: 'USER', content: 'older' }, ...wrapper.props('messages')], messagePageLoading: false })
    await Vue.nextTick()
    // Real variable-height anchoring is owned by HallMessageWindow and exercised in
    // juyiting-history-window-browser.mjs; this panel must not apply a second correction.
    expect(box.scrollTop).to.equal(25)
    expect(wrapper.emitted('send-message')).to.equal(undefined)
    await wrapper.setProps({ messagePageError: '读取失败' })
    expect(button.text()).to.equal('重试加载更早消息')
    expect(wrapper.get('[role="alert"]').text()).to.equal('读取失败')
    await wrapper.setProps({ messagePageHasMore: false, messagePageError: '' })
    expect(wrapper.find('.message-history-page').exists()).to.equal(false)
  })

  it('shows exact attachment cards for blank task messages without adding user prose or leaking into private chat', async () => {
    const wrapper = mount(ChatPanel, { global: { stubs }, props: {
      agents: [], draft: '', discussionVariant: 'bounty', selectedTask: { id: 'task-1' },
      mentionLabel: agent => agent.name, senderText: message => message.sender,
      messages: [{ localId: '101', sender: 'USER', content: '', typedTaskId: 'task-1', typedSourceSelectors: [
        { kind: 'TASK_LINKED_WORKSPACE_VERSION', fileId: 'file-1', version: '7', purpose: 'INPUT', assetId: null, assetRevision: null }
      ] }]
    } })
    const cards = wrapper.get('[aria-label="本条消息资料"]')
    expect(cards.text()).to.include('资料 file-1')
    expect(cards.text()).to.include('版本 7')
    expect(wrapper.find('.message-content').exists()).to.equal(false)
    expect(wrapper.text()).not.to.include('请处理附件')
    await wrapper.setProps({ selectedTask: { id: 'other-task' } })
    expect(wrapper.find('[aria-label="本条消息资料"]').exists()).to.equal(false)
    await wrapper.setProps({ selectedTask: { id: 'task-1' }, discussionVariant: 'private' })
    expect(wrapper.find('[aria-label="本条消息资料"]').exists()).to.equal(false)
  })

  it('replaces revision and execution progress with one final text reply and preserves preview controls', async () => {
    const revision = { key: 'r', conversationId: '42', outcome: { outcomeId: 'r', taskId: 'task-1', assistantMessageId: 'r-msg', kind: 'REVISION_REQUEST' }, reviewProgress: { state: 'COMMITTED', childRequestId: 'child', childState: 'RUNNING' } }
    const initial = { localId: 'r-msg', sender: 'AGENT', agentId: 'a', content: '内部修改指令' }
    const wrapper = mount(ChatPanel, { global: { stubs }, props: {
      agents: [], draft: '', discussionVariant: 'bounty', selectedTask: { id: 'task-1' }, conversationId: '42',
      mentionLabel: agent => agent.name, senderText: () => '吴用', messages: [initial], typedOutcomes: [revision]
    } })
    try {
      expect(wrapper.findAll('.hall-message')).to.have.length(1)
      expect(wrapper.text()).to.include('正在处理…')
      expect(wrapper.text()).not.to.include('内部修改指令')
      const answer = { localId: 'answer-msg', requestId: 'child', sender: 'AGENT', agentId: 'a', content: '这是调整后的建议。', typedOutcomeKind: 'ANSWER', typedOutcomeTaskId: 'task-1' }
      await wrapper.setProps({ messages: [initial, answer], outputCandidates: [{ taskId: 'task-1', requestId: 'child', messageSource: { messageId: 'answer-msg', turnId: 't' } }] })
      expect(wrapper.findAll('.hall-message')).to.have.length(1)
      expect(wrapper.findAll('.message-content')).to.have.length(1)
      expect(wrapper.text()).to.include(answer.content)
      expect(wrapper.find('.discussion-turn-progress').exists()).to.equal(false)
      expect(wrapper.find('[aria-label="预览文字成果"]').exists()).to.equal(true)
      expect(wrapper.text()).not.to.include('本轮回复已完成')
    } finally { wrapper.unmount() }
  })

  it('keeps conversation actions in the upper toolbar and preserves their events', async () => {
    const wrapper = mount(ChatPanel, { global: { stubs }, props: {
      mentionLabel: agent => agent.name, senderText: message => message.sender
    } })
    try {
      const toolbar = wrapper.get('.panel-toolbar')
      expect(toolbar.find('.material-reference-entry').exists()).to.equal(false)
      expect(toolbar.find('.workspace-entry').exists()).to.equal(false)
      for (const button of toolbar.findAll('.icon-button')) {
        expect(button.get('svg').attributes('width')).to.equal('20')
        expect(button.get('svg').attributes('height')).to.equal('20')
        expect(button.get('svg').attributes('stroke-width')).to.equal('1.8')
        expect(button.attributes('title')).to.equal(button.attributes('aria-label'))
      }
      await toolbar.get('[aria-label="刷新议事记录"]').trigger('click')
      expect(wrapper.emitted('load-messages')).to.have.length(1)
      await toolbar.get('[aria-label="新对话"]').trigger('click')
      expect(wrapper.emitted('new-conversation')).to.have.length(1)
      await toolbar.get('[aria-label="议事记录"]').trigger('click')
      expect(toolbar.get('[aria-label="议事记录"]').attributes('aria-expanded')).to.equal('true')
      expect(wrapper.get('.hall-chat-composer').find('[aria-label="刷新议事记录"]').exists()).to.equal(false)
      await wrapper.setProps({ conversationBusy: true })
      expect(toolbar.get('[aria-label="刷新议事记录"]').attributes('disabled')).to.equal('')
      expect(toolbar.get('[aria-label="新对话"]').attributes('disabled')).to.equal('')
    } finally { wrapper.unmount() }
  })

  it('removes only the redundant discussion brief, retaining task controls', () => {
    for (const name of ['PublicDiscussionPanel', 'PrivateDiscussionPanel', 'BountyDiscussionPanel']) {
      const source = readFileSync(new URL(`../src/components/juyiting/${name}.vue`, import.meta.url), 'utf8')
      expect(source).not.to.contain('discussion-brief')
      expect(source).to.contain('<ChatPanel')
      if (name === 'BountyDiscussionPanel') {
        expect(source).to.contain('<BountyDeliberationStatus')
        expect(source).to.contain('<BountyExecutionTermination')
        expect(source).to.contain('@click="$emit(\'typed-resume\')"')
      }
    }
  })

  it('keeps persistent command templates out of ChatPanel', async () => {
    const wrapper = mount(ChatPanel, {
      global: { stubs },
      props: {
        agents: [],
        draft: '',
        messages: [],
        mentionLabel: agent => agent.name,
        senderText: message => message.sender,
        selectedTask: { id: 'task-1', title: 'Inspect the camp' },
        targetText: 'Strategist / Wu Yong',
        connectionStatus: 'Synced'
      }
    })

    expect(wrapper.find('.command-templates').exists()).to.equal(false)
    expect(wrapper.text()).to.include('Inspect the camp')
    expect(wrapper.emitted('apply-template')).to.equal(undefined)
    expect(wrapper.emitted('send-message')).to.equal(undefined)
  })

  it('emits explicit durable cancellation targets and offers no unscoped stop', async () => {
    const durable = mount(ChatPanel, {
      global: { stubs },
      props: {
        agents: [], draft: '', messages: [], durableCancelTarget: { allPending: true },
        mentionLabel: agent => agent.name, senderText: message => message.sender
      }
    })
    await durable.find('[aria-label="停止本轮回复"]').trigger('click')
    expect(durable.emitted('cancel-deliberation')?.[0]?.[0]).to.deep.equal({ allPending: true })
    expect(durable.find('[aria-label="停止旧版回话等待"]').exists()).to.equal(false)

    const idle = mount(ChatPanel, {
      global: { stubs },
      props: { agents: [], draft: '', messages: [], mentionLabel: agent => agent.name, senderText: message => message.sender }
    })
    expect(idle.find('[aria-label="停止旧版回话等待"]').exists()).to.equal(false)
    expect(idle.find('[aria-label="停止本轮回复"]').exists()).to.equal(false)
    idle.unmount()
    durable.unmount()
  })

  for (const discussionVariant of ['public', 'private', 'bounty']) {
    it(`keeps ${discussionVariant} stop/reconcile in the send position without submitting the draft`, async () => {
      const target = { turnId: 'turn-wuyong' }
      const wrapper = mount(ChatPanel, { global: { stubs }, props: {
        discussionVariant, draft: '保留这段草稿', messages: [],
        durableCancelTarget: target, isAwaitingReply: true,
        mentionLabel: agent => agent.name, senderText: message => message.sender
      } })
      try {
        expect(wrapper.find('.toolbar-actions [aria-label="停止本轮回复"]').exists()).to.equal(false)
        expect(wrapper.findAll('.composer-send')).to.have.length(1)
        expect(wrapper.get('.composer-stop').attributes('type')).to.equal('button')
        expect(wrapper.get('.composer-stop svg').attributes('width')).to.equal('20')
        await wrapper.get('.composer-stop').trigger('click')
        expect(wrapper.emitted('cancel-deliberation')[0][0]).to.deep.equal(target)
        expect(wrapper.emitted('send-message')).to.equal(undefined)
        await wrapper.setProps({ replyCancellationState: { inFlight: true, unknown: false, target } })
        expect(wrapper.get('.composer-stop').element.disabled).to.equal(true)
        expect(wrapper.get('[role="status"]').text()).to.equal('正在停止本轮回复')
        await wrapper.setProps({ durableCancelTarget: null, replyCancellationState: { inFlight: false, unknown: true, target } })
        await wrapper.get('[aria-label="核对停止结果"]').trigger('click')
        expect(wrapper.emitted('cancel-deliberation')[1][0]).to.deep.equal(target)
        await wrapper.get('form').trigger('submit')
        expect(wrapper.emitted('send-message')).to.equal(undefined)
        await wrapper.setProps({ replyCancellationState: null, isAwaitingReply: false })
        expect(wrapper.find('.composer-stop').exists()).to.equal(false)
        expect(wrapper.get('textarea').element.value).to.equal('保留这段草稿')
        await wrapper.get('form').trigger('submit')
        expect(wrapper.emitted('send-message')).to.have.length(1)
      } finally { wrapper.unmount() }
    })
  }

  it('opens the shared material selector without sending or changing the draft', async () => {
    const wrapper = mount(ChatPanel, {
      global: { stubs }, props: { conversationId: 'conversation-1', draft: '保留草稿',
        mentionLabel: agent => agent.name, senderText: message => message.sender }
    })
    try {
      await wrapper.get('[aria-label="添加资料"]').trigger('click')
      await waitForStageReady()
      expect(wrapper.get('.hall-material-picker-stub').attributes('data-open')).to.equal('true')
      expect(wrapper.find('.material-reference-picker').exists()).to.equal(false)
      expect(wrapper.emitted('open-workspace')).to.equal(undefined)
      expect(wrapper.emitted('send-message')).to.equal(undefined)
      expect(wrapper.emitted('update:draft')).to.equal(undefined)
      expect(wrapper.get('textarea').element.value).to.equal('保留草稿')
    } finally { wrapper.unmount() }
  })

  it('explains that a material reference needs an established conversation', async () => {
    const wrapper = mount(ChatPanel, {
      global: { stubs },
      props: {
        agents: [], draft: '', messages: [],
        mentionLabel: agent => agent.name, senderText: message => message.sender
      }
    })
    await wrapper.find('.composer-add-materials').trigger('click')
    expect(wrapper.get('.composer-more').attributes('aria-expanded')).to.equal('false')
    const picker = wrapper.get('.material-reference-notice').element
    for (let node = picker; node; node = node.parentElement) {
      expect(node.style.display).not.to.equal('none')
    }
    expect(wrapper.text()).to.include('请先发送一条消息建立议事，再从资料中选择引用。')
  })

  it('integrates mentions and the more menu into the ChatPanel composer', async () => {
    const agents = [
      { agentId: 'wuyong', name: 'Wu Yong' },
      { agentId: 'linchong', name: 'Lin Chong' }
    ]
    const wrapper = mount(ChatPanel, {
      global: { stubs },
      props: {
        agents,
        draft: '',
        messages: [],
        mentionLabel: agent => agent.name,
        senderText: message => message.sender,
        targetText: 'All agents',
        connectionStatus: 'Synced'
      }
    })

    expect(wrapper.find('.discussion-target-controls').exists()).to.equal(false)
    expect(wrapper.find('.compact-mention-strip').exists()).to.equal(false)
    expect(wrapper.find('.hall-chat-composer').exists(), 'composer mounted').to.equal(true)

    await wrapper.find('.composer-textarea').trigger('focus')
    await wrapper.find('.composer-textarea').setValue('@')
    await wrapper.setProps({ draft: '@' })
    expect(wrapper.find('.composer-mention-menu').exists(), 'mention menu opens after @').to.equal(true)

    await wrapper.findAll('.composer-mention-option')[0].trigger('click')
    expect(wrapper.emitted('mention-agent')[0]).to.deep.equal([agents[1]])

    const clearWrapper = mount(ChatPanel, {
      global: { stubs },
      props: {
        agents,
        draft: '@Lin Chong ready',
        messages: [],
        mentionLabel: agent => agent.name,
        senderText: message => message.sender,
        targetText: 'All agents',
        connectionStatus: 'Synced'
      }
    })

    expect(clearWrapper.find('.composer-clear').exists(), 'no permanent clear action').to.equal(false)
    await clearWrapper.find('.composer-more').trigger('click')
    expect(clearWrapper.find('.composer-more-panel').element.style.display).not.to.equal('none')
    expect(clearWrapper.find('.composer-textarea').element.value).to.equal('@Lin Chong ready')
    clearWrapper.unmount()
    wrapper.unmount()
  })

  it('renders variant-specific target chips in ChatPanel composer', () => {
    const agents = [
      { agentId: 'wuyong', name: 'Wu Yong' },
      { agentId: 'linchong', name: 'Lin Chong' }
    ]
    const bountyWrapper = mount(ChatPanel, {
      global: { stubs },
      props: {
        agents,
        draft: '',
        discussionVariant: 'bounty',
        messages: [],
        mentionLabel: agent => agent.name,
        senderText: message => message.sender,
        targetText: 'Inspect camp / 2 participants',
        connectionStatus: 'Synced'
      }
    })
    const privateWrapper = mount(ChatPanel, {
      global: { stubs },
      props: {
        agents,
        draft: '',
        discussionVariant: 'private',
        messages: [],
        mentionLabel: agent => agent.name,
        selectedAgent: agents[0],
        senderText: message => message.sender,
        targetText: 'Wu Yong',
        connectionStatus: 'Synced'
      }
    })

    expect(bountyWrapper.find('.composer-context.is-bounty').exists()).to.equal(true)
    expect(bountyWrapper.findAll('.composer-target-chip')).to.have.length(2)
    const publicWrapper = mount(ChatPanel, {
      global: { stubs },
      props: {
        agents,
        draft: '',
        discussionVariant: 'public',
        messages: [],
        mentionLabel: agent => agent.name,
        selectedAgent: { agentId: 'other-user-agent', name: 'Other User Agent' },
        senderText: message => message.sender,
        targetText: 'All agents',
        connectionStatus: 'Synced'
      }
    })

    expect(privateWrapper.find('.composer-context.is-private').exists()).to.equal(true)
    expect(privateWrapper.find('.composer-target-chip.is-locked').exists()).to.equal(true)
    expect(privateWrapper.find('.composer-target-remove').exists()).to.equal(false)
    expect(publicWrapper.find('.composer-target-chip').exists()).to.equal(false)
  })

  it('does not expose a cross-scope mode switch inside the shared ChatPanel', () => {
    const wrapper = mount(ChatPanel, {
      global: { stubs },
      props: {
        agents: [],
        draft: '',
        messages: [],
        mentionLabel: agent => agent.name,
        senderText: message => message.sender,
        targetText: 'All agents',
        connectionStatus: 'Synced'
      }
    })

    expect(wrapper.find('.mode-switch').exists()).to.equal(false)
    expect(wrapper.find('.mode-icon-button').exists()).to.equal(false)
    expect(wrapper.text()).not.to.include('公开会谈')
    expect(wrapper.text()).not.to.include('私聊')
  })

  it('keeps ChatPanel composer as a dedicated bottom region', () => {
    const wrapper = mount(ChatPanel, {
      global: { stubs },
      props: {
        agents: [],
        draft: '',
        messages: [],
        mentionLabel: agent => agent.name,
        senderText: message => message.sender,
        targetText: 'All agents',
        connectionStatus: 'Synced'
      }
    })

    expect(wrapper.find('.chat-composer').exists()).to.equal(true)
    expect(wrapper.find('.hall-messages').exists()).to.equal(true)
  })

  it('keeps low-value SongJiang and coordination actions out of ChatPanel', async () => {
    const agents = [
      { agentId: 'wuyong', name: '吴用' },
      { agentId: 'linchong', name: '林冲' }
    ]
    const wrapper = mount(ChatPanel, {
      global: { stubs },
      props: {
        agents,
        draft: '',
        messages: [],
        mentionLabel: agent => agent.name,
        senderText: message => message.sender,
        selectedTask: { id: 'task-1', title: 'Inspect the camp' },
        targetText: '众好汉',
        connectionStatus: 'Synced'
      }
    })

    expect(wrapper.find('.command-templates').exists()).to.equal(false)
    expect(wrapper.emitted('apply-template')).to.equal(undefined)
    expect(wrapper.find('.chief-templates').exists()).to.equal(false)
    expect(wrapper.find('.coordination-inline').exists()).to.equal(false)
    expect(wrapper.text()).not.to.include('宋江号令')
    expect(wrapper.text()).not.to.include('往来传话')
    expect(wrapper.text()).not.to.include('结伴办事')
    expect(wrapper.emitted('relay-message')).to.equal(undefined)
    expect(wrapper.emitted('coordinate-work')).to.equal(undefined)
  })

  it('shows a readable recovery status while chat event stream reconnects', () => {
    const wrapper = mount(ChatPanel, {
      global: { stubs },
      props: {
        agents: [],
        draft: '',
        eventStreamRecovering: true,
        messages: [],
        mentionLabel: agent => agent.name,
        senderText: message => message.sender,
        targetText: '众好汉'
      }
    })

    expect(wrapper.text()).to.include('正在恢复连接')
  })

  it('emits SongJiang management commands from CommandPanel', async () => {
    const wrapper = mount(CommandPanel, {
      global: { stubs },
      props: {
        agentsTotal: 10,
        chiefAgent: { agentId: 'songjiang', name: '宋江' },
        portraitStyle: () => ({}),
        selectedAgent: null,
        selectedTask: { id: 'task-1', title: 'Inspect the camp' },
        tasksTotal: 3
      }
    })

    expect(wrapper.text()).to.include('巡看榜文')
    expect(wrapper.text()).to.include('整点点将册')
    expect(wrapper.text()).to.include('厅前发话')

    await wrapper.findAll('.command-grid button')[0].trigger('click')
    expect(wrapper.emitted('issue-command')[0]).to.deep.equal(['reviewBounties'])
  })

  it('emits relay and coordination actions from CoordinationPanel', async () => {
    const agents = [
      { agentId: 'wuyong', name: '吴用', abilities: ['planning'] },
      { agentId: 'linchong', name: '林冲', abilities: ['execute'] }
    ]
    const wrapper = mount(CoordinationPanel, {
      global: { stubs },
      props: {
        abilityText: agent => (agent.abilities || []).join(' / '),
        agents,
        fromAgentId: 'wuyong',
        message: '请同步风险',
        portraitStyle: () => ({}),
        selectedTask: { id: 'task-1', title: 'Inspect the camp' },
        toAgentId: 'linchong'
      }
    })

    const actionButtons = wrapper.findAll('.action-row button')
    await actionButtons[0].trigger('click')
    await actionButtons[1].trigger('click')

    expect(wrapper.text()).to.include('往来传话')
    expect(wrapper.text()).to.include('结伴办事')
    expect(wrapper.emitted('relay-message')).to.have.length(1)
    expect(wrapper.emitted('coordinate-work')).to.have.length(1)
  })

  it('searches and cites vector library results from LibraryPanel', async () => {
    const wrapper = mount(LibraryPanel, {
      global: { stubs },
      props: {
        formatTime: value => String(value),
        keyword: 'deploy',
        loading: false,
        results: [{ id: 'm1', content: 'Deployment notes', summaryType: 'project', score: 0.8 }],
        sourceType: 'project'
      }
    })

    expect(wrapper.text()).to.include('典籍阅读')
    expect(wrapper.find('.archive-reader-stub').exists()).to.equal(true)
    await wrapper.get('#library-search-tab').trigger('click')
    await wrapper.find('form').trigger('submit')
    await wrapper.find('.result-card button').trigger('click')

    expect(wrapper.text()).to.include('案卷搜索')
    expect(wrapper.emitted('search-library')).to.have.length(1)
    expect(wrapper.emitted('cite-library')[0][0].content).to.equal('Deployment notes')
  })

  it('uses roving tab focus and keyboard navigation in LibraryPanel', async () => {
    const wrapper = mount(LibraryPanel, {
      global: { stubs },
      attachTo: document.body,
      props: {
        formatTime: value => String(value),
        results: []
      }
    })
    const readerTab = wrapper.get('#library-reader-tab')
    const searchTab = wrapper.get('#library-search-tab')
    const positionsTab = wrapper.get('#library-positions-tab')

    expect(readerTab.attributes('tabindex')).to.equal('0')
    expect(searchTab.attributes('tabindex')).to.equal('-1')
    await readerTab.trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).to.equal(searchTab.element)
    expect(searchTab.attributes('tabindex')).to.equal('0')
    await searchTab.trigger('keydown', { key: 'Home' })
    expect(document.activeElement).to.equal(readerTab.element)
    await readerTab.trigger('keydown', { key: 'End' })
    expect(document.activeElement).to.equal(positionsTab.element)
    expect(positionsTab.attributes('tabindex')).to.equal('0')
    await positionsTab.trigger('keydown', { key: 'ArrowLeft' })
    expect(document.activeElement).to.equal(searchTab.element)
    await searchTab.trigger('keydown', { key: 'ArrowLeft' })
    expect(document.activeElement).to.equal(readerTab.element)
    wrapper.unmount()
  })

  it('shows public beta empty and error states for LibraryPanel', async () => {
    const emptyWrapper = mount(LibraryPanel, {
      global: { stubs },
      props: {
        formatTime: value => String(value),
        hasSearched: true,
        keyword: 'unknown',
        loading: false,
        results: [],
        sourceType: 'project'
      }
    })

    await emptyWrapper.get('#library-search-tab').trigger('click')
    expect(emptyWrapper.text()).to.include('暂未查得案卷')

    const errorWrapper = mount(LibraryPanel, {
      global: { stubs },
      props: {
        errorMessage: '案卷阁暂不可查，主线不受影响',
        formatTime: value => String(value),
        hasSearched: true,
        keyword: 'deploy',
        loading: false,
        results: [],
        sourceType: 'project'
      }
    })

    await errorWrapper.get('#library-search-tab').trigger('click')
    expect(errorWrapper.text()).to.include('案卷阁暂不可查，主线不受影响')
  })
})

const VALID_HALL_TMX = readFileSync('public/juyiting/hall.tmx', 'utf8')

const createFakeGameMelon = ({ deferDeviceReady = false } = {}) => {
  const loadCallbacks = []
  const stateSets = []
  const stateChanges = []
  const deviceReadyCallbacks = []
  let videoInitCalls = 0
  let completeFutureLoads = false
  const completeLoads = () => {
    completeFutureLoads = true
    loadCallbacks.splice(0).forEach(item => queueMicrotask(item.onload))
  }

  class Stage {}
  class Sprite {}
  class Renderable {}
  class Body {}
  class Color {}

  const me = {
    Body,
    Color,
    Renderable,
    Sprite,
    Stage,
    game: {
      viewport: { width: 960, height: 640 },
      world: {
        addChild: () => {},
        removeChild: () => {}
      }
    },
    input: {
      registerPointerEvent: () => {},
      releaseAllPointerEvents: () => {}
    },
    device: {
      onReady: callback => {
        if (deferDeviceReady) deviceReadyCallbacks.push(callback)
        else callback()
      }
    },
    loader: {
      getImage: () => ({ complete: true }),
      getTMX: () => VALID_HALL_TMX,
      load: (_resource, onload, onerror) => {
        if (completeFutureLoads) queueMicrotask(onload)
        else loadCallbacks.push({ onload, onerror })
        return 1
      }
    },
    state: {
      PLAY: 'PLAY',
      change: (...args) => stateChanges.push(args),
      pause: () => {},
      set: (...args) => stateSets.push(args)
    },
    video: {
      CANVAS: 'canvas',
      init: () => {
        videoInitCalls += 1
        return true
      }
    }
  }

  return { completeLoads, deviceReadyCallbacks, loadCallbacks, me, stateChanges, stateSets, videoInitCalls: () => videoInitCalls }
}

// The fake loader completes via callbacks, not a wall-clock polling budget.
// Await the actual mount result so ready/cancellation assertions remain authoritative.
const settleMountWithLoaderSuccess = (fake, mountPromise) => {
  fake.completeLoads()
  return mountPromise
}

describe('JuyitingGame lifecycle guards', () => {
  it('waits for the melonJS engine ready callback before video initialization', async () => {
    const mod = await import('../src/game/JuyitingGame.js')
    const game = new mod.JuyitingGame()
    const fake = createFakeGameMelon({ deferDeviceReady: true })
    game._me = fake.me

    const mountPromise = game.mount({ querySelector: () => null })
    await Promise.resolve()

    expect(fake.deviceReadyCallbacks).to.have.length(1)
    expect(fake.videoInitCalls()).to.equal(0)

    fake.deviceReadyCallbacks[0]()
    await settleMountWithLoaderSuccess(fake, mountPromise)

    expect(fake.videoInitCalls()).to.equal(1)
  })

  it('inverse-maps virtual landscape pointer coordinates before melonJS reads them', async () => {
    const { inverseVirtualLandscapePoint } = await import('../src/game/JuyitingGame.js')
    expect(inverseVirtualLandscapePoint({ clientX: 92, clientY: 37 }, { width: 844, height: 390 }))
      .to.deep.equal({ clientX: 37, clientY: 298 })
  })

  it('reuses the melonJS 15 global video canvas across a portrait destroy and later map mount', async () => {
    const mod = await import('../src/game/JuyitingGame.js')
    const game = new mod.JuyitingGame()
    const fake = createFakeGameMelon()
    const canvas = {
      parentElement: null,
      style: { setProperty: () => {} },
      remove() { this.parentElement = null }
    }
    const firstContainer = {
      querySelector: selector => selector === 'canvas' ? canvas : null,
      appendChild: node => { node.parentElement = firstContainer }
    }
    const secondContainer = {
      querySelector: selector => selector === 'canvas' ? null : null,
      appendChild: node => { node.parentElement = secondContainer }
    }
    game._me = fake.me

    await settleMountWithLoaderSuccess(fake, game.mount(firstContainer))
    expect(fake.videoInitCalls()).to.equal(1)
    game.destroy()
    expect(canvas.parentElement).to.equal(null)

    await settleMountWithLoaderSuccess(fake, game.mount(secondContainer))
    expect(fake.videoInitCalls()).to.equal(1)
    expect(canvas.parentElement).to.equal(secondContainer)
    game.destroy()
  })

  it('ignores stale loader callbacks after destroy invalidates a mount', async () => {
    const mod = await import('../src/game/JuyitingGame.js')
    expect(mod.JuyitingGame).to.be.a('function')

    const game = new mod.JuyitingGame()
    const fake = createFakeGameMelon()
    let readyCalls = 0
    game._me = fake.me

    const mountPromise = game.mount({ querySelector: () => null }, {
      onReady: () => {
        readyCalls += 1
      }
    })
    await Promise.resolve()
    game.destroy()
    await settleMountWithLoaderSuccess(fake, mountPromise)

    expect(fake.stateSets).to.have.length(0)
    expect(readyCalls).to.equal(0)
  })

  it('ignores delayed ready callbacks after destroy invalidates a started game', async () => {
    const mod = await import('../src/game/JuyitingGame.js')
    expect(mod.JuyitingGame).to.be.a('function')

    const game = new mod.JuyitingGame()
    const fake = createFakeGameMelon()
    let readyCalls = 0
    game._me = fake.me

    const mountPromise = game.mount({ querySelector: () => null }, {
      onReady: () => {
        readyCalls += 1
      }
    })
    await settleMountWithLoaderSuccess(fake, mountPromise)
    game.destroy()
    await new Promise(resolve => setTimeout(resolve, 240))

    expect(fake.stateSets).to.have.length(1)
    expect(readyCalls).to.equal(0)
  })
})

describe('O03 map snapshot lifecycle contract', () => {
  it('serializes snapshot destroy/remount and consumes only strict latest landscape targets', () => {
    const source = readFileSync(new URL('../src/components/juyiting/HallStage.vue', import.meta.url), 'utf8')
    const hall = readFileSync(new URL('../src/components/world/JuyiHall.vue', import.meta.url), 'utf8')
    expect(source).to.include("const mapLifecycleState = ref('unmounted')")
    expect(source).to.include("mapLifecycleState.value = 'suspending'")
    expect(source).to.include("mapLifecycleState.value = 'suspended'")
    expect(source).to.include("mapLifecycleState.value = props.mapResumeSnapshot?.cameraSnapshot ? 'resuming' : 'mounting'")
    expect(source).to.include("mapLifecycleState.value = 'running'")
    expect(source).to.include("mapLifecycleState.value = 'destroying'")
    expect(source).to.include("mapLifecycleState.value = 'unmounted'")
    expect(source).to.include('captureResumeSnapshot?.()')
    expect(source).to.include('settleFinalViewport')
    expect(source).to.include('stableFrames < 2')
    expect(source).to.include("kind: 'orientation'")
    expect(source).to.include('restoreResumeSnapshot?.(snapshot, viewport)')
    expect(source).to.include('consumeLandscapeEntryTarget')
    expect(source).to.include('assignedIds.includes(target.agentId) || assigneeIds.includes(target.agentId)')
    expect(source).to.include('juyitingGame.resetToMainHall?.()')
    expect(hall).to.include('const mapResumeSnapshot = ref(null)')
    expect(hall).to.include('const landscapeEntryTarget = ref(null)')
    expect(hall).to.include('const setLandscapeEntryTarget = target => {')
    expect(hall).to.include('@map-snapshot="handleMapSnapshot"')
    expect(hall).to.include('@landscape-target-consumed="handleLandscapeTargetConsumed"')
  })
})

describe('O04 shared panel session contract', () => {
  it('keeps the rendered session through leave, fences stale generations, and shields the active shell', async () => {
    const source = readFileSync(new URL('../src/components/world/JuyiHall.vue', import.meta.url), 'utf8')
    const { capturePanelReturnTarget, isCurrentPanelGeneration, resolvePanelReturnTarget } = await import('../src/composables/juyiting/useHallPanels.js')

    // Assert both fences on the same overlay, independent of intervening help-replay attributes.
    const overlay = source.match(/<div\b[^>]*class="panel-overlay"[^>]*>/)?.[0]
    expect(overlay).to.be.a('string')
    expect(overlay).to.include('v-if="activePanel && pageReturn.status.value')
    expect(overlay).to.include(':key="panelSessionGeneration"')
    expect(source).to.include(':data-panel-generation="panelSessionGeneration"')
    expect(source).to.include(':interaction-locked="isPanelSessionActive || voiceInteractionLocked"')
    expect(source).to.include(':inert="isPanelSessionActive ? \'\' : null"')
    expect(source).to.include(':aria-hidden="isPanelSessionActive ? \'true\' : null"')
    expect(source).to.include('const panelWhitelist = new Set(')
    expect(source).to.include('panelDisposed || voiceInteractionLocked.value || !panelWhitelist.has(panel)')
    expect(source).to.include('isCurrentPanelGeneration({')
    expect(source).to.include('await nextTick()')

    expect(isCurrentPanelGeneration({ leavingGeneration: 1, closingGeneration: 1, sessionGeneration: 2, activePanel: '', disposed: false })).to.equal(false)
    expect(isCurrentPanelGeneration({ leavingGeneration: 2, closingGeneration: 2, sessionGeneration: 2, activePanel: 'library', disposed: false })).to.equal(false)
    expect(isCurrentPanelGeneration({ leavingGeneration: 2, closingGeneration: 2, sessionGeneration: 2, activePanel: '', disposed: true })).to.equal(false)
    expect(isCurrentPanelGeneration({ leavingGeneration: 2, closingGeneration: 2, sessionGeneration: 2, activePanel: '', disposed: false })).to.equal(true)

    const root = document.createElement('main')
    const prior = document.createElement('button')
    const rotatedTrigger = document.createElement('button')
    prior.setAttribute('data-portrait-action', 'library')
    rotatedTrigger.setAttribute('data-portrait-action', 'library')
    root.append(rotatedTrigger)
    document.body.append(prior, root)
    try {
      const origin = capturePanelReturnTarget(prior, 'library')
      prior.remove()
      expect(resolvePanelReturnTarget({ origin, root })).to.equal(rotatedTrigger)
    } finally {
      root.remove()
      prior.remove()
    }
  })
})

// jsdom starts in prerender. Only foreground map cases opt into a visible document.
let restoreHallVisibility
const foregroundHall = () => {
  const previous = ['hidden', 'visibilityState'].map(key => [key, Object.getOwnPropertyDescriptor(document, key)])
  restoreHallVisibility = () => {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(document, key, descriptor)
      else delete document[key]
    }
  }
  Object.defineProperties(document, {
    hidden: { configurable: true, value: false },
    visibilityState: { configurable: true, value: 'visible' }
  })
}
const loadActualJuyiHall = (mocks) => {
  const relativePath = '../src/components/world/JuyiHall.vue'
  const filename = new URL(relativePath, import.meta.url).pathname
  const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8')
  const { descriptor } = parse(source, { filename })
  // Keep setup bindings available for transition-race assertions, while using
  // the real compiled template rather than exposing internals in production.
  const script = compileScript(descriptor, { id: 'o04-actual-juyi-hall' })
  const template = compileTemplate({ source: descriptor.template.content, filename, id: 'o04-actual-juyi-hall', compilerOptions: { bindingMetadata: script.bindings } })
  const body = script.content
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"]vue['"];?\s*$/gm, vueImportToVar)
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"][^'"]+['"];?\s*$/gm, (_line, imports) => `var { ${imports} } = mocks`)
    .replace(/^import\s+(\w+)\s+from\s+['"][^'"]+['"];?\s*$/gm, (_line, name) => `var ${name} = mocks.${name}`)
    .replace("import('@/components/juyiting/AgentPanel.vue')", 'Promise.resolve({default: mocks.AgentPanel})')
    .replace("import('@/components/juyiting/HallStage.vue')", '(mocks.loadStage ? mocks.loadStage() : Promise.resolve({default: mocks.HallStage}))')
    .replace(/import\.meta\.env/g, 'mocks.env')
    .replace(/^import\s+WorkspaceWriteRecovery\s+from\s+['"][^'"]+['"];?\s*$/gm, "var WorkspaceWriteRecovery = { template: '<section />', props: ['pending'], emits: ['retry'] }")
  .replace('export default', 'return')
  const component = new Function('Vue', 'mocks', body)(Vue, { armoryDraftSource, browserLogoutPending, ...pageReturn, ...returnState, useHallTerminalTextHistory, HallMessageWindow, useHallSelectedOutputReview, selectionKey, useHallDeliveryReview, useHallAgentProfileCapabilities, useHallAgentAbilitiesEditor, useExternalServicePolicy, ...assigneeCandidates, useHallSkillCapabilities, currentBountyAssignmentRevision, ...mocks })
  const renderBody = template.code
    .replace(/^import\s+\{([^}]+)\}\s+from\s+['"]vue['"];?\s*$/gm, vueImportToVar)
    .replace('export function render', 'return function render')
  component.render = new Function('Vue', renderBody)(Vue)
  return component
}

const createActualHallMocks = ({ mode, mounts, counters = {}, taskActions = null, actualBountyPanel = null, economyCapability = null, navigation = null }) => {
  const noop = () => {}
  const asyncNoop = async () => {}
  const value = Vue.ref([])
  const scalar = Vue.ref('')
  const HallPortraitHome = Vue.defineComponent({
    emits: ['quick-action', 'open-profile'],
    setup (_props, { attrs, emit }) {
      Vue.onMounted(() => { mounts.portrait = (mounts.portrait || 0) + 1 })
      Vue.onUnmounted(() => { mounts.portraitUnmount = (mounts.portraitUnmount || 0) + 1 })
      return () => Vue.h('main', { ...attrs, class: 'portrait-shell' }, [
        Vue.h('button', { type: 'button', 'data-hall-account-entry': 'portrait', onClick: () => emit('open-profile') }, '个人中心'),
        ...['agents', 'tasks', 'discussion', 'catalog', 'library'].map(action => Vue.h('button', { type: 'button', 'data-portrait-action': action, onClick: () => emit('quick-action', action) }, action))
      ])
    }
  })
  const ArchiveReader = Vue.defineComponent({ setup: () => { Vue.onMounted(() => { mounts.archive += 1 }); Vue.onUnmounted(() => { mounts.archiveUnmount = (mounts.archiveUnmount || 0) + 1 }); return () => Vue.h('div', { class: 'archive-reader-instance' }, 'reader') } })
  const LibraryPanel = Vue.defineComponent({ setup: () => { Vue.onMounted(() => { mounts.library += 1 }); Vue.onUnmounted(() => { mounts.libraryUnmount = (mounts.libraryUnmount || 0) + 1 }); return () => Vue.h('section', { class: 'library-panel-instance' }, [Vue.h('button', { class: 'library-last' }, '末项'), Vue.h(ArchiveReader)]) } })
  const HallStage = Vue.defineComponent({ setup: (_props, { attrs }) => () => Vue.h('section', { ...attrs, class: 'hall-board', tabindex: 0 }) })
  const EmptyPanel = Vue.defineComponent({ setup: () => () => Vue.h('section') })
  counters.loads ||= { agents: 0, tasks: 0, messages: 0 }
  counters.owners ||= { data: 0, conversation: 0, debug: 0 }
  counters.refs ||= {
    conversationId: Vue.ref('conversation-o04'),
    draft: Vue.ref('draft-o04'),
    messages: Vue.ref([{ id: 'message-o04', content: 'sentinel' }])
  }
  const hallData = {
    applySceneEvent: noop, applySceneSnapshot: noop, agentFilter: scalar, agents: value, bindPersona: asyncNoop, canAssign: () => true,
    catalogError: scalar, catalogLoading: Vue.ref(false), filteredAgents: value, hiddenAgentCount: Vue.ref(0), loadAgents: async () => { counters.loads.agents += 1 }, loadMapAgents: asyncNoop, mapReady: Vue.ref(false), loadPersonaCatalog: asyncNoop, loadRosterAgents: asyncNoop, loadTasks: async () => { counters.loads.tasks += 1 }, loadTaskDetail: asyncNoop, loadTaskRecommendations: asyncNoop,
    operableRosterAgents: Vue.ref([{ agentId: 'agent-o04', name: '显式 roster 好汉' }]),
    mapAgents: value, mapError: scalar, personaCatalog: value, recommendedAgents: value, rosterError: scalar, rosterLoading: Vue.ref(false), setAgentFilter: asyncNoop, setTaskStatusFilter: asyncNoop,
    taskAgentFilter: scalar, taskAgentOptions: value, taskCountsError: scalar, taskCountsLoading: Vue.ref(false), taskKeyword: scalar, tasks: value, tasksError: scalar, tasksLoading: Vue.ref(false), taskStatusCount: () => 0, taskStatusFilter: scalar, preparePersonaRemoval: asyncNoop, unbindPersona: asyncNoop, visibleAgents: value
  }
  const panelHelpers = counters.panelHelpers || {}
  return {
    ...panelHelpers, freezePrivateMaterialRefs, ...ordinaryCancellation,
    Dialog: async () => 'cancel', saveOutputBlob: noop, completedTextItem: async () => null, OutputPreview: EmptyPanel,
    useOutputs: () => ({ items: Vue.ref([]), loading: Vue.ref(false), message: scalar, cacheKey: scalar, nextCursor: Vue.ref(null), refresh: asyncNoop, loadMore: asyncNoop, download: asyncNoop, preview: asyncNoop, dispose: noop }),
    useHallBountyAcceptance: () => ({ scope: Vue.ref(null), error: scalar, refresh: asyncNoop, catalog: { error: scalar, entries: Vue.ref([]) } }),
    env: {}, isMultimediaDeliberationUiEnabled: () => false, capturePanelReturnTarget: panelHelpers.capturePanelReturnTarget, focusHallPanel: panelHelpers.focusHallPanel, isCurrentPanelGeneration: panelHelpers.isCurrentPanelGeneration, isSafePanelFocusTarget: panelHelpers.isSafePanelFocusTarget, resolveLiveMapPreviewActivation, resolvePanelReturnTarget: panelHelpers.resolvePanelReturnTarget, restorePanelFocus: panelHelpers.restorePanelFocus, trapPanelFocus: panelHelpers.trapPanelFocus,
    onBeforeRouteLeave: navigation?.onBeforeRouteLeave || noop, useRouter: () => ({ currentRoute: Vue.ref({ query: {} }), push: asyncNoop, ...navigation?.router }), confirmHallLeave: navigation?.confirmHallLeave || (() => true), hasMeaningfulHallLeaveWork: navigation?.hasMeaningfulHallLeaveWork || (() => false), useGlobalStore: () => ({ setTitle: noop, setShowBack: noop, setShowAppBar: noop, setShowMore: noop }), useApiStore: () => ({ token: asyncNoop }), agentApi: {}, chatApi: {}, log: { warn: noop }, juyitingGame: {},
    resolveAccountDisplayName, createHydratedIdentityScope, hasHydratedIdentity,
    isEconomyPreviewBuildEnabled: () => Boolean(economyCapability), isEconomyPreviewCapability: capability => Boolean(capability && capability.principalScopeFingerprint === economyCapability?.principalScopeFingerprint), loadEconomyPreviewCapability: async () => economyCapability,
    projectHallTask: taskPresentation.projectHallTask,
    roleDialogues: { default: [''] }, statusFilters: [], taskStatusFilters: [{ value: 'open', label: '待承办', className: 'task-state-open' }],
    useHallData: ({ selectedAgent, selectedTask }) => { counters.owners.data += 1; selectedAgent.value = { agentId: 'agent-o04', name: 'sentinel-agent' }; selectedTask.value = counters.initialSelectedTask || { id: 'task-o04', title: 'sentinel-task' }; return hallData },
    useHallHomeMode: () => ({ homeMode: Vue.ref('map'), isOverviewHome: Vue.ref(false), setHomeMode: noop }),
    useHallExperienceMode: () => ({ experienceMode: mode, isMobileCoarse: Vue.ref(true), orientationHint: scalar, orientationRequestPending: Vue.ref(false), requestLandscape: asyncNoop, requestPortrait: asyncNoop }),
    useHallPanels: ({ isMobileCoarse }) => ({ panelLayout: Vue.computed(() => isMobileCoarse.value ? 'full-window' : 'center-modal') }),
    useHallSceneState: () => ({ setMapRuntime: noop, reset: noop, forwardPhaseEvents: asyncNoop }),
    useHallCommandQueue: () => ({ ready: Vue.ref(false), setSimulation: noop }),
    useHallBackendSceneState: () => ({ start: asyncNoop, stop: noop, dispose: noop, reportPhase: noop }), useHallSceneDebugBridge: () => { counters.owners.debug += 1; return { sentinel: 'debug-owner-o04', republish: noop, stop: noop } },
    useHallSound: () => ({ playAgentSelect: noop, playError: noop, playPanelOpen: noop, playRefresh: noop, playSend: noop, playSuccess: noop, playTap: noop, setSoundEnabled: noop, setSoundSuppressed: noop, soundEnabled: Vue.ref(false) }),
    bountyInteractionTargetId,
    useHallChatContext: () => ({ chatContext: Vue.ref({}), conversationAgent: Vue.ref(null), conversationTask: Vue.ref(null), refreshConversationTask: asyncNoop, chatMentionAgentIds: Vue.ref([]), chatMentionAgents: value, chatMode: Vue.ref('public'), chatTargetText: scalar, enterBountyDiscussion: noop, enterPrivateConversation: noop, resetToPublic: noop, setMentionAgent: noop }),
    useHallScene: () => ({ markAgentSpeaking: noop, markDiscussionStarted: noop, markLibraryCitation: noop, markLibrarySearching: noop, markRecommendedAgents: noop, markTaskArchived: noop, markTaskAssigned: noop, markTaskAutoAssigned: noop, markTaskCreated: task => { counters.markedTasks ||= []; counters.markedTasks.push(task) }, resetSceneFeedback: noop, sceneAgents: value, sceneAgentStyle: () => ({}), sceneHotspots: value, syncAfterPersonaChanged: noop }),
    useHallTaskActions: () => taskActions || ({ archiveTask: asyncNoop, autoAssignTask: asyncNoop, assignTask: async () => true, cancelFunding: async () => false, createTask: asyncNoop, fundedClaimState: Vue.ref(null), fundedCreateRecovery: Vue.ref(null), loadSettlement: async () => null, refreshFundedClaim: asyncNoop, resumeFundedCreate: asyncNoop }),
    useHallDrafts: () => ({ unresolvedIntent: Vue.ref(null) }),
    useHallConversation: () => { counters.owners.conversation += 1; return ({ messageWindows: Vue.ref([]), messageWindowLoading: Vue.ref(new Set()), messageWindowErrors: Vue.ref({}), messageRequestPage: Vue.ref(null), messageTypedOutcomes: Vue.ref([]), messagePageHasMore: Vue.ref(false), messagePageLoading: Vue.ref(false), messagePageError: Vue.ref(''), retainMessageWindows: noop, loadMessageWindow: asyncNoop, refreshHallMessagePage: asyncNoop, activeRequest: Vue.ref(null), activeTurns: Vue.ref([]), adoptBountyBootstrap: async () => false, adoptTypedDiscussionReceipt: async () => false, capabilityState: scalar, cancelDeliberation: asyncNoop, cancelHallReplyTurn: noop, chatConnectionStatus: scalar, conversationHistory: value, conversationHistoryDeletingId: scalar, conversationHistoryError: scalar, conversationHistoryHasMore: Vue.ref(false), conversationHistoryLoading: Vue.ref(false), conversationId: counters.refs.conversationId, conversationLoadError: scalar, deleteHallConversation: asyncNoop, draft: counters.refs.draft, draftRevision: Vue.ref(0), durableCancelTarget: Vue.ref(null), eventStreamRecovering: Vue.ref(false), insertAgentMention: noop, isAwaitingReply: Vue.ref(false), isConversationBusy: Vue.ref(false), isSubmitting: Vue.ref(false), isStreaming: Vue.ref(false), loadHallConversationHistory: asyncNoop, loadHallMessages: async () => { counters.loads.messages += 1 }, loadMoreHallConversationHistory: asyncNoop, mentionAgent: noop, messages: counters.refs.messages, newHallConversation: noop, pendingAgentName: scalar, replyEventSequence: Vue.ref(0), retryHallConversation: asyncNoop, refreshHallProjections: asyncNoop, selectHallConversation: asyncNoop, sendHallMessage: asyncNoop, senderText: scalar, setDraft: value => { counters.refs.draft.value = value }, disposeHallConversation: noop, stopHallEventStream: noop, stopHallReplyPolling: noop, stopHallReplyStreaming: noop }) },
    useHallVoiceConversation: () => ({ supported: false, voiceInteractionLocked: navigation?.voiceInteractionLocked ?? false, voiceTurnActive: navigation?.voiceTurnActive ?? false, cancel: noop, dispose: noop, applyTranscript: noop }),
    createHallVoiceReplyCorrelation: () => ({ start: () => true, observe: noop, resolveConversation: () => true, close: noop }),
    useHallLibrary: () => ({ citeLibraryItem: noop, libraryErrorMessage: scalar, libraryHasSearched: Vue.ref(false), libraryKeyword: scalar, libraryLoading: Vue.ref(false), libraryResults: value, librarySourceType: scalar, searchLibrary: asyncNoop }),
    useHallRequirementCreate: () => ({ state: Vue.ref({ error: '' }), busy: Vue.ref(false), create: async () => false, checkOriginal: async () => false, resumeOriginal: async () => false, readOriginal: () => ({ state: 'ABSENT' }), dispose: noop }),
    useHallBountyAssignmentContext: () => ({ projection: Vue.ref(null), error: Vue.ref(''), refresh: async () => false, dispose: noop }),
    useHallBountyRequestCatalog: () => ({ entries: Vue.ref([]), adoptPage: () => true, hint: noop, reset: noop, dispose: noop }),
    useHallBountyFollowup: () => ({ state: Vue.ref({}), busy: Vue.ref(false), prepareGenerate: async () => false, prepareEdit: async () => false, confirm: async () => false, checkOriginal: async () => false, invalidate: noop, dispose: noop }),
    useHallTypedDeliberation: () => ({ deliveryHasMore: Vue.ref(false), deliveryLoading: Vue.ref(false), deliveryError: Vue.ref(''), loadMoreDeliveries: asyncNoop, adoptPage: () => true, deliveryChoices: Vue.ref([]), selectedDeliveryId: Vue.ref(''), chooseDelivery: noop, cards: Vue.ref([]), selectedPending: Vue.ref(null), recoveryAvailable: Vue.ref(false), inspectionStatus: Vue.ref(''), refresh: asyncNoop, readOne: asyncNoop, invalidate: noop, dispose: noop }), typedLong: () => '',
    createControlledImageCapabilityObservationFence: () => ({ capture: () => ({ isCurrent: () => true }), invalidate: noop }), capabilityOffersControlledImageConsent: () => false, loadControlledImageBountyCapability: async () => null,
    useHallTaskLinkedReferenceInputs: () => ({ resolve: async () => ({ state: 'STALE', inputRefs: [] }), invalidate: noop, dispose: noop }), createPointAndStartIntentStore: () => ({ read: () => ({ state: 'ABSENT' }) }), pointAndStartRecoveryLane: () => 'NONE', providerConsentAcknowledgement: {},
    createNativeCapabilityObservationFence: () => ({ capture: () => ({ identityScope: '', authorizationGeneration: 0, isCurrent: () => true }), invalidate: noop }), loadNativeBountyCapability: async () => null, capabilityAllowsNewStart: () => false, capabilityAllowsOriginalReplay: () => false, pointAndStartIntentReadLane: () => 'ABSENT',
    useHallPointAndStartControlledBridge: () => ({ state: Vue.ref({ intent: null, status: 'IDLE' }), busy: Vue.ref(false), selectContext: () => false, start: async () => false, checkOriginal: async () => false, resumeOriginal: async () => false, dispose: noop, invalidate: noop }),
    useHallPointAndStart: () => ({ state: Vue.ref({ intent: null, status: 'IDLE' }), busy: Vue.ref(false), start: async () => false, checkOriginal: async () => false, resumeOriginal: async () => false, observeOriginal: asyncNoop, stopObservation: noop, dispose: noop }),
    useTaskWorkspace: () => null, createDisabledTaskWorkspaceBinding: () => ({ selectExplicitActor: noop, clearExplicitActor: noop, dispose: noop }), isTaskWorkspaceBuildEnabled: () => false, useTaskWorkspaceView: () => ({ subject: Vue.ref(null), workspace: Vue.ref(null), connectionState: scalar, error: Vue.ref(null), retry: noop }), useTaskWorkspaceBinding: () => ({ selectExplicitActor: noop, clearExplicitActor: noop }),
    portraitName: () => '', portraitRole: () => ({ slug: 'default' }), portraitShortName: () => '', portraitStyle: () => ({}), roleClass: () => '',
    HallCompletedRecords: Vue.defineComponent({ name: 'HallCompletedRecords', props: ['taskId', 'identityKey', 'taskVersion', 'title', 'context'], setup: () => () => Vue.h('section', { class: 'completed-records-probe' }) }),
    BountyAcceptancePanel: Vue.defineComponent({ name: 'BountyAcceptancePanel', props: ['taskId', 'identityKey', 'taskVersion', 'conversationId'],
      emits: ['review-delivery', 'continue-modification'], setup: (_props, { slots }) => () => Vue.h('section', { class: 'acceptance-probe' }, slots.preview?.()) }),
    FormalTaskDeliveryPanel: Vue.defineComponent({ name: 'FormalTaskDeliveryPanel', props: ['taskId', 'identityFingerprint', 'focusDeliveryId', 'executionContext', 'selectedAgentId'], setup: () => () => Vue.h('section', { class: 'formal-delivery-probe' }) }),
    HallDraftEditor: EmptyPanel, HallOverview: EmptyPanel, PersonalWorkspace: EmptyPanel,
    HallDeliveryReviewDialog: EmptyPanel, HallPortraitHome, HallStage, HallVoiceHud: EmptyPanel, HallMinePage: EmptyPanel, LibraryPanel, AgentPanel: EmptyPanel, ArtifactOutcomePanel: EmptyPanel, ArtifactTransferPanel: EmptyPanel, BountyDiscussionPanel: EmptyPanel, BountyPanel: actualBountyPanel || EmptyPanel, TaskWorkspacePanel: EmptyPanel, PersonaCatalogPanel: EmptyPanel, PrivateDiscussionPanel: EmptyPanel, PublicDiscussionPanel: EmptyPanel, SelectedAgentCard: EmptyPanel
  }
}

describe('JuyiHall restored-identity initialization', () => {
  it('replaces the route with /profile without authorization or Hall loads when logout is pending at mount', async () => {
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const replacements = []
    const authCalls = []
    const mocks = createActualHallMocks({
      mode: Vue.ref('portrait-command'), mounts: { library: 0, archive: 0 }, counters,
      navigation: { router: { replace: async path => { replacements.push(path) } } }
    })
    mocks.useApiStore = () => ({
      token: async () => { authCalls.push('token'); return 'retained-token' },
      getUserInfo: async () => { authCalls.push('getUserInfo') }
    })
    const previous = window.localStorage.getItem(BROWSER_SESSION_KEY)
    let wrapper
    try {
      window.localStorage.setItem(BROWSER_SESSION_KEY, `pending:${randomUUID()}`)
      wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
      await flushPromises()
      expect(replacements).to.deep.equal(['/profile'])
      expect(authCalls).to.deep.equal([])
      expect(counters.loads).to.deep.equal({ agents: 0, tasks: 0, messages: 0 })
      expect(wrapper.emitted('onboarding-auth-ready')).to.equal(undefined)
    } finally {
      if (previous === null) window.localStorage.removeItem(BROWSER_SESSION_KEY)
      else window.localStorage.setItem(BROWSER_SESSION_KEY, previous)
      wrapper?.unmount()
    }
  })

  it('does not activate Hall loaders after the profile request has initiated reauthentication for 401', async () => {
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode: Vue.ref('portrait-command'), mounts: { library: 0, archive: 0 }, counters })
    mocks.useGlobalStore = () => Vue.reactive({
      user: {}, getUserId: 5, getOpenid: '',
      setTitle: () => {}, setShowBack: () => {}, setShowAppBar: () => {}, setShowMore: () => {}
    })
    mocks.useApiStore = () => Vue.reactive({
      authorizationGeneration: 0, oauthClientId: 'client-a',
      token: async () => 'retained-token',
      getUserInfo: async () => { throw Object.assign(new Error('Unauthorized'), { status: 401 }) }
    })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      expect(counters.loads.agents).to.equal(0)
      expect(counters.loads.tasks).to.equal(0)
      expect(wrapper.emitted('onboarding-auth-ready')).to.equal(undefined)
    } finally { wrapper.unmount() }
  })

  it('hydrates a retained token despite a cached local ID and restores the exact tenant-zero scope before Hall data loads', async () => {
    const mode = Vue.ref('portrait-command')
    const order = []
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode, mounts: { library: 0, archive: 0 }, counters })
    const originalUseHallData = mocks.useHallData
    const globalStore = Vue.reactive({
      user: {}, getUserId: 5, getOpenid: '',
      setTitle: () => {}, setShowBack: () => {}, setShowAppBar: () => {}, setShowMore: () => {}
    })
    const apiStore = Vue.reactive({
      authorizationGeneration: 0, oauthClientId: 'client-a',
      token: async () => 'retained-bearer-token',
      getUserInfo: async () => {
        order.push('profile')
        globalStore.user = { id: 5, tenantId: '0', displayName: '已验证账号' }
      }
    })
    mocks.useGlobalStore = () => globalStore
    mocks.useApiStore = () => apiStore
    mocks.useHallData = bindings => {
      const data = originalUseHallData(bindings)
      const loadAgents = data.loadAgents
      const loadTasks = data.loadTasks
      data.loadAgents = async () => { order.push('agents'); return loadAgents() }
      data.loadTasks = async () => { order.push('tasks'); return loadTasks() }
      return data
    }
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      await flushPromises()
      expect(order[0]).to.equal('profile')
      expect(order).to.include('agents')
      expect(state.hallIdentityScope).to.equal('0\u0000client-a\u00005')
      expect(state.accountDisplayName).to.equal('已验证账号')
      expect(state.accountDisplayName).not.to.equal('5')
    } finally {
      wrapper.unmount()
    }
  })

  it('does not start Hall loaders after logout or account switch while profile hydration is pending', async () => {
    const mode = Vue.ref('portrait-command')
    const hydration = deferred()
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode, mounts: { library: 0, archive: 0 }, counters })
    const globalStore = Vue.reactive({
      user: {}, getUserId: 5, getOpenid: '',
      setTitle: () => {}, setShowBack: () => {}, setShowAppBar: () => {}, setShowMore: () => {}
    })
    const apiStore = Vue.reactive({
      authorizationGeneration: 7, oauthClientId: 'client-a',
      token: async () => 'retained-bearer-token',
      getUserInfo: async () => hydration.promise
    })
    mocks.useGlobalStore = () => globalStore
    mocks.useApiStore = () => apiStore
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      apiStore.authorizationGeneration = 8
      hydration.resolve({ id: 5, tenantId: '0' })
      await flushPromises()
      expect(counters.loads.agents).to.equal(0)
      expect(counters.loads.tasks).to.equal(0)
      expect(wrapper.vm.$.setupState.hallIdentityScope).to.equal('')
    } finally {
      wrapper.unmount()
    }
  })
})

describe('lightweight workbench real panel navigation', () => {
  for (const mobile of [true, false]) {
    it(`keeps real ${mobile ? 'mobile' : 'desktop'} navigation visible but inert during onboarding`, async () => {
      const home = Vue.ref('overview')
      const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
      const mocks = createActualHallMocks({ mode: Vue.ref(mobile ? 'portrait-command' : 'landscape-map'), mounts: { library: 0, archive: 0 }, counters })
      mocks.useHallHomeMode = () => ({ homeMode: home, isOverviewHome: Vue.computed(() => home.value === 'overview'), setHomeMode: mode => { home.value = mode } })
      const experience = mocks.useHallExperienceMode
      mocks.useHallExperienceMode = () => ({ ...experience(), isMobileCoarse: Vue.ref(mobile) })
      const wrapper = mount(loadActualJuyiHall(mocks), { props: { onboardingVisible: true }, attachTo: document.body, global: { stubs } })
      try {
        await flushPromises()
        expect(wrapper.vm.$.setupState.showWorkbenchDock).to.equal(true)
        expect(wrapper.find('.workbench-mobile-nav').attributes('style') || '').not.to.include('display: none')
        expect(wrapper.classes()).to.include('has-workbench-dock')
        expect(wrapper.find('.workbench-mobile-nav').attributes('inert')).to.equal('')
        expect(wrapper.find('.hall-workbench-sidebar').attributes('inert')).to.equal('')
        await wrapper.setProps({ onboardingVisible: false })
        await Vue.nextTick()
        expect(wrapper.vm.$.setupState.showWorkbenchDock).to.equal(true)
        expect(wrapper.find('.workbench-mobile-nav').attributes('style') || '').not.to.include('display: none')
        expect(wrapper.find('.workbench-mobile-nav').attributes('inert')).to.equal(undefined)
        expect(wrapper.find('.hall-workbench-sidebar').attributes('inert')).to.equal(undefined)
      } finally { wrapper.unmount() }
    })
  }
  it('keeps overview request drafting root-owned while task drafting remains a nested return', async () => {
    const home = Vue.ref('overview')
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode: Vue.ref('portrait-command'), mounts: { library: 0, archive: 0 }, counters })
    mocks.useHallHomeMode = () => ({ homeMode: home, isOverviewHome: Vue.computed(() => home.value === 'overview'), setHomeMode: mode => { home.value = mode } })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      state.openPrivateDraft()
      await Vue.nextTick()
      expect(state.panelFrames).to.deep.equal(['draft'])
      expect(state.panelReturnPanel).to.equal('')
      expect(state.navigationPresentation.returnOwner).to.equal('none')
      expect(state.navigationPresentation.showRootReturn).to.equal(true)
      expect(state.navigationPresentation.showHallReturn).to.equal(true)
      expect(state.navigationPresentation.showHallClose).to.equal(false)
      const rootOverlay = wrapper.find('.panel-overlay').element
      expect(wrapper.find('.panel-return').attributes('aria-label')).to.equal('返回聚义')
      await wrapper.find('.panel-return').trigger('click')
      expect(state.activePanel).to.equal('')
      await state.handlePanelAfterLeave(rootOverlay)
      await Vue.nextTick()

      state.openPanel('tasks', { root: true })
      await Vue.nextTick()
      state.openPrivateDraft()
      await Vue.nextTick()
      expect(state.panelFrames).to.deep.equal(['tasks', 'draft'])
      expect(state.panelReturnPanel).to.equal('tasks')
      expect(state.navigationPresentation.returnOwner).to.equal('hall')
      expect(state.returnPanel()).to.equal(true)
      await Vue.nextTick()
      expect(state.renderedPanel).to.equal('tasks')
    } finally { wrapper.unmount() }
  })

  it('keeps the expanded mobile menu within the header and bottom dock on short screens', () => {
    // jsdom does not lay out CSS: assert the responsive constraints here and
    // separately verify actual bounding boxes in a browser fixture.
    const source = readFileSync(new URL('../src/components/world/JuyiHall.vue', import.meta.url), 'utf8')
    const style = parse(source).descriptor.styles.at(-1).content
    const rule = style.match(/\.home-overview \.workbench-more-menu \{([^}]+)\}/)?.[1]
    expect(rule).to.include('box-sizing: border-box')
    expect(rule).to.include('width: min(330px, calc(100% - 30px))')
    expect(style).to.include('The absolute containing block is .juyi-page')
    expect(rule).to.include('top: 64px')
    expect(rule).to.include('max-height: calc(100% - 64px - var(--hall-content-bottom-inset))')
    expect(rule).to.include('overflow-y: auto')
    const short = style.match(/@media \(max-height: 560px\) \{([\s\S]+?)\n\}/)?.[1]
    expect(short).to.include('.home-overview .workbench-more-menu { top: 58px; max-height: calc(100% - 58px - var(--hall-content-bottom-inset)); }')
  })

  it('targets page-level workbench tabs without changing detail or map tabs', () => {
    const source = readFileSync(new URL('../src/components/world/JuyiHall.vue', import.meta.url), 'utf8')
    const style = parse(source).descriptor.styles.at(-1).content
    expect(style).to.include(':deep(.overview-tabs)')
    expect(style).to.include(':deep(.library-tabs)')
    expect(style).to.include(':deep(.overview-tabs button[aria-pressed=\"true\"])')
    expect(style).to.include(':deep(.library-tabs button.active)')
    expect(style).to.not.include(':deep(.hall-tabs)')
    expect(style).to.not.include(':deep(.case-tabs)')
    expect(style).to.include('.juyi-page.is-keyboard-active { --hall-dock-reserve: 0px; }')
    expect(style).to.include('--hall-content-bottom-inset: calc(var(--hall-safe-bottom) + var(--hall-dock-reserve));')
  })

  it('keeps tiny reflow navigation named and lets short chat windows scroll to the composer', () => {
    const source = readFileSync(new URL('../src/components/world/JuyiHall.vue', import.meta.url), 'utf8')
    const style = parse(source).descriptor.styles.at(-1).content
    expect(source).to.include(':data-workbench-tab="tab.panel" :aria-label="tab.label"')
    const narrow = style.match(/@media \(max-width: 240px\) \{([\s\S]+?)\n\}/)?.[1]
    expect(narrow).to.include('.workbench-mobile-nav button:not(:last-child) span { display: none; }')
    expect(narrow).to.include(':deep(.panel-toolbar) { overflow-x: auto;')
    const veryNarrow = style.match(/@media \(max-width: 180px\) \{([\s\S]+?)\n\}/)?.[1]
    expect(veryNarrow).to.include(':deep(.hall-messages) { padding: 4px 8px; }')
    const short = style.match(/@media \(max-height: 260px\) and \(max-width: 760px\) \{([\s\S]+?)\n\}/)?.[1]
    expect(short).to.include('> .floating-panel { overflow-y: auto;')
    expect(short).to.include(':deep(.chat-panel) { flex: 0 0 auto; height: auto;')
  })

  it('repairs legacy UTF-8 mojibake in the Hall account label', async () => {
    const home = Vue.ref('overview')
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode: Vue.ref('landscape-map'), mounts: { library: 0, archive: 0 }, counters })
    mocks.useHallHomeMode = () => ({ homeMode: home, isOverviewHome: Vue.computed(() => home.value === 'overview'), setHomeMode: value => { home.value = value } })
    const oldGlobal = mocks.useGlobalStore
    mocks.useGlobalStore = () => ({ ...oldGlobal(), user: { id: 'owner-a', nickname: 'ä½ å¥½' } })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      expect(wrapper.find('.workbench-sidebar-account > span').text()).to.include('你好')
      expect(wrapper.find('.workbench-sidebar-account').text()).not.to.include('ä½')
    } finally { wrapper.unmount() }
  })

  it('returns focus to the persistent more trigger when its menu item unmounts on first open', async () => {
    const home = Vue.ref('overview')
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode: Vue.ref('portrait-command'), mounts: { library: 0, archive: 0 }, counters })
    mocks.useHallHomeMode = () => ({ homeMode: home, isOverviewHome: Vue.computed(() => home.value === 'overview'), setHomeMode: mode => { home.value = mode } })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const trigger = wrapper.find('.hall-header-tools .workbench-mobile-more')
      trigger.element.style.display = 'inline-flex' // emulate narrow viewport in jsdom
      trigger.element.focus()
      await trigger.trigger('click')
      await Vue.nextTick()
      const menuButtons = wrapper.findAll('.workbench-more-menu button')
      for (const [label, icon] of [['办事', 'home-outline'], ['事项', 'format-list-checkbox'],
        ['资料', 'file-document-outline'], ['我的', 'account-circle-outline'], ['厅中实景', 'map-marker-outline']]) {
        expect(menuButtons.find(button => button.text() === label)?.find('i').attributes('name')).to.equal(icon)
      }
      expect(wrapper.find('.hall-header-tools .workbench-message-action').attributes('aria-label')).to.equal('查看消息')
      expect(wrapper.find('.hall-header-tools .workbench-account-action i').attributes('name')).to.equal('account-circle-outline')
      const menuItem = menuButtons.find(button => button.text() === '资料')
      expect(menuItem).to.exist
      // Simulate mobile WebKit, where tapping a button need not focus it.
      trigger.element.focus()
      await menuItem.trigger('click')
      await Vue.nextTick()
      expect(wrapper.find('.workbench-more-menu').exists()).to.equal(false)
      expect(wrapper.vm.$.setupState.panelFrames).to.deep.equal(['treasure'])
      const overlay = wrapper.find('.panel-overlay').element
      wrapper.vm.$.setupState.closePanel()
      await wrapper.vm.$.setupState.handlePanelAfterLeave(overlay)
      await Vue.nextTick()
      expect(document.activeElement).to.equal(trigger.element)
    } finally { wrapper.unmount() }
  })

  for (const mode of ['portrait-command', 'landscape-map']) {
    for (const [target, label] of [['library', '典籍阁'], ['agents', '好汉名册'], ['messages', '待办提醒']]) {
      it(`keeps Mine source, scroll and focus through ${target} in ${mode}`, async () => {
        const home = Vue.ref('overview')
        const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
        const mocks = createActualHallMocks({ mode: Vue.ref(mode), mounts: { library: 0, archive: 0 }, counters })
        mocks.useHallHomeMode = () => ({ homeMode: home, isOverviewHome: Vue.computed(() => home.value === 'overview'), setHomeMode: value => { home.value = value } })
        mocks.HallMinePage = loadSfc('../src/components/juyiting/HallMinePage.vue')
        const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
        try {
          await flushPromises()
          await wrapper.find('.hall-workbench-sidebar [data-workbench-tab="mine"]').trigger('click')
          await Vue.nextTick()
          const state = wrapper.vm.$.setupState
          const source = wrapper.findAll('.mine-grid button').find(button => button.text().includes(label))
          state.panelRef.scrollTop = 137
          source.element.focus()
          await source.trigger('click'); await Vue.nextTick()
          expect(state.panelFrames).to.deep.equal(['mine', target])
          expect(wrapper.find('.hall-workbench-sidebar [data-workbench-tab="mine"]').attributes('aria-current')).to.equal('page')
          expect(state.panelReturnPanel).to.equal('mine')
          await wrapper.find('.panel-return').trigger('click'); await Vue.nextTick()
          expect(state.panelFrames).to.deep.equal(['mine'])
          expect(state.panelRef.scrollTop).to.equal(137)
          expect(document.activeElement).to.equal(source.element)
          expect(wrapper.findAll('.panel-overlay')).to.have.length(1)
        } finally { wrapper.unmount() }
      })
    }
  }

  it('treats header utilities as root pages and returns focus to the latest visible workbench tab', async () => {
    const home = Vue.ref('overview')
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode: Vue.ref('portrait-command'), mounts: { library: 0, archive: 0 }, counters })
    mocks.useHallHomeMode = () => ({ homeMode: home, isOverviewHome: Vue.computed(() => home.value === 'overview'), setHomeMode: mode => { home.value = mode } })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const mineTab = wrapper.find('.hall-workbench-sidebar [data-workbench-tab="mine"]')
      mineTab.element.focus(); await mineTab.trigger('click'); await Vue.nextTick()
      const taskTab = wrapper.find('.hall-workbench-sidebar [data-workbench-tab="tasks"]')
      taskTab.element.focus(); await taskTab.trigger('click'); await Vue.nextTick()
      expect(wrapper.vm.$.setupState.panelFrames).to.deep.equal(['tasks'])
      expect(wrapper.find('.workbench-breadcrumb strong').text()).to.equal('事项')
      expect(wrapper.find('.panel-title').exists()).to.equal(false)
      expect(wrapper.find('.floating-panel').attributes('role')).to.equal('region')
      expect(wrapper.find('.floating-panel').attributes('aria-label')).to.equal('事项')
      expect(document.activeElement).to.equal(wrapper.find('.floating-panel').element)
      expect(wrapper.find('.task-search input').exists()).to.equal(false) // this harness stubs the task surface
      expect(wrapper.find('.workbench-sidebar-account').attributes('aria-label')).to.equal('个人中心')
      let overlay = wrapper.find('.panel-overlay').element
      wrapper.vm.$.setupState.closePanel(); await wrapper.vm.$.setupState.handlePanelAfterLeave(overlay)
      await Vue.nextTick()
      expect(document.activeElement).to.equal(taskTab.element)
      await wrapper.find('.hall-header-tools [aria-label="查看消息"]').trigger('click'); await Vue.nextTick()
      expect(wrapper.vm.$.setupState.panelFrames).to.deep.equal(['messages'])
      expect(wrapper.find('.panel-return').attributes('aria-label')).to.equal('返回聚义')
      expect(wrapper.find('.panel-return').attributes('aria-label')).to.equal('返回聚义')
      expect(wrapper.find('.panel-close').exists()).to.equal(false)
      await wrapper.find('.hall-header-tools > button:first-child').trigger('click'); await Vue.nextTick()
      expect(wrapper.vm.$.setupState.panelFrames).to.deep.equal(['agents'])
      await wrapper.find('.hall-header-tools [aria-label="查看消息"]').trigger('click'); await Vue.nextTick()
      expect(wrapper.vm.$.setupState.panelFrames).to.deep.equal(['messages'])
    } finally { wrapper.unmount() }
  })

  it('shows a Hall-owned return for explicit historical delivery over an already-open primary task detail', async () => {
    const home = Vue.ref('overview')
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({
      mode: Vue.ref('portrait-command'),
      mounts: { library: 0, archive: 0 },
      counters,
      actualBountyPanel: BountyPanel
    })
    mocks.useHallHomeMode = () => ({
      homeMode: home,
      isOverviewHome: Vue.computed(() => home.value === 'overview'),
      setHomeMode: value => { home.value = value }
    })
    const oldGlobal = mocks.useGlobalStore
    mocks.useGlobalStore = () => ({ ...oldGlobal(), user: { id: 'owner-a', tenantId: 'tenant-a' } })
    mocks.useApiStore = () => ({ oauthClientId: 'client-a', authorizationGeneration: 1, token: async () => {} })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      const task = { id: 'task-formal-overlap', title: '保留榜文详情', status: 'assigned' }
      await state.openOverviewTask(task, {
        code: 'FORMAL_DELIVERY_SUBMITTED', deliveryId: 'delivery-overlap', taskVersion: '2'
      })
      await Vue.nextTick()

      expect(wrapper.find('.bounty-modal').exists()).to.equal(true)
      expect(wrapper.find('.acceptance-probe').exists()).to.equal(false)
      state.openFormalResults(task)
      await Vue.nextTick()
      expect(wrapper.find('.acceptance-probe').exists()).to.equal(true)
      expect(wrapper.find('.floating-panel').attributes('role')).to.equal('region')
      expect(wrapper.find('.panel-title').exists()).to.equal(true)
      expect(wrapper.find('.panel-return').attributes('aria-label')).to.equal('返回上一层')
      expect(wrapper.find('.panel-close').exists()).to.equal(false)

      await wrapper.find('.panel-return').trigger('click')
      await Vue.nextTick()
      expect(wrapper.find('.acceptance-probe').exists()).to.equal(false)
      expect(wrapper.find('.bounty-modal').text()).to.include('保留榜文详情')
      expect(state.panelFrames).to.deep.equal(['tasks'])
    } finally { wrapper.unmount() }
  })

  it('reuses the Stage, exposes the four primary mobile pages, and restores map on exit', async () => {
    foregroundHall()
    const mode = Vue.ref('portrait-command')
    const home = Vue.ref('overview')
    const mounts = { library: 0, archive: 0 }
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode, mounts, counters })
    mocks.useHallHomeMode = () => ({ homeMode: home, isOverviewHome: Vue.computed(() => home.value === 'overview'), setHomeMode: value => { home.value = value } })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      expect(wrapper.find('.hall-board').exists()).to.equal(false) // lazy Stage has never been entered
      expect(wrapper.find('.hall-workbench-sidebar').exists()).to.equal(true)
      expect(wrapper.findAll('.workbench-mobile-nav [data-workbench-tab]').map(tab => tab.attributes('data-workbench-tab'))).to.deep.equal(['overview', 'tasks', 'treasure', 'mine'])
      await wrapper.find('.workbench-mobile-nav [data-workbench-tab="mine"]').trigger('click')
      await Vue.nextTick()
      expect(wrapper.find('.panel-mine').exists()).to.equal(true)
      expect(wrapper.find('.floating-panel').attributes('aria-modal')).to.equal(undefined)
      expect(wrapper.find('.floating-panel').attributes('role')).to.equal('region')
      expect(wrapper.find('.floating-panel').attributes('aria-label')).to.equal('我的')
      expect(wrapper.find('.hall-app-header').attributes('inert')).to.equal(undefined)
      expect(wrapper.find('.hall-workbench-sidebar').attributes('inert')).to.equal(undefined)
      await wrapper.find('.workbench-mobile-nav [data-workbench-tab="tasks"]').trigger('click')
      await Vue.nextTick()
      expect(wrapper.find('.panel-tasks').exists()).to.equal(true)
      expect(state.panelFrames).to.deep.equal(['tasks'])
      await wrapper.find('.workbench-map-entry').trigger('click')
      mode.value = 'landscape-map'
      await waitForStageReady()
      const stage = wrapper.find('.hall-board').element
      expect(home.value).to.equal('map')
      expect(state.activePanel).to.equal('')
      expect(wrapper.find('.hall-board').element).to.equal(stage)
      home.value = 'overview'; await Vue.nextTick()
      await wrapper.find('.workbench-mobile-nav [data-workbench-tab="mine"]').trigger('click')
      await Vue.nextTick()
      expect(wrapper.find('.hall-board').element).to.equal(stage)
    } finally { wrapper.unmount() }
  })
})

describe('O04 actual-mounted JuyiHall panel identity', () => {
  it('continues an external task via actual page handler without owner roster authority, retaining private-chat guard', async () => {
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode: Vue.ref('portrait-command'), mounts: { library: 0, archive: 0 }, counters })
    mocks.useHallChatContext = useHallChatContext
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      const target = { agentId: 'other-owner-agent', displayName: '他人承办', providerDisplayName: null, isMine: false, availability: 'offline' }
      const task = { id: 'external-task', taskVersion: '1', status: 'assigned', assignedAgentId: target.agentId, assignedTarget: target }
      expect(state.canStartAgentConversation(target)).to.equal(false)
      expect(state.handleStartAgentConversation(target)).to.equal(false)
      expect(state.discussTask(task, { ...target, agentId: 'forged' })).to.equal(false)
      expect(state.discussTask(task, target)).to.equal(true)
      expect(state.chatContext.targetAgentIds).to.deep.equal([target.agentId])
      expect(state.discussTask({ ...task, status: 'cancelled' }, target)).to.equal(false)
      expect(state.canStartAgentConversation(target)).to.equal(false)
    } finally { wrapper.unmount() }
  })

  it('adopts external assignedTarget absent from the owner roster across real watchers but fences later target edits', async () => {
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode: Vue.ref('portrait-command'), mounts: { library: 0, archive: 0 }, counters })
    mocks.useHallChatContext = useHallChatContext
    const originalConversation = mocks.useHallConversation
    const adopted = []
    mocks.useHallConversation = (...args) => ({ ...originalConversation(...args), adoptBountyBootstrap: async reference => { adopted.push(reference); return true } })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      const task = { id: 'task-o04', title: 'original', taskVersion: '1', requirementRevision: '1', status: 'assigned', assignedAgentId: 'external-agent',
        assignedTarget: { agentId: 'external-agent', displayName: '他人承办', providerDisplayName: null, isMine: false, availability: 'offline' } }
      const reference = { taskId: task.id, targetAgentId: 'external-agent' }
      const generation = state.pointAndStartContextGeneration
      const isCurrent = () => state.pointAndStartContextGeneration === generation
      expect(await state.attachAdmittedPointAndStart({ task, targetAgentId: 'external-agent', reference, isCurrent })).to.equal(true)
      expect(adopted).to.deep.equal([reference])
      expect(state.selectedAgent).to.equal(null)
      expect(isCurrent()).to.equal(true)
      state.selectedAgent = { agentId: 'different-agent' }
      expect(isCurrent()).to.equal(false)
      expect(await state.attachAdmittedPointAndStart({ task, targetAgentId: 'external-agent', reference, isCurrent })).to.equal(false)
      expect(adopted).to.have.length(1)
    } finally { wrapper.unmount() }
  })

  for (const modeName of ['landscape-map', 'portrait-command']) {
    for (const detailOpen of [false, true]) it(`starts private chat from agent ${detailOpen ? 'detail' : 'list'} and returns to mine in ${modeName}`, async () => {
      const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
      const mocks = createActualHallMocks({ mode: Vue.ref(modeName), mounts: { library: 0, archive: 0 }, counters })
      const agent = { agentId: 'agent-private-entry', name: '花荣', boundToMe: true, canOperate: true, systemAgent: false }
      const baseData = mocks.useHallData
      mocks.useHallData = args => {
        const data = baseData(args)
        data.operableRosterAgents.value = [agent]
        data.agents.value = [agent]
        return data
      }
      mocks.useHallChatContext = useHallChatContext
      mocks.AgentPanel = Vue.defineComponent({ emits: ['start-conversation'], setup: (_props, { expose, emit }) => {
        expose({ canGoBack: Vue.ref(detailOpen) })
        return () => Vue.h('button', { class: 'private-entry-probe', onClick: () => emit('start-conversation', agent) }, '与这位好汉密议')
      } })
      const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
      try {
        await flushPromises()
        const state = wrapper.vm.$.setupState
        state.openPanel('mine')
        state.openPanel('agents')
        await flushPromises()
        expect(state.panelDepth).to.equal(detailOpen ? 3 : 2)
        expect(state.handleStartAgentConversation({ agentId: 'foreign-agent' })).to.equal(false)
        expect(state.panelFrames).to.deep.equal(['mine', 'agents'])
        await wrapper.find('.private-entry-probe').trigger('click')
        await Vue.nextTick()
        expect(state.activePanel).to.equal('chat')
        expect(state.panelFrames).to.deep.equal(['mine', 'chat'])
        expect(state.panelDepth).to.equal(2)
        expect(state.chatContext.mode).to.equal('private')
        expect(state.chatContext.targetAgentId).to.equal(agent.agentId)
        state.returnPanel()
        await Vue.nextTick()
        expect(state.panelFrames).to.deep.equal(['mine'])
      } finally { wrapper.unmount() }
    })
  }

  for (const modeName of ['landscape-map', 'portrait-command']) it(`consumes admitted agent selection and returns to saved task in ${modeName}`, async () => {
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode: Vue.ref(modeName), mounts: { library: 0, archive: 0 }, counters, actualBountyPanel: BountyPanel })
    mocks.AgentPanel = Vue.defineComponent({ setup: (_props, { expose }) => {
      expose({ canGoBack: Vue.ref(true) })
      return () => Vue.h('section', 'agent detail')
    } })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      const task = { id: 'task-navigation', title: '保存后的原事项', status: 'open' }
      state.openPanel('formalDraft')
      await state.openPendingTaskDetail(task)
      await Vue.nextTick()
      expect(state.panelFrames).to.deep.equal(['tasks'])
      expect(wrapper.find('.bounty-panel').exists()).to.equal(true)
      expect(wrapper.find('.bounty-panel').text()).to.include('待承办')
      expect(state.panelDepth).to.equal(2)
      expect(state.openPanel('agents')).to.equal(true)
      await Vue.nextTick()
      expect(state.openPanel('chat')).to.equal(false)
      expect(state.openPanel('chat', { consumeAgentSelection: true })).to.equal(true)
      await Vue.nextTick()
      expect(state.panelFrames).to.deep.equal(['tasks', 'chat'])
      expect(state.panelDepth).to.equal(3)
      expect(state.openPanel('library')).to.equal(false)
      state.returnPanel()
      await Vue.nextTick()
      expect(state.panelFrames).to.deep.equal(['tasks'])
      expect(wrapper.find('.bounty-modal').text()).to.include('保存后的原事项')
    } finally { wrapper.unmount() }
  })

  it('restores landscape immersion, removes portrait map controls, and preserves open panels when rotating', async () => {
    const mode = Vue.ref('portrait-command')
    const home = Vue.ref('map')
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode, mounts: { library: 0, archive: 0 }, counters })
    mocks.useHallHomeMode = () => ({ homeMode: home, isOverviewHome: Vue.computed(() => home.value === 'overview'), setHomeMode: value => { home.value = value } })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      expect(wrapper.find('.hall-app-header').element.style.display).not.to.equal('none')
      expect(wrapper.find('[aria-label="方向控制"]').exists()).to.equal(false)
      expect(wrapper.find('[aria-label="放大地图"]').exists()).to.equal(false)
      expect(wrapper.find('[aria-label="缩小地图"]').exists()).to.equal(false)
      expect(wrapper.findAll('.hall-scene-tools button').some(b => b.text() === '全景')).to.equal(false)
      state.openPanel('library')
      await Vue.nextTick()
      expect(wrapper.find('.panel-orientation').exists()).to.equal(false)
      const panel = wrapper.find('.floating-panel').element
      mode.value = 'landscape-map'
      await Vue.nextTick()
      expect(state.isImmersiveMap).to.equal(true)
      expect(wrapper.find('.hall-app-header').element.style.display).to.equal('none')
      expect(wrapper.find('.hall-mode-toolbar').element.style.display).to.equal('none')
      expect(wrapper.find('.hall-map-actions').exists()).to.equal(false)
      expect(wrapper.find('.floating-panel').element).to.equal(panel)
      expect(wrapper.find('.panel-orientation').exists()).to.equal(false)
      home.value = 'overview'
      await Vue.nextTick()
      expect(state.isImmersiveMap).to.equal(false)
      expect(wrapper.find('.hall-app-header').element.style.display).not.to.equal('none')
      mode.value = 'portrait-command'
      await Vue.nextTick()
      expect(wrapper.find('.panel-orientation').exists()).to.equal(false)
      expect(wrapper.find('.floating-panel').element).to.equal(panel)
    } finally { wrapper.unmount() }
  })

  it('W05 routes a formal review hint to task detail and keeps explicit history separate, never a private mark', async () => {
    const mode = Vue.ref('portrait-command')
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode, mounts: { library: 0, archive: 0 }, counters, actualBountyPanel: BountyPanel })
    const oldGlobal = mocks.useGlobalStore
    mocks.useGlobalStore = () => ({ ...oldGlobal(), user: { id: 'owner-a', tenantId: 'tenant-a' } })
    mocks.useApiStore = () => ({ oauthClientId: 'client-a', authorizationGeneration: 1, token: async () => {} })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      await state.openOverviewTask({ id: 'task-a', title: '待验收的正式事项', status: 'assigned' }, {
        code: 'FORMAL_DELIVERY_SUBMITTED', deliveryId: 'delivery-exact', workItemId: 'work-a', deliveryVersion: '0', taskVersion: '9007199254740993'
      })
      await Vue.nextTick()
      expect(wrapper.findComponent({ name: 'BountyAcceptancePanel' }).exists()).to.equal(false)
      expect(state.formalTaskRef).to.equal(null)
      expect(state.taskReviewRef.deliveryId).to.equal('delivery-exact')
      expect(state.taskReviewRef.taskVersion).to.equal('9007199254740993')
      expect(wrapper.findComponent(BountyPanel).attributes('inert')).to.equal(undefined)
      expect(wrapper.find('.bounty-modal').text()).to.include('待验收的正式事项')
      // The duplicate acceptance CTA is gone; read-only history keeps its original route.
      await state.openOverviewTask({ id: 'task-a', title: '已完成事项', status: 'completed' })
      await Vue.nextTick()
      expect(wrapper.find('.bounty-modal').text()).to.include('不能继续修改或重复验收')
      expect(wrapper.find('.bounty-modal').text()).not.to.include('补充要求、查看结果和提出修改')
      expect(wrapper.findAll('button').some(button => button.text() === '查看议事记录')).to.equal(true)
      await wrapper.findAll('button').find(button => button.text() === '查看成果与验收记录').trigger('click')
      expect(wrapper.findComponent({ name: 'HallCompletedRecords' }).props('taskId')).to.equal('task-a')
      expect(wrapper.findComponent({ name: 'BountyAcceptancePanel' }).exists()).to.equal(false)
      expect(wrapper.text()).to.include('成果与验收记录')
      expect(wrapper.find('.hall-private-mark').exists()).to.equal(false)
      state.closePanel()
      state.openPanel('tasks')
      await Vue.nextTick()
      expect(wrapper.find('.acceptance-probe').exists()).to.equal(false)
    } finally { wrapper.unmount() }
  })

  for (const modeName of ['landscape-map', 'portrait-command']) {
    for (const multimedia of [true, false]) it(`opens standalone requirement page from ${modeName} header (multimedia=${multimedia}) and restores tasks`, async () => {
      const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
      const mocks = createActualHallMocks({ mode: Vue.ref(modeName), mounts: { library: 0, archive: 0 }, counters, actualBountyPanel: BountyPanel })
      mocks.env.VITE_JUYITING_MULTIMEDIA_DELIBERATION_V2_UI = multimedia ? 'true' : 'false'
      mocks.isMultimediaDeliberationUiEnabled = () => multimedia
      mocks.useHallHomeMode = () => ({ homeMode: Vue.ref('overview'), isOverviewHome: Vue.ref(true), setHomeMode: () => {} })
      mocks.HallDraftEditor = Vue.defineComponent({
        props: ['initialContext'], emits: ['close'],
        setup: (_props, { emit }) => () => Vue.h('section', { class: 'requirement-page-probe' }, [
          Vue.h('label', '事项名称'), Vue.h('button', { class: 'return-to-tasks', onClick: () => emit('close') }, '返回')
        ])
      })
      const warnings = []
      const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body,
        global: { stubs, config: { warnHandler: message => warnings.push(message) } } })
      try {
        await flushPromises()
        const state = wrapper.vm.$.setupState
        state.openPanel('tasks')
        await Vue.nextTick()
        expect(state.panelDepth).to.equal(0)
        expect(wrapper.get('.floating-panel').attributes('role')).to.equal('region')
        const bounty = wrapper.findComponent(BountyPanel)
        await bounty.find('input[type="search"]').setValue('428')
        const source = bounty.element
        await wrapper.get('.workbench-create-action').trigger('click')
        await Vue.nextTick()
        expect(state.renderedPanel).to.equal('formalDraft')
        expect(state.panelFrames).to.deep.equal(['tasks', 'formalDraft'])
        expect(state.panelDepth).to.equal(1)
        expect(wrapper.get('.floating-panel').attributes('role')).to.equal('dialog')
        expect(wrapper.get('.panel-title').text()).to.include('提出需求')
        expect(wrapper.get('.panel-overlay').classes()).not.to.include('is-workbench-page')
        expect(wrapper.find('.requirement-page-probe').exists()).to.equal(true)
        expect(source.hasAttribute('inert')).to.equal(true)
        expect(wrapper.find('.task-create-form').exists()).to.equal(false)
        expect(bounty.vm.$.exposed.openCreateRequirement).to.equal(undefined)
        expect(bounty.emitted('create-task')).to.equal(undefined)
        await wrapper.get('.return-to-tasks').trigger('click')
        await Vue.nextTick()
        expect(state.renderedPanel).to.equal('tasks')
        expect(wrapper.findComponent(BountyPanel).element).to.equal(source)
        expect(bounty.find('input[type="search"]').element.value).to.equal('428')
        expect(source.hasAttribute('inert')).to.equal(false)
        expect(warnings).to.deep.equal([])
      } finally { wrapper.unmount() }
    })
  }

  it('W05 keeps the formal draft route separate and returns without clearing task search or orientation', async () => {
    const mode = Vue.ref('portrait-command')
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode, mounts: { library: 0, archive: 0 }, counters, actualBountyPanel: BountyPanel })
    mocks.HallDraftEditor = Vue.defineComponent({
      props: ['initialKind', 'selectedAgent', 'identityScope'],
      setup: props => () => Vue.h('section', { class: 'formal-draft-probe' }, props.initialKind)
    })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      state.openPanel('tasks')
      await Vue.nextTick()
      const bounty = wrapper.findComponent(BountyPanel)
      await bounty.find('input[type="search"]').setValue('428')
      const source = bounty.element
      expect(bounty.findAll('button').some(button => button.text() === '起草正式任务')).to.equal(false)
      state.openPanel('formalDraft', { restore: true })
      await Vue.nextTick()
      expect(state.panelFrames).to.deep.equal(['tasks', 'formalDraft'])
      expect(wrapper.find('.formal-draft-probe').text()).to.equal('TASK_CREATE')
      expect(wrapper.findComponent(mocks.HallDraftEditor).props('selectedAgent')).to.equal(undefined)
      expect(source.hasAttribute('inert')).to.equal(true)
      expect(wrapper.find('.panel-orientation').exists()).to.equal(false)
      mode.value = 'landscape-map'
      await Vue.nextTick()
      expect(wrapper.find('.panel-orientation').exists()).to.equal(false)
      state.returnPanel()
      await Vue.nextTick()
      expect(wrapper.findComponent(BountyPanel).element).to.equal(source)
      expect(source.hasAttribute('inert')).to.equal(false)
      expect(bounty.find('input[type="search"]').element.value).to.equal('428')
      expect(state.panelFrames).to.deep.equal(['tasks'])
      expect(bounty.emitted('create-task')).to.equal(undefined)
    } finally { wrapper.unmount() }
  })

  const installQuickForm = async mocks => {
    mocks.useHallHomeMode = () => ({ homeMode: Vue.ref('overview'), isOverviewHome: Vue.ref(true), setHomeMode: () => {} })
    mocks.HallPortraitHome = Vue.defineComponent({ setup: (_, { slots }) => () => Vue.h('main', slots.overview?.()) })
    const overview = await import('../src/composables/juyiting/useHallOverview.js')
    mocks.HallOverview = compile('src/components/juyiting/HallOverview.vue', 'quick-request-owner', {
      '../../composables/juyiting/useHallPageReturn.js': pageReturn,
      '../../constants/juyiting.js': await import('../src/constants/juyiting.js'),
      '@/composables/juyiting/useHallOverview': { ...overview, useHallOverview: options => overview.useHallOverview({ ...options, api: { execute: async () => null } }) },
      './HallMaterialPicker.vue': { template: '<div><slot /></div>' }
    })
    const records = new Map()
    const storage = { getItem: key => records.get(key) ?? null, setItem: (key, value) => records.set(key, value), removeItem: key => records.delete(key) }
    mocks.useHallRequirementCreate = options => useHallRequirementCreate({ ...options, storage, createIdempotencyKey: randomUUID })
    return { storage, records }
  }

  for (const failure of ['refused', 'exception']) {
    it(`settles a saved quick request even if opening its detail fails (${failure})`, async () => {
      const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
      const mocks = createActualHallMocks({ mode: Vue.ref('portrait-command'), mounts: { library: 0, archive: 0 }, counters })
      const globalStore = { ...mocks.useGlobalStore(), user: { tenantId: 'quick-test', id: 'owner' } }
      const apiStore = { oauthClientId: 'client-a', authorizationGeneration: 1, token: async () => 'test-token' }
      mocks.useGlobalStore = () => globalStore
      mocks.useApiStore = () => apiStore
      const { records } = await installQuickForm(mocks)
      let posts = 0, opens = 0
      mocks.agentApi.create = async () => {
        posts++
        return { schemaVersion: 2, operationId: 'op-b', taskId: 'task-b', requirementRevision: '1',
          state: 'COMMITTED', attachments: [], task: { id: 'task-b', status: 'open' } }
      }
      mocks.BountyPanel = { template: '<section />', methods: { openTask () {
        opens++
        if (failure === 'exception') throw new Error('detail unavailable')
        return false
      } } }
      const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
      try {
        await flushPromises()
        const form = wrapper.get('.overview-quick-request')
        await form.get('textarea').setValue('核对通知')
        form.element.requestSubmit()
        await new Promise(resolve => setImmediate(resolve))
        expect([posts, opens, records.size]).to.deep.equal([1, 1, 0])
        expect(wrapper.get('.toast').text()).to.equal('需求已保存，请在事项中查看。')
      } finally { wrapper.unmount() }
    })
  }

  it('rejects stale quick requests before props flush without persisting an intent or posting as the next owner', async () => {
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode: Vue.ref('portrait-command'), mounts: { library: 0, archive: 0 }, counters })
    const globalStore = Vue.reactive({ ...mocks.useGlobalStore(), user: { tenantId: 'quick-test', id: 'owner-a' } })
    const apiStore = Vue.reactive({ oauthClientId: 'client-a', authorizationGeneration: 1, token: async () => 'test-token' })
    mocks.useGlobalStore = () => globalStore
    mocks.useApiStore = () => apiStore
    const posts = [], response = deferred()
    const { storage, records } = await installQuickForm(mocks)
    mocks.agentApi.create = (path, body) => { posts.push({ path, body }); return response.promise }
    mocks.BountyPanel = { template: '<section />', methods: { openTask: () => true } }
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    const draftKey = scope => `cyf:hall:home-draft:${encodeURIComponent(scope)}`
    const scopeA = createHydratedIdentityScope(globalStore.user, apiStore.oauthClientId)
    const scopeB = createHydratedIdentityScope({ ...globalStore.user, id: 'owner-b' }, apiStore.oauthClientId)
    const intentB = createRequirementCreateIntentStore({ storage, scope: scopeB })
    try {
      await flushPromises()
      for (const boundary of ['owner', 'epoch']) {
        const source = wrapper.findComponent(mocks.HallOverview)
        expect(source.props('isOpenCurrent')()).to.equal(true)
        const form = source.get('.overview-quick-request')
        const input = form.get('textarea')
        const text = `切换前的纯文本需求-${boundary}`
        await input.setValue(text)
        const key = draftKey(source.props('identityScope'))
        expect(window.sessionStorage.getItem(key)).to.equal(text)
        const emitted = source.emitted('quick-request')?.length ?? 0
        if (boundary === 'owner') globalStore.user.id = 'owner-b'
        else apiStore.authorizationGeneration++
        // No tick here: the live store is B, but this form still has its previous listeners.
        expect(wrapper.vm.$.setupState.hallIdentityScope).to.equal(scopeB)
        expect(source.props('isOpenCurrent')()).to.equal(false)
        form.element.requestSubmit()
        expect(source.emitted('quick-request')?.length ?? 0).to.equal(emitted)
        // Bypass the child guard to exercise the parent's rendered listener independently.
        source.vm.$emit('quick-request', { request: text, materials: [] })
        input.element.value = '过期输入'
        input.element.dispatchEvent(new window.Event('input', { bubbles: true }))
        expect(window.sessionStorage.getItem(key)).to.equal(text)
        await flushPromises()
        expect(intentB.read().state).to.equal('ABSENT')
        expect(records.size).to.equal(0)
        expect(posts).to.deep.equal([])
        expect(wrapper.get('.overview-quick-request textarea').element.value).to.equal('')
      }
      const form = wrapper.get('.overview-quick-request')
      await form.get('textarea').setValue('当前身份的新需求')
      form.element.requestSubmit()
      expect(posts).to.have.length(1)
      expect(posts[0].path).to.equal('/tasks/creation-operations/v2')
      expect(posts[0].body.description).to.equal('当前身份的新需求')
      expect(intentB.read().record.body).to.deep.equal(posts[0].body)
      response.resolve({ schemaVersion: 2, operationId: 'op-b', taskId: 'task-b', requirementRevision: '1',
        state: 'COMMITTED', attachments: [], task: { id: 'task-b', status: 'open' } })
      await new Promise(resolve => setImmediate(resolve))
      expect(posts).to.have.length(1)
      expect(intentB.read().state).to.equal('ABSENT')
      expect(window.sessionStorage.getItem(draftKey(scopeB))).to.equal(null)
    } finally {
      wrapper.unmount()
      window.sessionStorage.removeItem(draftKey(scopeA))
      window.sessionStorage.removeItem(draftKey(scopeB))
    }
  })

  it('rejects stale home and message events before child props flush and rechecks identity after opening the panel', async () => {
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode: Vue.ref('portrait-command'), mounts: { library: 0, archive: 0 }, counters })
    const globalStore = Vue.reactive({ ...mocks.useGlobalStore(), user: { tenantId: 'tenant-a', id: 'owner-a' } })
    const apiStore = Vue.reactive({ oauthClientId: 'client-a', authorizationGeneration: 1, token: async () => {} })
    mocks.useGlobalStore = () => globalStore
    mocks.useApiStore = () => apiStore
    mocks.useHallHomeMode = () => ({ homeMode: Vue.ref('overview'), isOverviewHome: Vue.ref(true), setHomeMode: () => {} })
    mocks.HallPortraitHome = Vue.defineComponent({ setup: (_, { slots }) => () => Vue.h('main', slots.overview?.()) })
    mocks.HallOverview = Vue.defineComponent({
      props: { messagesOnly: Boolean, isOpenCurrent: Function }, emits: ['open-task', 'open-item'],
      setup: () => () => Vue.h('section')
    })
    const opened = []
    mocks.BountyPanel = Vue.defineComponent({ setup (_, { expose }) {
      expose({ openTask: task => opened.push(task) })
      return () => Vue.h('section')
    } })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      const task = { id: 'same-id', title: '旧身份', status: 'reviewing' }
      const review = { deliveryId: 'old-delivery' }
      for (const messages of [false, true]) {
        if (messages) state.openPanel('messages')
        await Vue.nextTick()
        const source = wrapper.findAllComponents(mocks.HallOverview).find(w => w.props('messagesOnly') === messages)
        expect(source.props('isOpenCurrent')()).to.equal(true)
        const openFromDraft = state.openCreatedDetail
        if (messages) apiStore.authorizationGeneration++
        else globalStore.user.id = 'owner-b'
        // The store watcher just closed all panels, but this source still has A's listeners.
        expect(source.props('isOpenCurrent')()).to.equal(false)
        state.selectedTask = { id: 'same-id', title: '当前身份' }
        source.vm.$emit('open-task', task, review)
        source.vm.$emit('open-item', { sourceType: 'DRAFT', sourceId: 'old-draft' })
        const staleDraft = openFromDraft(task)
        expect(state.selectedTask.title).to.equal('当前身份')
        expect(state.taskReviewRef).to.equal(null)
        expect(state.overviewItemRef).to.equal(null)
        expect(state.panelFrames).to.deep.equal([])
        expect(await staleDraft).to.equal(false)
        await Vue.nextTick()
      }
      const pending = state.overviewOpenBindings.onOpenTask(task, review)
      expect(state.renderedPanel).to.equal('tasks')
      apiStore.authorizationGeneration++
      expect(await pending).to.equal(false)
      expect(opened).to.deep.equal([])
      const fresh = { ...task, title: '当前身份' }
      wrapper.findComponent(mocks.HallOverview).vm.$emit('open-task', fresh, null)
      await flushPromises()
      expect(opened).to.deep.equal([fresh])
      expect(state.selectedTask.title).to.equal('当前身份')
    } finally { wrapper.unmount() }
  })

  it('W05 opens the actual formal task detail as the third logical layer and returns one layer at a time', async () => {
    const mode = Vue.ref('portrait-command')
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode, mounts: { library: 0, archive: 0 }, counters, actualBountyPanel: BountyPanel })
    mocks.HallOverview = Vue.defineComponent({ setup: () => () => Vue.h('section', '来源列表') })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      state.openPanel('messages')
      await Vue.nextTick()
      await state.openOverviewTask({ id: 'task-from-overview', title: '原正式榜文', status: 'open', requiredAbilities: [] })
      await Vue.nextTick()
      expect(wrapper.find('.bounty-modal').text()).to.include('原正式榜文')
      expect(wrapper.find('.bounty-source').attributes('inert')).to.equal('')
      expect(state.panelDepth).to.equal(3)
      expect(state.openPanel('treasure')).to.equal(false)
      expect(wrapper.find('.panel-orientation').exists()).to.equal(false)
      state.returnPanel()
      await Vue.nextTick()
      expect(wrapper.find('.bounty-modal').exists()).to.equal(false)
      expect(state.panelFrames).to.deep.equal(['messages', 'tasks'])
      expect(state.panelDepth).to.equal(2)
      state.returnPanel()
      await Vue.nextTick()
      expect(state.panelFrames).to.deep.equal(['messages'])
    } finally { wrapper.unmount() }
  })

  const lexicalOnly = result => Object.assign(result, {
    state: 'DEGRADED', retrievalMode: 'LEXICAL_ONLY', degradedReasons: ['CAPABILITY_VECTOR_INCOMPLETE']
  })
  it('fences late picker, recommendation and quote responses only for the same unverified order revision', async () => {
    const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/pair-both.json', import.meta.url), 'utf8'))
    const { task } = wire, gate = deferred(), signals = []
    const data = useHallData({ selectedTask: Vue.ref(task), selectedAgent: Vue.ref(null), identityScope: 'owner',
      authorizationGeneration: 1, normalizeStatus: v => v, log: { warn () {} }, agentApi: {
        get: async (_, query, options) => {
          if (query.afterAgentId) { signals.push(options.signal); await gate.promise; return { items: [], nextAfterAgentId: null } }
          return { ...wire.candidates.data, nextAfterAgentId: wire.candidates.data.items.at(-1).agentId }
        },
        create: async (url, body, options) => {
          signals.push(options.signal); await gate.promise
          if (url.endsWith('/quotes')) return wire.quotes.data
          options.onSuccess(wire.recommend.data)
        }
      } })
    try {
      await flushPromises()
      const pending = [data.loadAssigneeCandidates({ more: true }), data.loadTaskRecommendations(),
        data.requestBudgets(task, wire.candidates.data.items.map(a => a.agentId))]
      const event = { taskId: task.id, taskVersion: task.taskVersion, unverified: true }
      data.reconcileAssignees({ ...event, taskVersion: '0' })
      data.reconcileAssignees({ ...event, taskId: 'other' })
      expect(signals.map(s => s.aborted)).to.deep.equal([false, false, false])
      data.reconcileAssignees(event)
      expect(signals.map(s => s.aborted)).to.deep.equal([true, true, true])
      gate.resolve(); await Promise.all(pending)
      expect(data.assigneeCandidates.value).to.be.empty
      expect(data.recommendedAgents.value).to.be.empty
      expect(data.budget.value.state).to.equal('IDLE')
      expect(data.recommendationState.value.unverified).to.equal(true)
    } finally { gate.resolve(); data.dispose() }
  })

  const pendingHall = async (layout, wire, offline = false, pointApi = null, editApi = null, quickCreate = null, teamApi = null) => {
    const task = { ...wire.task, title: '核对活动通知', requiredAbilities: [] }
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode: Vue.ref(layout), mounts: { library: 0, archive: 0 }, counters, actualBountyPanel: BountyPanel })
    if (quickCreate) {
      await installQuickForm(mocks)
      mocks.agentApi.create = quickCreate
    }
    let delivery, editor
    if (teamApi) {
      const imports = { '../../composables/juyiting/hallTeamDelivery.js': teamDelivery,
        '../../composables/juyiting/hallDeliveryReviewIntent.js': reviewIntent }
      const order = compile('src/components/juyiting/HallTeamOrder.vue', 'order', imports)
      delivery = compile('src/components/juyiting/HallTeamDelivery.vue', 'delivery', {
        ...imports, './HallTeamOrder.vue': order,
        '../../composables/juyiting/useHallTeamDelivery.js': {
          useHallTeamDelivery: (props, hooks) => useHallTeamDelivery(props, { ...hooks, api: teamApi, storage: window.sessionStorage })
        }
      })
    }
    if (editApi) {
      const scope = { '@/composables/juyiting/requirementScope.js': requirementScope }
      const fields = compile('src/components/juyiting/HallRequirementScopeFields.vue', 'scope', scope)
      editor = compile('src/components/juyiting/HallRequirementEditor.vue', 'editor', {
        ...scope, '@/composables/useHttp': { agentApi: editApi }, '@/composables/juyiting/useHallRequirementEdit.js': requirementEdit,
        './HallMaterialPicker.vue': { methods: { open: trigger => editApi.onPickerOpen(trigger) }, render: () => null }, './HallRequirementScopeFields.vue': fields
      })
    }
    if (editor || delivery) mocks.BountyPanel = loadSfc('../src/components/juyiting/BountyPanel.vue', undefined, editor, delivery)
    if (pointApi) Object.assign(mocks, { createPointAndStartIntentStore, pointAndStartFeedback, pointAndStartIntentReadLane,
      useHallPointAndStart: options => useHallPointAndStart({ ...options, agentApi: pointApi }) })
    const originalData = mocks.useHallData, originalGlobal = mocks.useGlobalStore
    mocks.useGlobalStore = () => ({ ...originalGlobal(), user: { id: 'owner-a', tenantId: 'tenant-a' } })
    mocks.useApiStore = () => ({ oauthClientId: 'client-a', authorizationGeneration: 1, token: async () => {} })
    let data, reads = 0, recommendations = 0
    const keys = []
    mocks.useHallData = bindings => {
      const base = originalData(bindings)
      data = useHallData({ ...bindings, agentApi: {
        get: async (url, query) => {
          if (url.endsWith('/assignee-candidates')) return wire.pageFor ? wire.pageFor(query) : wire.candidates.data
          expect(url).to.equal(`/tasks/${task.id}`)
          if (++reads === 1 && offline) throw new Error('offline')
          if (wire.detailRead) return wire.detailRead()
          return { ...task, ...wire.task }
        },
        create: async (url, body, options) => {
          expect(body.expectedTaskVersion).to.equal(wire.task.taskVersion)
          if (url.endsWith('/quotes')) {
            keys.push(options.headers['Idempotency-Key'])
            return wire.quoteFor ? wire.quoteFor(body.agentIds) : wire.quotes.data
          }
          expect(url).to.equal(`/tasks/${task.id}/recommend`)
          recommendations++
          if (wire.recommend.pending) await wire.recommend.pending
          options.onSuccess(wire.recommend.data)
        }
      } })
      for (const field of ['loadTaskDetail', 'loadTaskRecommendations', 'recommendedAgents', 'recommendationState',
        'markAssigneeNotReady', 'reconcileAssignees', 'markRequirementConflict', 'assigneeCandidates', 'candidatesTaskId', 'candidatesNextAfterAgentId', 'candidatesLoading', 'candidatesError',
        'loadAssigneeCandidates', 'canAssign', 'budget', 'requestBudgets', 'clearBudget', 'rejectBudgetQuote']) base[field] = data[field]
      return base
    }
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    return { task, data, wrapper, keys, counts: () => [reads, recommendations, keys.length], changeSupply: next => { wire = next } }
  }

  for (const layout of ['portrait-command', 'landscape-map']) {
    for (const source of ['overview', 'draft']) {
      it(`ranks the just-read formal detail once and rereads on explicit retry (${layout}, ${source})`, async () => {
        const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/pair-first.json', import.meta.url), 'utf8'))
        lexicalOnly(wire.recommend.data)
        const { wrapper, data, counts, task } = await pendingHall(layout, wire)
        try {
          await flushPromises()
          const state = wrapper.vm.$.setupState
          const open = source === 'overview' ? state.overviewOpenBindings.onOpenTask : state.openCreatedDetail
          expect(await open(task)).to.equal(true)
          await flushPromises()
          expect(counts()).to.deep.equal([0, 1, 1])
          expect(wrapper.get('.matter-assignee-row').text()).to.include('Agent-b')
          await wrapper.get('.matter-recommend-again').trigger('click'); await flushPromises()
          expect(counts()).to.deep.equal([1, 2, 1])
          expect(await open({ ...task })).to.equal(true)
          await flushPromises()
          expect(counts()).to.deep.equal([2, 3, 1])
        } finally { wrapper.unmount(); data.dispose() }
      })
    }

    it(`rereads an unversioned overview detail before ranking (${layout})`, async () => {
      const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/pair-first.json', import.meta.url), 'utf8'))
      const { wrapper, data, counts, task } = await pendingHall(layout, wire)
      try {
        await flushPromises()
        const state = wrapper.vm.$.setupState
        expect(await state.overviewOpenBindings.onOpenTask({ ...task, taskVersion: undefined })).to.equal(true)
        await flushPromises()
        expect(counts()).to.deep.equal([1, 1, 1])
        expect(state.selectedTask.taskVersion).to.equal(task.taskVersion)
      } finally { wrapper.unmount(); data.dispose() }
    })

    const exercisePagedQuotes = async scenario => {
      const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/two-installed.json', import.meta.url), 'utf8'))
      const [first, last] = wire.candidates.data.items
      const [match, winner] = wire.recommend.data.recommendations
      const items = Array.from({ length: 49 }, (_, i) => ({ ...first, agentId: `agt_${(i + 1).toString(16).padStart(32, '0')}`, displayName: `Other-${i}` }))
      items.push(first)
      wire.candidates.data = { items, nextAfterAgentId: first.agentId }
      wire.recommend.data.recommendations = [winner, ...items.map(({ agentId, displayName }) => ({
        ...match, agent: { ...match.agent, agentId, name: displayName }, reason: '暂无匹配依据', evidence: []
      }))]
      const ranking = deferred(), requests = [], page = items.map(item => item.agentId), full = [...page, last.agentId]
      wire.recommend.pending = ranking.promise
      if (scenario === 'error') wire.recommend.data = null
      wire.quoteFor = ids => {
        requests.push([...ids])
        const batch = `batch-${requests.length}`
        return { ...wire.quotes.data, quotes: ids.map(agentId => ({ ...wire.quotes.data.quotes[0], agentId,
          quoteId: `${batch}-${agentId}`, recommendationId: batch, amount: { currency: 'WEN', amountMinor: ids.length === page.length ? '4' : '7' } })) }
      }
      const { task, data, wrapper, counts, keys } = await pendingHall(layout, wire)
      const settle = async () => { await new Promise(resolve => setImmediate(resolve)); await Vue.nextTick() }
      const selectFirst = async () => {
        const cards = wrapper.findAll('.matter-candidate-card')
        expect(cards).to.have.length(50)
        expect(cards.at(-1).text()).to.include('Agent-a').and.include('本次固定报价 4文')
        await cards.at(-1).trigger('click'); await settle()
        expect(wrapper.find('.matter-candidate-card').exists()).to.equal(false)
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 4文')
      }
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await settle()
        expect(data.recommendationState.value.state).to.equal('LOADING')
        expect(data.candidatesNextAfterAgentId.value).to.equal(first.agentId)
        expect(counts()).to.deep.equal([1, 1, 0])
        expect(wrapper.find('.matter-quote').exists()).to.equal(false)
        expect(wrapper.find('.matter-candidate-card').exists()).to.equal(false)
        if (scenario === 'manual') {
          await wrapper.get('.matter-agent-toggle').trigger('click'); await settle()
          await selectFirst()
          expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
          expect(requests).to.deep.equal([page])
        }
        ranking.resolve(); await settle()
        if (scenario === 'error') {
          expect(data.recommendationState.value.state).to.equal('ERROR')
          await selectFirst()
          expect(requests).to.deep.equal([page])
        } else {
          expect(data.recommendationState.value.state).to.equal('READY')
          expect(data.candidatesNextAfterAgentId.value).to.equal(null)
          expect(requests).to.deep.equal(scenario === 'manual' ? [page, full] : [full])
          expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 7文').and.not.include('4文')
        }
        expect(wrapper.get('.matter-primary-action').text()).to.include(scenario === 'auto' ? 'Agent-b' : 'Agent-a')
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
        expect(counts()).to.deep.equal([1, 1, scenario === 'manual' ? 2 : 1])
        expect(new Set(keys).size).to.equal(requests.length)
      } finally { ranking.resolve(); wrapper.unmount(); data.dispose() }
    }
    it(`folds only explicitly unavailable rows without changing the quote or manual choice (${layout})`, async () => {
      const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/pair-both.json', import.meta.url), 'utf8'))
      const result = wire.recommend.data
      Object.assign(result, { state: 'NO_MATCH', retrievalMode: 'NOT_NEEDED' })
      const [a, b] = wire.candidates.data.items
      for (const row of result.recommendations) {
        row.evidence = []
        row.reason = '暂无依据'
        row.agent.status = 'unavailable'
      }
      a.availability = b.availability = 'unavailable'
      const { task, data, wrapper, counts } = await pendingHall(layout, wire)
      const cards = () => wrapper.findAll('.matter-candidate-card')
      const names = () => cards().map(c => c.get('strong').text())
      const fold = '.matter-roster-summary button'
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        expect(names()).to.deep.equal([a.displayName, b.displayName])
        expect(wrapper.find(fold).exists()).to.equal(false)
        for (const status of ['busy', 'offline', 'online']) {
          b.availability = result.recommendations[1].agent.status = status
          await wrapper.get('.matter-recommend-again').trigger('click'); await flushPromises()
          expect(names()).to.deep.equal([b.displayName])
          expect(wrapper.get(fold).attributes('aria-expanded')).to.equal('false')
          expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
        }
        await wrapper.get(fold).trigger('click')
        expect(names()).to.deep.equal([a.displayName, b.displayName])
        expect(wrapper.get(fold).attributes('aria-expanded')).to.equal('true')
        await wrapper.get(fold).trigger('click'); await cards()[0].trigger('click')
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
        data.reconcileAssignees({ taskId: task.id, taskVersion: task.taskVersion, items: [a], more: false })
        await Vue.nextTick(); await wrapper.get('.matter-agent-toggle').trigger('click')
        expect(names()).to.deep.equal([a.displayName, b.displayName])
        expect(cards()[1].attributes('aria-pressed')).to.equal('true')
        expect(wrapper.find(fold).exists()).to.equal(false)
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
        expect(counts()).to.deep.equal([4, 4, 1])
      } finally { wrapper.unmount(); data.dispose() }
    })

    it(`quotes only the complete ranking when a partial picker stays closed (${layout})`, () => exercisePagedQuotes('auto'))
    it(`quotes the expanded first page and preserves the choice across a fresh full batch (${layout})`, () => exercisePagedQuotes('manual'))
    it(`quotes the partial picker independently when ranking fails (${layout})`, () => exercisePagedQuotes('error'))

    it(`offers manual selection only after the first candidate arrives (${layout})`, async () => {
      const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/pair-both.json', import.meta.url), 'utf8'))
      const page = deferred(), ranking = deferred()
      wire.pageFor = () => page.promise
      wire.recommend.pending = ranking.promise
      const { task, data, wrapper, counts } = await pendingHall(layout, wire)
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        const card = wrapper.get('.matter-advice-card')
        expect(card.text()).to.include('正在读取承办候选').and.not.to.match(/手动选择|请选择承办人/)
        expect(card.find('.matter-agent-toggle, .matter-candidate-picker, .matter-primary-action').exists()).to.equal(false)
        expect(counts()).to.deep.equal([1, 1, 0])
        page.resolve(wire.candidates.data); await flushPromises()
        expect(card.text()).to.include('推荐期间仍可手动选择承办人')
        await card.get('.matter-agent-toggle').trigger('click'); await flushPromises()
        expect(card.findAll('.matter-candidate-card')).to.have.length(2)
        expect(card.get('.matter-primary-action').element.disabled).to.equal(true)
        ranking.resolve(); await flushPromises()
        expect(counts()).to.deep.equal([1, 1, 1])
        expect(card.get('.matter-primary-action').element.disabled).to.equal(false)
      } finally { page.resolve(); ranking.resolve(); wrapper.unmount(); data.dispose() }
    })

    for (const stage of ['LOADING', 'ERROR']) {
      it(`keeps the next page reachable when every loaded candidate is unavailable (${stage}, ${layout})`, async () => {
        const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/pair-both.json', import.meta.url), 'utf8'))
        const [first, last] = wire.candidates.data.items
        first.availability = 'unavailable'
        wire.candidates.data = { items: [first], nextAfterAgentId: first.agentId }
        const ranking = deferred(), requests = []
        wire.recommend.pending = ranking.promise
        wire.recommend.data = null
        wire.quoteFor = ids => {
          requests.push([...ids])
          return { ...wire.quotes.data, quotes: wire.quotes.data.quotes.filter(q => ids.includes(q.agentId)) }
        }
        const { task, data, wrapper, keys } = await pendingHall(layout, wire)
        const cards = () => wrapper.findAll('.matter-candidate-card')
        const fold = '.matter-roster-summary button'
        try {
          await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
          expect(requests).to.deep.equal([])
          if (stage === 'LOADING') await wrapper.get('.matter-agent-toggle').trigger('click')
          else ranking.resolve()
          await flushPromises()
          expect(data.recommendationState.value.state).to.equal(stage)
          expect(cards()).to.have.length(0)
          expect(wrapper.get(fold).text()).to.equal('查看暂不能接单的 1 人')
          await wrapper.get(fold).trigger('click')
          expect(cards()[0].text()).to.include(first.displayName).and.include('暂不能接单')
          await wrapper.get(fold).trigger('click')
          expect(requests).to.deep.equal([[first.agentId]])
          wire.candidates.data = { items: [last], nextAfterAgentId: null }
          await wrapper.get('.matter-more-candidates').trigger('click'); await flushPromises()
          expect(wrapper.find('.matter-more-candidates').exists()).to.equal(false)
          expect(cards()).to.have.length(1)
          expect(cards()[0].text()).to.include(last.displayName).and.include('本次固定报价 7文')
          expect(cards()[0].attributes('aria-pressed')).to.equal('false')
          await wrapper.get(fold).trigger('click')
          expect(cards().map(row => row.get('strong').text())).to.deep.equal([first.displayName, last.displayName])
          await wrapper.get(fold).trigger('click'); await cards()[0].trigger('click')
          expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(stage === 'LOADING')
          ranking.resolve(); await flushPromises()
          expect(wrapper.get('.matter-primary-action').text()).to.include(last.displayName)
          expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
          expect(requests).to.deep.equal([[first.agentId], [first.agentId, last.agentId]])
          expect(new Set(keys).size).to.equal(2)
        } finally { ranking.resolve(); wrapper.unmount(); data.dispose() }
      })
    }

    for (const status of [503, 403]) {
      it(`recovers a failed candidate continuation without silently repricing the previous page (${status}, ${layout})`, async () => {
        const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/pair-both.json', import.meta.url), 'utf8'))
        const [first, last] = wire.candidates.data.items
        const prefix = { items: [first], nextAfterAgentId: first.agentId }, retry = deferred(), pages = [], prices = []
        wire.recommend.data = null
        wire.pageFor = ({ afterAgentId }) => {
          pages.push(afterAgentId)
          if (pages.length === 1) return prefix
          if (pages.length === 2) throw Object.assign(new Error('PROTOCOL_INVALID_RESPONSE'), { status })
          return retry.promise
        }
        wire.quoteFor = ids => {
          prices.push([...ids])
          return { ...wire.quotes.data, quotes: wire.quotes.data.quotes.filter(q => ids.includes(q.agentId)) }
        }
        const { task, data, wrapper, keys } = await pendingHall(layout, wire)
        const temporary = status === 503, confirm = () => wrapper.get('.matter-primary-action')
        const inspect = () => {
          expect(wrapper.find('.matter-quote').exists()).to.equal(temporary)
          expect(wrapper.find('.matter-primary-action').exists()).to.equal(temporary)
          expect(wrapper.find('.matter-agent-toggle').exists()).to.equal(temporary)
          expect(wrapper.text()).not.to.include('PROTOCOL_INVALID_RESPONSE')
          expect(prices).to.deep.equal([[first.agentId]])
          if (temporary) {
            expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 7文')
            expect(wrapper.get('.matter-candidate-card').attributes('aria-pressed')).to.equal('true')
            expect(confirm().element.disabled).to.equal(false)
          } else {
            expect(wrapper.find('.matter-candidate-picker').exists()).to.equal(false)
            expect(wrapper.get('.matter-advice-card').text()).not.to.match(/请选择承办人|手动选择|可手选/)
          }
        }
        try {
          await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
          await wrapper.get('.matter-candidate-card').trigger('click'); await wrapper.get('.matter-agent-toggle').trigger('click')
          await wrapper.get('.matter-more-candidates').trigger('click'); await flushPromises()
          inspect()
          const action = wrapper.get('.matter-more-candidates')
          expect(action.text()).to.equal(temporary ? '加载失败，重试' : '候选暂不可用，重新加载')
          await action.trigger('click'); await flushPromises(); inspect()
          expect(pages).to.deep.equal([undefined, first.agentId, temporary ? first.agentId : undefined])
          retry.resolve({ items: [last], nextAfterAgentId: null })
          await flushPromises()
          expect(prices).to.deep.equal([[first.agentId], temporary ? [first.agentId, last.agentId] : [last.agentId]])
          expect(new Set(keys).size).to.equal(2)
          expect(confirm().element.disabled).to.equal(!temporary)
          if (temporary) expect(confirm().text()).to.include(first.displayName)
          else expect(wrapper.get('.matter-advice-card').text()).not.to.include(first.displayName)
        } finally { retry.resolve(); wrapper.unmount(); data.dispose() }
      })
    }

    const exerciseQuickRequest = async coldStart => {
      const read = name => JSON.parse(readFileSync(new URL(`./fixtures/billing/hall-supply/quick-${name}.json`, import.meta.url), 'utf8'))
      const before = read('before-scope'), after = read('after-scope'), text = '读书会通知：本周六下午两点在二楼集合。'
      const initial = coldStart ? read('cold') : before
      const taskId = before.task.id, path = `/tasks/${taskId}`, created = [], saves = [], sent = [], checks = []
      for (const batch of [initial, before, after]) Object.assign(batch.task, { title: text, description: text })
      const create = async (url, body) => {
        created.push({ url, body })
        return { schemaVersion: 2, operationId: 'op-home', taskId, requirementRevision: '1', state: 'COMMITTED', attachments: [], task: initial.task }
      }
      const view = { taskId, taskVersion: '0', requirementRevision: '1', title: text, description: text, attachments: [], confirmedScope: null,
        scopeOptions: [{ capabilityId: 'notice.check', capabilityVersion: '1', fields: {} }] }
      let options = coldStart ? [] : view.scopeOptions
      const editApi = {
        get: async () => ({ ...view, scopeOptions: options }),
        put: async (url, body) => {
          saves.push({ url, body }); changeSupply(after)
          return { ...view, taskVersion: '1', requirementRevision: '2', confirmedScope: body.scopeConfirmation }
        }
      }
      const quote = after.quotes.data.quotes.find(item => item.state === 'AVAILABLE')
      const projection = { schemaVersion: 2, taskId, targetAgentId: quote.agentId, requirementRevision: '2', assignmentRevision: '2',
        taskVersion: '2', grantId: 'grant-home', grantVersion: '1', grantState: 'ACTIVE', permittedOperations: ['DELIBERATE'], inputs: [],
        bootstrapId: 'boot-home', bootstrapState: 'PENDING', stateVersion: '1', initialOperation: 'DELIBERATE', conversationId: null,
        initialRequestId: null, currentAssignment: true }
      const lost = layout === 'portrait-command'
      const pointApi = {
        get: async (url, query, options) => {
          if (url === `${path}/requirements/current`) return { taskId, taskVersion: '1', requirementRevision: '2', title: text,
            description: text, contentSha256: 'a'.repeat(64), source: 'SCOPED' }
          if (url === path) return after.task
          checks.push({ url, key: options.headers['Idempotency-Key'] }); return projection
        },
        create: async (url, body, options) => {
          sent.push({ url, body, key: options.headers['Idempotency-Key'] })
          if (!lost) return projection
          const reply = { protocolVersion: 1, requestId: 'other', code: 'TASK_QUOTE_UNAVAILABLE', msg: 'unrelated', data: null }
          return decodeHttpResponse(JSON.stringify(reply), { status: 409, requestId: 'home' })
        }
      }
      const { wrapper, data, keys, counts, changeSupply } = await pendingHall(layout, initial, false, pointApi, editApi, create)
      const settle = async () => { await new Promise(resolve => setImmediate(resolve)); await Vue.nextTick() }
      const dialog = window.HTMLDialogElement.prototype, { showModal, close } = dialog
      dialog.showModal = function () { this.open = true }; dialog.close = function () { this.open = false }
      const scope = createHydratedIdentityScope({ id: 'owner-a', tenantId: 'tenant-a' }, 'client-a')
      const storage = window.localStorage, store = createPointAndStartIntentStore({ storage, scope, taskId })
      try {
        await settle(); expect(store.read().state).to.equal('ABSENT')
        const form = wrapper.get('.overview-quick-request')
        await form.get('textarea').setValue(text); form.element.requestSubmit(); await settle()
        expect(wrapper.find('.toast').exists()).to.equal(false)
        expect(created).to.deep.equal([{ url: '/tasks/creation-operations/v2', body: { title: text, description: text, requiredAbilities: null, reward: null, attachments: [] } }])
        if (coldStart) {
          expect(wrapper.get('.matter-assignee-row').text()).to.include('暂无推荐，可手选')
          expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
          expect(wrapper.findAll('.matter-candidate-card')).to.have.length(2)
          await wrapper.get('.matter-scope-trigger').trigger('click'); await settle()
          expect(wrapper.get('.matter-scope-notice').text()).to.equal('暂无可选的交付内容。')
          expect(document.querySelector('dialog.requirement-edit-dialog[open]')).to.equal(null)
          const original = data.budget.value.quotesByAgentId
          options = view.scopeOptions; changeSupply(before)
          await wrapper.get('.matter-recommend-again').trigger('click'); await settle()
          expect(wrapper.find('.matter-scope-notice').exists()).to.equal(false)
          expect(data.budget.value.quotesByAgentId).to.equal(original)
          expect(counts().slice(1)).to.deep.equal([2, 1])
          expect([created.length, saves.length, sent.length]).to.deep.equal([1, 0, 0])
        }
        expect(wrapper.get('.matter-assignee-row').text()).to.include('默认推荐')
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 1文')
        await wrapper.get('.matter-scope-trigger').trigger('click'); await settle()
        const editor = document.querySelector('dialog.requirement-edit-dialog'), choice = editor.querySelector('.scope-only button')
        expect(choice.getAttribute('aria-pressed')).to.equal('false')
        choice.click(); await Vue.nextTick()
        expect(choice.getAttribute('aria-pressed')).to.equal('true')
        expect(editor.querySelector('textarea').value).to.equal(text)
        editor.querySelector('.requirement-scope > .scope-check input').click(); await Vue.nextTick()
        editor.querySelector('.requirement-edit-save').click(); await settle()
        expect(saves).to.have.length(1); expect(saves[0].url).to.equal(`${path}/requirements/edit`)
        expect(saves[0].body.scopeConfirmation.workItems[0]).to.deep.include({ capabilityId: 'notice.check', capabilityVersion: '1', inputRefs: [] })
        expect(saves[0].body.scopeConfirmation.acceptanceText).to.equal(text)
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 4文')
        expect(created).to.have.length(1)
        expect(counts().slice(1)).to.deep.equal([coldStart ? 3 : 2, 2])
        expect(sent).to.have.length(0); await wrapper.get('.matter-primary-action').trigger('click'); await settle()
        expect(sent).to.have.length(1); expect(sent[0].url).to.equal(`${path}/point-and-deliberate`)
        expect(sent[0].body).to.deep.equal({ targetAgentId: quote.agentId, expectedTaskVersion: '1', requirementRevision: '2',
          quoteId: quote.quoteId, recommendationId: quote.recommendationId })
        if (lost) {
          expect(checks).to.have.length(0); expect(store.read().record.key).to.equal(sent[0].key)
          expect(wrapper.get('.matter-send-status').text()).to.include('请先查询').and.not.include('PROTOCOL_')
          expect(wrapper.find('.matter-agent-toggle, .matter-quote, .matter-scope-trigger, .matter-primary-action').exists()).to.equal(false)
          await wrapper.get('.matter-send-actions button').trigger('click'); await settle()
        }
        // Successful POST also starts read-only observation; a user lookup does not resend.
        if (lost) expect(checks).to.have.length(1)
        expect(checks).not.to.be.empty
        for (const check of checks) expect(check).to.deep.equal({ url: `${path}/point-and-deliberate/request`, key: sent[0].key })
        expect(wrapper.get('.matter-send-status').text()).to.include('正在准备议事').and.not.include('继续原请求')
        expect(store.read().record.body).to.deep.equal(sent[0].body)
        expect(sent).to.have.length(1); expect(keys).to.have.length(2); expect(new Set(keys).size).to.equal(2)
      } finally {
        wrapper.unmount(); data.dispose()
        if (sent.length && store.read().record?.key === sent[0].key) storage.removeItem(`cyf.juyiting.point-and-start.v1.${encodeURIComponent(scope)}.${taskId}`)
        if (showModal) dialog.showModal = showModal; else delete dialog.showModal
        if (close) dialog.close = close; else delete dialog.close
      }
    }
    it(`submits a short home request, scopes and quotes it, then checks the same assignment (${layout})`, () => exerciseQuickRequest(false))
    it(`recovers the same short home request after skill installation without reposting or auto-renewing (${layout})`, () => exerciseQuickRequest(true))

    for (const retryDetail of [false, true]) {
      it(`waits for explicit renewal after a quote conflict advances the task (retry detail: ${retryDetail}, ${layout})`, async () => {
        const read = name => JSON.parse(readFileSync(new URL(`./fixtures/billing/hall-supply/quick-${name}-scope.json`, import.meta.url), 'utf8'))
        const before = read('before'), after = read('after')
        const { task, data, wrapper, keys, counts, changeSupply } = await pendingHall(layout, before)
        const act = async () => { await wrapper.get('.matter-quote button').trigger('click'); await flushPromises() }
        try {
          await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
          expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 1文')
          changeSupply({ ...before, quoteFor: () => {
            changeSupply(retryDetail ? { ...before, detailRead: () => { throw new Error('offline') } } : after)
            throw Object.assign(new Error('stale'), { status: 409 })
          } })
          await act()
          if (retryDetail) {
            expect(counts()).to.deep.equal([2, 1, 2])
            expect(wrapper.get('.matter-quote button').text()).to.equal('重新核对事项')
            changeSupply(after); await act()
          }
          const reads = retryDetail ? 3 : 2
          expect(counts()).to.deep.equal([reads, 1, 2])
          expect(data.budget.value.taskVersion).to.equal('1')
          expect(wrapper.get('.matter-advice-card').text()).not.to.include('本次固定报价')
          expect(wrapper.get('.matter-quote').text()).to.include('事项已变化，请重新取价')
          expect(wrapper.find('.matter-recommendation').exists()).to.equal(false)
          expect(wrapper.findAll('.matter-recommend-again')).to.have.length(1)
          expect(wrapper.get('.matter-assignee-row .matter-recommend-again').text()).to.equal('重新推荐')
          expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
          await wrapper.findAll('.matter-candidate-card').find(c => c.text().includes('Agent-b')).trigger('click')
          await wrapper.get('.matter-recommend-again').trigger('click'); await flushPromises()
          expect(counts()).to.deep.equal([reads + 1, 2, 2])
          expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
          expect(wrapper.get('.matter-quote button').text()).to.equal('重新取价')
          await act()
          expect(counts()).to.deep.equal([reads + 1, 2, 3])
          expect(new Set(keys).size).to.equal(3)
          expect(wrapper.get('.matter-assignee-row').text()).to.include('Agent-b')
          expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 4文')
          expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
        } finally { wrapper.unmount(); data.dispose() }
      })
    }

    it(`suspends old assignment details until the newer edit is reconciled (${layout})`, async () => {
      const read = name => JSON.parse(readFileSync(new URL(`./fixtures/billing/hall-supply/quick-${name}-scope.json`, import.meta.url), 'utf8'))
      const before = read('before'), after = read('after'), lag = deferred()
      const editApi = { get: async () => ({ taskId: after.task.id, taskVersion: '1', requirementRevision: '2',
        title: '核对最新通知', description: '以最新资料为准', attachments: [], scopeOptions: [] }) }
      const { task, data, wrapper, keys, counts, changeSupply } = await pendingHall(layout, before, false, null, editApi)
      const inspect = message => {
        const card = wrapper.get('.matter-advice-card')
        expect(card.text()).to.include(message).and.not.include('本次固定报价')
        expect(card.find('h3, dl, .matter-agent-toggle, .matter-scope-trigger, .matter-quote, .matter-candidate-card').exists()).to.equal(false)
        expect(card.get('.matter-primary-action').element.disabled).to.equal(true)
        expect(wrapper.find('.no-agent-recruitment').exists()).to.equal(false)
        expect(data.canAssign(task, before.candidates.data.items[0])).to.equal(false)
        expect(counts()).to.deep.equal([2, 1, 1])
      }
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 1文')
        changeSupply({ ...before, detailRead: () => lag.promise })
        await wrapper.get('.matter-scope-trigger').trigger('click'); await flushPromises()
        inspect('正在更新事项…')
        expect(wrapper.find('.matter-recommend-again').exists()).to.equal(false)
        lag.reject(new Error('offline')); await flushPromises(); inspect('事项已变化，未能读取最新内容。')
        changeSupply(after); await wrapper.get('.matter-recommend-again').trigger('click'); await flushPromises()
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 4文')
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
        expect(counts()).to.deep.equal([3, 2, 2]); expect(new Set(keys).size).to.equal(2)
      } finally { lag.resolve(); wrapper.unmount(); data.dispose() }
    })

    for (const lost of [false, true]) it(lost
      ? `retires the old quote when a lost edit receipt has been superseded (${layout})`
      : `retires the old quote on an edit conflict and waits for explicit refresh (${layout})`, async () => {
      const read = name => JSON.parse(readFileSync(new URL(`./fixtures/billing/hall-supply/quick-${name}-scope.json`, import.meta.url), 'utf8'))
      const before = read('before'), after = read('after'), writes = []
      const changed = Object.assign(new Error('changed'), { status: 409, code: 'REQUIREMENT_CHANGED', failureClass: 'http' })
      const editApi = {
        get: async (_, query, options) => {
          if (options.headers) throw changed
          return { taskId: before.task.id, taskVersion: '0', requirementRevision: '1', title: '通知', description: '核对时间',
            attachments: [], scopeOptions: [{ capabilityId: 'notice.check', capabilityVersion: '1', fields: {} }] }
        },
        put: async (_, body) => {
          writes.push(body)
          throw lost ? new Error('lost') : changed
        }
      }
      const { task, data, wrapper, keys, counts, changeSupply } = await pendingHall(layout, before, false, null, editApi)
      const dialog = window.HTMLDialogElement.prototype, { showModal, close } = dialog
      dialog.showModal = function () { this.open = true }; dialog.close = function () { this.open = false }
      const stale = () => {
        expect(wrapper.find('.matter-quote, .matter-agent-toggle, .matter-candidate-card').exists()).to.equal(false)
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
        expect(data.canAssign(task, before.candidates.data.items[0])).to.equal(false)
        expect(data.budget.value.state).to.equal('IDLE')
      }
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 1文')
        await wrapper.get('.matter-scope-trigger').trigger('click'); await flushPromises()
        const form = document.querySelector('dialog.requirement-edit-dialog[open]')
        form.querySelector('.scope-only button').click(); await Vue.nextTick()
        form.querySelector('.requirement-scope > .scope-check input').click(); await Vue.nextTick()
        form.querySelector('.requirement-edit-save').click(); await flushPromises()
        if (lost) {
          expect(form.textContent).to.include('保存结果待核对')
          Array.from(form.querySelectorAll('footer button')).find(b => b.textContent === '查询保存结果').click(); await flushPromises()
        }
        expect(form.querySelector('textarea').readOnly).to.equal(true)
        expect(form.querySelector('textarea').value).to.equal('核对时间')
        expect(form.textContent).to.include(lost ? '原保存结果已过时' : '本次未保存'); expect(form.querySelector('.requirement-edit-save')).to.equal(null)
        stale(); form.querySelector('footer button').click(); await flushPromises()
        stale(); expect(counts()).to.deep.equal([1, 1, 1]); expect(wrapper.text()).to.include('事项已变化，请重新推荐。')
        expect(wrapper.find('.requirement-edit-error').exists()).to.equal(false)
        await wrapper.get('.matter-recommend-again').trigger('click'); await flushPromises()
        stale(); expect(counts()).to.deep.equal([2, 1, 1])
        changeSupply(after); await wrapper.get('.matter-recommend-again').trigger('click'); await flushPromises()
        expect(counts()).to.deep.equal([3, 2, 2]); expect(new Set(keys).size).to.equal(2); expect(writes).to.have.length(1)
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 4文')
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
      } finally {
        wrapper.unmount(); data.dispose()
        if (showModal) dialog.showModal = showModal; else delete dialog.showModal
        if (close) dialog.close = close; else delete dialog.close
      }
    })

    const newerScope = async outcome => {
      const read = name => JSON.parse(readFileSync(new URL(`./fixtures/billing/hall-supply/quick-${name}-scope.json`, import.meta.url), 'utf8'))
      const before = read('before'), after = read('after'), text = '读书会通知：本周六下午两点在二楼集合。'
      const capability = { capabilityId: 'notice.check', capabilityVersion: '1' }
      const view = { taskId: after.task.id, taskVersion: '1', requirementRevision: '2', title: text, description: text, attachments: [],
        scopeOptions: [{ ...capability, fields: {} }], confirmedScope: { schemaVersion: 'CONFIRMED_SCOPE_V1', acceptanceText: text,
          workItems: [{ ...capability, itemId: 'notice', parameters: {}, deliverables: {}, inputRefs: [], dependsOn: [] }] } }
      const reads = [], writes = []
      const api = {
        get: async (url, params, options) => { reads.push(options.headers?.['Idempotency-Key']); return view },
        put: async (url, body, options) => {
          writes.push({ body, key: options.headers['Idempotency-Key'] })
          if (outcome === 'lost') throw new Error('reply lost')
          return view
        }
      }
      const { task, data, wrapper, counts, changeSupply, keys } = await pendingHall(layout, before, false, null, api)
      const settle = async () => { await new Promise(resolve => setImmediate(resolve)); await Vue.nextTick() }
      const dialog = window.HTMLDialogElement.prototype, { showModal, close } = dialog
      dialog.showModal = function () { this.open = true }; dialog.close = function () { this.open = false }
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await settle()
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 1文')
        const lag = outcome === 'cancel'
        if (!lag) changeSupply(after)
        await wrapper.get('.matter-scope-trigger').trigger('click'); await settle()
        const form = document.querySelector('dialog.requirement-edit-dialog[open]')
        expect(form.textContent).to.include('需求已更新，请核对最新内容。')
        expect(form.querySelector('.scope-only button').getAttribute('aria-pressed')).to.equal('true')
        const consent = form.querySelector('.requirement-scope > .scope-check input')
        expect(consent.checked).to.equal(false)
        expect(writes).to.be.empty
        expect(wrapper.text()).not.to.include('本次固定报价 1文')
        const confirm = () => wrapper.get('.matter-primary-action').element
        if (lag) {
          form.querySelector('.requirement-edit-close').click(); await settle()
          expect(data.budget.value.state).to.equal('IDLE'); expect(confirm().disabled).to.equal(true)
          expect(counts()).to.deep.equal([2, 1, 1]); expect(writes).to.be.empty
          changeSupply(after); await wrapper.get('.matter-recommend-again').trigger('click'); await settle()
        } else {
          expect(counts()).to.deep.equal([2, 2, 2])
          consent.click(); await Vue.nextTick(); form.querySelector('.requirement-edit-save').click(); await settle()
          expect(writes).to.have.length(1); expect(writes[0].body.expectedTaskVersion).to.equal('1')
          expect(writes[0].body.scopeConfirmation).to.deep.equal(view.confirmedScope)
          if (outcome === 'lost') {
            expect(confirm().disabled).to.equal(true)
            Array.from(form.querySelectorAll('button')).find(b => b.textContent === '查询保存结果').click(); await settle()
            expect(reads).to.deep.equal([undefined, writes[0].key]); expect(writes).to.have.length(1)
          }
        }
        expect(form.isConnected).to.equal(false)
        expect(counts()).to.deep.equal([lag ? 3 : 2, 2, 2]); expect(new Set(keys).size).to.equal(2)
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 4文'); expect(confirm().disabled).to.equal(false)
      } finally {
        wrapper.unmount(); data.dispose()
        if (showModal) dialog.showModal = showModal; else delete dialog.showModal
        if (close) dialog.close = close; else delete dialog.close
      }
    }
    it(`drops the old quote on a newer scope read despite cancellation and detail lag (${layout})`, () => newerScope('cancel'))
    it(`reprices a newer scope once before an unchanged save (${layout})`, () => newerScope('save'))
    it(`recovers an unchanged scope receipt without repricing twice (${layout})`, () => newerScope('lost'))

    it(`retires the single quote when unsigned team options advance first (${layout})`, async () => {
      const read = name => JSON.parse(readFileSync(new URL(`./fixtures/billing/hall-supply/quick-${name}-scope.json`, import.meta.url), 'utf8'))
      const before = read('before'), after = read('after'), calls = []
      let version = '0'
      const teamApi = { execute: async req => {
        calls.push(req.method)
        return { schema: 'team-2', taskId: before.task.id, taskVersion: version, requirementRevision: '1',
          serverTimeMs: String(Date.now()), activePlan: false, maxMembers: 2, templates: [], files: [] }
      } }
      const { task, wrapper, data, counts, changeSupply } = await pendingHall(layout, before, false, null, null, null, teamApi)
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        const resume = async () => { window.dispatchEvent(new window.Event('online')); await flushPromises() }
        await resume()
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 1文')
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
        version = '2'; await resume()
        expect(wrapper.text()).to.include('事项已变化，请重新推荐。')
        expect(counts()).to.deep.equal([1, 1, 1])
        changeSupply(after) // v1 has advanced too, but is still behind the options.
        await wrapper.get('.matter-recommend-again').trigger('click'); await flushPromises()
        expect(counts()).to.deep.equal([2, 1, 1])
        expect(wrapper.find('.matter-quote').exists()).to.equal(false)
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
        expect(data.canAssign(task, before.candidates.data.items[0])).to.equal(false)
        for (const value of [after.task, after.recommend.data, after.quotes.data]) value.taskVersion = version
        await wrapper.get('.matter-recommend-again').trigger('click'); await flushPromises()
        expect(counts()).to.deep.equal([3, 2, 2])
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 4文')
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
        expect(calls).to.deep.equal(['GET', 'GET', 'GET', 'GET'])
      } finally { wrapper.unmount(); data.dispose() }
    })

    it(`opens the requirement picker from a source gap without repricing or signing (${layout})`, async () => {
      const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/pair-both.json', import.meta.url), 'utf8'))
      const reads = [], writes = [], opened = []
      const teamApi = {
        get: async () => wire.candidates.data,
        execute: async req => {
          if (req.method !== 'GET') writes.push(req)
          return { schema: 'team-2', taskId: wire.task.id, taskVersion: '1', requirementRevision: '2', serverTimeMs: String(Date.now()),
            activePlan: false, maxMembers: 2, templates: [{ template: 'notice:1', slots: ['base', 'change'], sourceSlots: ['base', 'change'], goals: ['basis', 'notice'] }], files: [] }
        }
      }
      const editApi = {
        get: async (url, query) => {
          reads.push([url, query])
          return { taskId: wire.task.id, taskVersion: '1', requirementRevision: '2', title: '核对活动通知', description: null, attachments: [] }
        },
        put: async (_, body) => writes.push(body),
        onPickerOpen: trigger => opened.push([trigger, document.querySelectorAll('section.team dialog[open]').length])
      }
      const { task, wrapper, data, counts } = await pendingHall(layout, wire, false, null, editApi, null, teamApi)
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        const trigger = wrapper.get('section.team > button'), dialog = wrapper.get('section.team dialog').element
        dialog.showModal = () => { dialog.open = true }
        dialog.close = value => { dialog.open = false; dialog.returnValue = value; dialog.dispatchEvent(new window.Event('close')) }
        await trigger.trigger('click'); await flushPromises()
        await wrapper.get('section.team form select').setValue('notice:1')
        expect(wrapper.get('section.team form').text()).to.include('还需 2 份文字资料').and.not.include('预览分工与报价')
        expect(reads).to.be.empty
        await wrapper.get('section.team form button').trigger('click'); await flushPromises()
        expect(reads).to.deep.equal([[`/tasks/${task.id}/requirements/edit`, undefined]])
        expect(opened).to.have.length(1); expect(opened[0][0]).to.equal(trigger.element); expect(opened[0][1]).to.equal(0)
        expect(writes).to.be.empty; expect(counts()).to.deep.equal([1, 1, 1])
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 7文')
      } finally { wrapper.unmount(); data.dispose() }
    })

    for (const status of [403, 503]) {
      it(`rechecks the same manual choice after a team page error without silently issuing quotes (${layout}, ${status})`, async () => {
        const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/pair-both.json', import.meta.url), 'utf8'))
        const [a, b] = wire.candidates.data.items, cursors = []
        const teamApi = {
          get: async (_, params) => {
            cursors.push(params.afterAgentId)
            if (cursors.length === 1) return { items: [a], nextAfterAgentId: a.agentId }
            if (cursors.length === 2) throw Object.assign(new Error('private'), { status })
            return { items: params.afterAgentId ? [b] : [a, b], nextAfterAgentId: null }
          },
          execute: async req => {
            expect(req.method).to.equal('GET')
            return { schema: 'team-2', taskId: wire.task.id, taskVersion: '1', requirementRevision: '2', serverTimeMs: String(Date.now()),
              activePlan: false, maxMembers: 2, templates: [{ template: 'notice:1', slots: ['base','change'], sourceSlots: ['base','change'], goals: ['basis','notice'] }],
              files: ['base', 'change'].map(fileId => ({ fileId, name: fileId, version: '1', sha256: 'a'.repeat(64) })) }
          }
        }
        const { task, wrapper, data, counts, keys } = await pendingHall(layout, wire, false, null, null, null, teamApi)
        const temporary = status === 503
        try {
          await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
          await wrapper.get('.matter-agent-toggle').trigger('click')
          await wrapper.findAll('.matter-candidate-card').find(c => c.text().includes(b.displayName)).trigger('click')
          const dialog = wrapper.get('section.team dialog').element
          dialog.showModal = () => { dialog.open = true }
          dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new window.Event('close')) }
          await wrapper.get('section.team > button').trigger('click'); await flushPromises()
          await wrapper.get('section.team form select').setValue('notice:1')
          const click = async text => {
            await wrapper.findAll('section.team button').find(btn => btn.text() === text).trigger('click'); await flushPromises()
          }
          await click('调整人选与替补（可选）'); await click('加载更多可接单好汉')
          expect(data.assigneeCandidates.value).to.have.length(temporary ? 2 : 0)
          await click(temporary ? '重试加载更多' : '重新加载人选')
          expect(cursors).to.deep.equal([undefined, a.agentId, temporary ? a.agentId : undefined])
          await wrapper.get('section.team header button:first-child').trigger('click'); await flushPromises()
          expect(counts()).to.deep.equal([1, 1, 1])
          expect(wrapper.find('.matter-quote').exists()).to.equal(temporary)
          expect(wrapper.find('.matter-primary-action').exists()).to.equal(temporary)
          expect(wrapper.find('.matter-agent-toggle').exists()).to.equal(temporary)
          if (!temporary) {
            expect(wrapper.get('.matter-advice-card').text()).to.include('名单未能核实').and.not.include('请选择承办人')
            expect(wrapper.find('.matter-candidate-picker, .no-agent-recruitment').exists()).to.equal(false)
            expect(data.recommendedAgents.value).to.be.empty
            await wrapper.get('.matter-recommend-again').trigger('click'); await flushPromises()
            expect(counts()).to.deep.equal([2, 2, 2]); expect(new Set(keys).size).to.equal(2)
          }
          expect(wrapper.get('.matter-assignee-row').text()).to.include(b.displayName)
          expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 7文')
          expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
        } finally { wrapper.unmount(); data.dispose() }
      })
    }

    it(`reconciles the single assignee with team pages without replacing a manual choice or reissuing prices (${layout})`, async () => {
      const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/pair-both.json', import.meta.url), 'utf8'))
      const [a, b] = wire.candidates.data.items
      let page = { items: [a], nextAfterAgentId: a.agentId }
      const teamApi = {
        get: async () => { if (page instanceof Error) throw page; return page },
        execute: async req => {
          expect(req.method).to.equal('GET')
          return { schema: 'team-2', taskId: wire.task.id, taskVersion: '1', requirementRevision: '2', serverTimeMs: String(Date.now()),
            activePlan: false, maxMembers: 2, templates: [{ template: 'notice:1', slots: ['base','change'], sourceSlots: ['base','change'], goals: ['basis','notice'] }], files: [] }
        }
      }
      const { task, wrapper, data, counts } = await pendingHall(layout, wire, false, null, null, null, teamApi)
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        const snapshot = { taskId: task.id, taskVersion: task.taskVersion, items: [b], more: false }
        data.reconcileAssignees({ ...snapshot, taskVersion: '0' }); await Vue.nextTick()
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
        data.reconcileAssignees({ ...snapshot, items: [{ ...a, availability: 'unavailable' }, b] }); await Vue.nextTick()
        expect(wrapper.get('.matter-assignee-row').text()).to.include(a.displayName)
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
        data.reconcileAssignees({ ...snapshot, items: [a, b] }); await Vue.nextTick()
        await wrapper.get('.matter-agent-toggle').trigger('click')
        await wrapper.findAll('.matter-candidate-card').find(c => c.text().includes(b.displayName)).trigger('click')
        const dialog = wrapper.get('section.team dialog').element
        dialog.showModal = () => { dialog.open = true }
        dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new window.Event('close')) }
        const check = blocked => {
          expect(wrapper.get('.matter-assignee-row').text()).to.include(b.displayName)
          expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(blocked)
          expect(wrapper.get('.matter-quote').text()).to.include(blocked ? '请重新推荐或更换承办人' : '本次固定报价 7文')
          expect(wrapper.find('.matter-quote button').exists()).to.equal(!blocked)
          expect(data.assigneeCandidates.value[1].availability).to.equal(blocked ? 'unavailable' : 'online')
        }
        const refresh = async next => {
          page = next
          await wrapper.get('section.team header button:last-child').trigger('click'); await flushPromises()
        }
        await wrapper.get('section.team > button').trigger('click'); await flushPromises(); check(false)
        await refresh({ items: [a], nextAfterAgentId: null }); check(true)
        await refresh(Object.assign(new Error(), { status: 503 })); check(true)
        await refresh({ items: [a], nextAfterAgentId: a.agentId }); check(true)
        const checkRetired = () => {
          expect(wrapper.get('.matter-assignee-row').text()).to.include(b.displayName)
          expect(wrapper.get('.matter-quote').text()).to.include('人选已恢复，请重新取价。')
          expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
          expect(wrapper.get('.matter-quote button').text()).to.equal('重新取价')
        }
        await refresh(wire.candidates.data); checkRetired()
        await refresh({ items: [{ ...b, availability: 'unavailable' }], nextAfterAgentId: b.agentId }); check(true)
        await wrapper.get('section.team header button:first-child').trigger('click'); await flushPromises(); check(true)
        await wrapper.get('.matter-agent-toggle').trigger('click')
        const cards = wrapper.findAll('.matter-candidate-card')
        expect(cards.find(c => c.text().includes(b.displayName)).text()).not.to.include('本次固定报价')
        expect(cards.find(c => c.text().includes(a.displayName)).text()).to.include('本次固定报价 7文')
        expect(counts()).to.deep.equal([1, 1, 1])
        await wrapper.get('.matter-recommend-again').trigger('click'); await flushPromises(); checkRetired()
        expect(counts()).to.deep.equal([2, 2, 1])
        await wrapper.get('.matter-quote button').trigger('click'); await flushPromises(); check(false)
        expect(counts()).to.deep.equal([2, 2, 2])
      } finally { wrapper.unmount(); data.dispose() }
    })

    it(`renews only remaining providers after a manual switch without mixing old prices (${layout})`, async () => {
      const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/pair-both.json', import.meta.url), 'utf8'))
      const [a, b] = wire.candidates.data.items, batches = []
      wire.quoteFor = ids => {
        batches.push(ids)
        return { ...wire.quotes.data, quotes: wire.quotes.data.quotes.filter(q => ids.includes(q.agentId))
          .map(q => ({ ...q, quoteId: `${q.quoteId}-${batches.length}` })) }
      }
      const { task, wrapper, data, keys } = await pendingHall(layout, wire)
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        const choose = async agent => {
          await wrapper.get('.matter-agent-toggle').trigger('click')
          await wrapper.findAll('.matter-candidate-card').find(c => c.text().includes(agent.displayName)).trigger('click')
        }
        const update = async items => {
          data.reconcileAssignees({ taskId: task.id, taskVersion: task.taskVersion, items, more: false }); await Vue.nextTick()
        }
        await choose(a); await update([b]); await choose(b)
        expect(batches).to.deep.equal([[a.agentId, b.agentId]])
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
        await wrapper.get('.matter-quote button').trigger('click'); await flushPromises()
        expect(batches[1]).to.deep.equal([b.agentId])
        expect(data.budget.value.quotesByAgentId.size).to.equal(1)
        expect(data.budget.value.quotesByAgentId.get(b.agentId).quoteId).to.match(/-2$/)
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
        await update([a, b]); await choose(a)
        expect(wrapper.get('.matter-quote').text()).to.include('人选已恢复，请重新取价。')
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
        expect(batches).to.have.length(2)
        await wrapper.get('.matter-quote button').trigger('click'); await flushPromises()
        expect(batches[2]).to.deep.equal(batches[0])
        expect(new Set(keys).size).to.equal(3)
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
      } finally { wrapper.unmount(); data.dispose() }
    })

    it(`returns from an ineligible pair to the same manual single quote without signing or repricing (${layout})`, async () => {
      const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/pair-both.json', import.meta.url), 'utf8'))
      const calls = [], base = `/tasks/${wire.task.id}/team`
      const template = { template: 'notice:1', slots: ['base', 'change'], sourceSlots: ['base', 'change'], goals: ['basis', 'notice'] }
      const files = template.sourceSlots.map((name, i) => ({ name, fileId: `file${i}`, version: '1', sha256: 'a'.repeat(64) }))
      const teamApi = {
        get: async () => wire.candidates.data,
        execute: async req => {
          calls.push(req)
          const envelope = { schema: 'team-2', taskId: wire.task.id, serverTimeMs: String(Date.now()) }
          if (req.method === 'GET') return { ...envelope, taskVersion: '1', requirementRevision: '2', activePlan: false, maxMembers: 2, templates: [template], files }
          return { ...envelope, state: 'COMMITTED', operationId: 'preview', available: false, reasons: ['NOT_ELIGIBLE'], candidates: [] }
        }
      }
      const { task, data, wrapper, counts } = await pendingHall(layout, wire, false, null, null, null, teamApi)
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        await wrapper.get('.matter-agent-toggle').trigger('click')
        const chosen = wrapper.findAll('.matter-candidate-card').find(c => c.attributes('aria-pressed') === 'false')
        const name = chosen.get('strong').text()
        await chosen.trigger('click'); await flushPromises()
        const prices = data.budget.value.quotesByAgentId
        const dialog = wrapper.get('section.team dialog').element
        dialog.showModal = () => { dialog.open = true }
        dialog.close = value => { dialog.open = false; dialog.returnValue = value; dialog.dispatchEvent(new window.Event('close')) }
        await wrapper.get('section.team > button').trigger('click'); await flushPromises()
        const selects = () => wrapper.findAll('section.team select')
        await selects()[0].setValue(template.template)
        await selects()[1].setValue('0'); await selects()[2].setValue('1')
        await wrapper.get('section.team form').trigger('submit'); await flushPromises()
        expect(wrapper.get('section.team [role=alert]').text()).to.include('没有分工报价')
        await wrapper.get('section.team .single-quote').trigger('click'); await flushPromises()
        expect(dialog.open).to.equal(false)
        expect(document.activeElement).to.equal(wrapper.get('.matter-quote').element)
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 7文')
        expect(wrapper.get('.matter-assignee-row').text()).to.include('已选承办').and.include(name)
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
        expect(data.budget.value.quotesByAgentId).to.equal(prices)
        expect(counts()).to.deep.equal([1, 1, 1])
        expect(calls.map(r => [r.method, r.url])).to.deep.equal([['GET', base + '/options'], ['POST', base + '/previews']])
        expect(calls[1].data).to.deep.include({ mode: 'RECOMMENDED', preferences: [] })
        expect(calls[1].data.sources.map(s => s.fileId)).to.deep.equal(files.map(f => f.fileId))
      } finally { wrapper.unmount(); data.dispose() }
    })

    const mixedOffers = () => {
      const read = name => JSON.parse(readFileSync(new URL(`./fixtures/billing/hall-supply/pair-${name}.json`, import.meta.url), 'utf8'))
      const first = read('first'), both = read('both')
      // Separate observations: only A has evidence now, but only B had a quote in the first batch.
      const result = { ...first.recommend.data }
      const missingId = first.quotes.data.quotes.find(q => !q.amount).agentId
      const a = both.recommend.data.recommendations.find(item => item.agent.agentId === missingId)
      const b = result.recommendations.find(item => item.agent.agentId !== missingId)
      const { reason } = result.recommendations.find(item => !item.evidence.length)
      result.recommendations = [a, { ...b, evidence: [], reason }]
      const stale = { ...first, recommend: { ...first.recommend, data: result } }
      return { stale, first, both, a, b }
    }

    for (const manual of [false, true]) {
      it(`refreshes evidence when only an unmatched provider has a price (${layout}, ${manual ? 'manual' : 'default'})`, async () => {
        const { stale, first, both, a, b } = mixedOffers()
        const { task, wrapper, counts, changeSupply, data } = await pendingHall(layout, { ...stale, quotes: both.quotes })
        const row = () => wrapper.get('.matter-assignee-row')
        const confirm = () => wrapper.get('.matter-primary-action')
        const retry = '.matter-recommend-again'
        try {
          await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
          expect(row().text()).to.include('默认推荐').and.include(a.agent.name)
          expect(wrapper.find(retry).exists()).to.equal(false)
          changeSupply(first)
          await wrapper.get('.matter-quote button').trigger('click'); await flushPromises()
          expect(wrapper.get('.matter-quote').text()).to.include('匹配人选暂无报价')
          expect(row().text()).not.to.include('默认推荐')
          if (manual) await wrapper.get('.matter-candidate-card').trigger('click')
          expect(confirm().element.disabled).to.equal(true)
          expect(wrapper.findAll(retry)).to.have.length(1)
          expect(counts()).to.deep.equal([1, 1, 2])
          const prices = data.budget.value.quotesByAgentId
          await row().get(retry).trigger('click'); await flushPromises()
          expect(counts()).to.deep.equal([2, 2, 2])
          expect(data.budget.value.quotesByAgentId).to.equal(prices)
          expect(prices.get(b.agent.agentId).quoteId).to.equal(first.quotes.data.quotes.find(q => q.agentId === b.agent.agentId).quoteId)
          expect(prices.get(a.agent.agentId).state).to.equal('UNAVAILABLE')
          expect(row().text()).to.include(manual ? '已选承办' : '默认推荐').and.include(manual ? a.agent.name : b.agent.name)
          expect(wrapper.get('.matter-quote').text()).to.include(manual ? '暂不能承办此事项' : '本次固定报价 7文')
          expect(confirm().element.disabled).to.equal(manual)
          expect(wrapper.find(retry).exists()).to.equal(manual)
          expect(wrapper.getComponent(BountyPanel).emitted('assign-task')).to.equal(undefined)
        } finally { wrapper.unmount(); data.dispose() }
      })
    }

    for (const lexical of [false, true]) {
      it(`renews when only unmatched candidates have prices without switching a manual selection (${layout}, ${lexical ? 'lexical' : 'hybrid'})`, async () => {
        const { stale, both, a, b } = mixedOffers()
        if (lexical) lexicalOnly(stale.recommend.data)
        const { task, wrapper, keys, counts, changeSupply, data } = await pendingHall(layout, stale)
        const confirm = () => wrapper.get('.matter-primary-action')
        const quote = () => wrapper.get('.matter-quote')
        try {
          await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
          expect(quote().text()).to.include('匹配人选暂无报价')
          expect(quote().get('button').text()).to.equal('重新取价')
          expect(wrapper.findAll('.matter-recommend-again')).to.have.length(1)
          expect(wrapper.findAll('.matter-candidate-card[aria-pressed="true"]')).to.have.length(0)
          expect(confirm().element.disabled).to.equal(true)
          const cards = wrapper.findAll('.matter-candidate-card')
          expect(cards[0].text()).to.include(a.agent.name).and.include('暂不能承办')
          expect(cards[1].text()).to.include(b.agent.name).and.include('本次固定报价 7文')
          expect(counts()).to.deep.equal([1, 1, 1])
          if (lexical) {
            await cards[1].trigger('click')
            expect(quote().text()).to.include('本次固定报价 7文').and.not.include('匹配人选')
          }
          changeSupply(both)
          await quote().get('button').trigger('click'); await flushPromises()
          expect(counts()).to.deep.equal([1, 1, 2]); expect(new Set(keys).size).to.equal(2)
          const selected = lexical ? b.agent : a.agent
          expect(wrapper.get('.matter-assignee-row').text()).to.include(lexical ? '已选承办' : '默认推荐').and.include(selected.name)
          expect(data.budget.value.quotesByAgentId.get(selected.agentId).quoteId).to.equal(both.quotes.data.quotes.find(q => q.agentId === selected.agentId).quoteId)
          expect(quote().text()).to.include('本次固定报价 7文')
          expect(confirm().element.disabled).to.equal(false)
          expect(wrapper.find('.matter-send-status').exists()).to.equal(false)
        } finally { wrapper.unmount(); data.dispose() }
      })
    }

    it(`shows selected evidence and shares only identical matched reasons without repricing (${layout})`, async () => {
      const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/pair-both.json', import.meta.url), 'utf8'))
      const [first, second] = wire.recommend.data.recommendations
      const { task, data, wrapper, counts, changeSupply } = await pendingHall(layout, wire)
      const summary = () => wrapper.find('.matter-selected-evidence')
      const cards = () => wrapper.findAll('.matter-candidate-card')
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        expect(summary().text()).to.include(first.evidence[0].label).and.not.include('等 1 项')
        const initial = counts()
        await wrapper.get('.matter-agent-toggle').trigger('click')
        expect(summary().exists()).to.equal(false)
        expect(wrapper.get('.matter-advice-card').text().split(first.reason)).to.have.length(2)
        const id = wrapper.get('.matter-selected-reason').attributes('id')
        expect(id).to.be.a('string').and.not.empty
        expect(cards()).to.have.length(2)
        for (const card of cards()) {
          expect(card.attributes('aria-describedby')).to.equal(id)
          expect(card.text()).to.include('通知核对').and.include('本次固定报价 7文')
        }
        await cards()[1].trigger('click')
        expect(summary().text()).to.include(second.evidence[0].label)
        expect(counts()).to.deep.equal(initial)
        const updated = JSON.parse(JSON.stringify(wire))
        const chosen = updated.recommend.data.recommendations[1]
        chosen.reason = '可协助校对两版通知。'
        chosen.evidence.unshift({ ...second.evidence[0], id: 'skill:revision', label: '版本比对' })
        changeSupply(updated)
        await data.loadTaskRecommendations(task, { refresh: true }); await flushPromises()
        expect(summary().text()).to.include('版本比对 等 2 项')
        await wrapper.get('.matter-agent-toggle').trigger('click')
        expect(cards()[0].text()).to.include(first.reason).and.not.include('版本比对')
        expect(cards()[1].text()).to.include(chosen.reason).and.include('版本比对').and.include('通知核对')
        expect(cards().every(card => !card.attributes('aria-describedby'))).to.equal(true)
        expect(counts()[2]).to.equal(initial[2])
      } finally { wrapper.unmount(); data.dispose() }
    })

    const refreshManualChoice = async lexical => {
      const read = name => JSON.parse(readFileSync(new URL(`./fixtures/billing/hall-supply/pair-${name}.json`, import.meta.url), 'utf8'))
      const first = read('first'), both = read('both')
      if (lexical) lexicalOnly(first.recommend.data)
      expect(first.task).to.deep.equal(both.task)
      const { task, data, wrapper, keys, counts, changeSupply } = await pendingHall(layout, first)
      const row = () => wrapper.get('.matter-assignee-row')
      const confirm = () => wrapper.get('.matter-primary-action')
      const retry = () => wrapper.find('.matter-recommend-again')
      const chosen = first.recommend.data.recommendations.find(item => !item.evidence.length)
      const id = chosen.agent.agentId
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        expect(row().text()).to.include('默认推荐').and.include('Agent-b')
        expect(retry().exists()).to.equal(lexical)
        await wrapper.get('.matter-agent-toggle').trigger('click')
        await wrapper.findAll('.matter-candidate-card').find(card => card.get('strong').text() === chosen.agent.name).trigger('click')
        expect(row().text()).to.include('已选承办').and.include(chosen.agent.name)
        expect(wrapper.find('.matter-selected-evidence').exists()).to.equal(false)
        expect(wrapper.get('.matter-selected-reason').text()).to.equal(chosen.reason)
        expect(wrapper.findAll('.matter-recommend-again')).to.have.length(1)
        expect(wrapper.find('.matter-candidates').exists()).to.equal(false)
        expect(confirm().element.disabled).to.equal(true)
        const prices = data.budget.value.quotesByAgentId
        expect(counts()).to.deep.equal([1, 1, 1])
        changeSupply(both)
        await retry().trigger('click'); await flushPromises()
        expect(retry().exists()).to.equal(false)
        expect(row().text()).to.include('已选承办').and.include(chosen.agent.name)
        expect(wrapper.get('.matter-selected-reason').text()).to.equal(both.recommend.data.recommendations.find(item => item.agent.agentId === id).reason)
        expect(wrapper.findAll('.matter-candidate-card')).to.have.length(2)
        expect(wrapper.get('.matter-candidate-card[aria-pressed="true"]').text()).to.include(chosen.agent.name)
        expect(data.budget.value.quotesByAgentId).to.equal(prices)
        expect(counts()).to.deep.equal([2, 2, 1])
        expect(wrapper.get('.matter-quote').text()).to.include('暂不能承办此事项')
        expect(confirm().element.disabled).to.equal(true)
        await wrapper.get('.matter-quote button').trigger('click'); await flushPromises()
        expect(counts()).to.deep.equal([2, 2, 2]); expect(new Set(keys).size).to.equal(2)
        expect(data.budget.value.quotesByAgentId.get(id).quoteId).to.equal(both.quotes.data.quotes.find(q => q.agentId === id).quoteId)
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 7文')
        expect(confirm().text()).to.include(chosen.agent.name); expect(confirm().element.disabled).to.equal(false)
        expect(wrapper.find('.matter-send-status').exists()).to.equal(false)
      } finally { wrapper.unmount(); data.dispose() }
    }
    it(`refreshes a manual choice without evidence in a partial match before explicit repricing (${layout})`, () => refreshManualChoice(false))
    it(`reopens comparison on lexical retry without replacing the manual choice or quote (${layout})`, () => refreshManualChoice(true))

    it(`keeps manual offers during a search outage and recovers without requoting (${layout})`, async () => {
      const ready = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/two-installed.json', import.meta.url), 'utf8'))
      const result = ready.recommend.data
      const reason = '未检索到该候选的相关能力依据。'
      const unavailable = { ...ready, recommend: { ...ready.recommend, data: { ...result, state: 'DEGRADED', retrievalMode: 'UNAVAILABLE',
        degradedReasons: ['CAPABILITY_INDEX_INCOMPLETE'], recommendations: result.recommendations.map(row => ({ ...row, reason, evidence: [] })) } } }
      const { task, data, wrapper, counts, changeSupply } = await pendingHall(layout, unavailable)
      const row = () => wrapper.get('.matter-assignee-row')
      const confirm = () => wrapper.get('.matter-primary-action')
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        expect(counts()).to.deep.equal([1, 1, 1])
        expect(row().text()).to.include('暂不能推荐，可手选').and.not.include('默认推荐')
        expect(wrapper.findAll('.matter-recommend-again')).to.have.length(1)
        expect(wrapper.find('.matter-recommendation').exists()).to.equal(false)
        expect(wrapper.text()).not.to.include(reason).and.not.include('CAPABILITY_INDEX_INCOMPLETE')
        const cards = wrapper.findAll('.matter-candidate-card')
        expect(cards).to.have.length(2)
        for (const card of cards) expect(card.text()).to.include('本次固定报价 4文')
        expect(confirm().element.disabled).to.equal(true)
        const quotes = data.budget.value.quotesByAgentId
        await cards.find(card => card.get('strong').text() === 'Agent-b').trigger('click')
        expect(row().text()).to.include('已选承办').and.include('Agent-b')
        expect(wrapper.text()).not.to.include(reason)
        expect(confirm().element.disabled).to.equal(false)
        expect(counts()).to.deep.equal([1, 1, 1])
        changeSupply(ready)
        await row().get('.matter-recommend-again').trigger('click'); await flushPromises()
        expect(counts()).to.deep.equal([2, 2, 1])
        expect(data.budget.value.quotesByAgentId).to.equal(quotes)
        expect(wrapper.find('.matter-recommend-again').exists()).to.equal(false)
        expect(row().text()).to.include('已选承办').and.include('Agent-b')
        expect(wrapper.findAll('.matter-candidate-card')).to.have.length(2)
        expect(wrapper.get('.matter-selected-reason').text()).to.equal(result.recommendations[1].reason)
        expect(confirm().text()).to.include('Agent-b')
      } finally { wrapper.unmount(); data.dispose() }
    })

    it(`recovers an interrupted first detail read from the pending order without replaying its quote (${layout})`, async () => {
      const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/before-confirm.json', import.meta.url), 'utf8'))
      const { task, data, wrapper, counts } = await pendingHall(layout, wire, true)
      try {
        await flushPromises()
        await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        expect(counts()).to.deep.equal([1, 0, 1])
        expect(wrapper.get('.matter-recommendation').text()).to.include('重新推荐')
        expect(wrapper.findAll('.matter-candidate-card')).to.have.length(2)
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(true)
        await wrapper.get('.matter-recommendation button').trigger('click'); await flushPromises()
        expect(counts()).to.deep.equal([2, 1, 1])
        expect(wrapper.find('.matter-recommendation').exists()).to.equal(false)
        expect(wrapper.get('.matter-assignee-row').text()).to.include('默认推荐')
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 1文')
        expect(wrapper.get('.matter-primary-action').element.disabled).to.equal(false)
      } finally { wrapper.unmount(); data.dispose() }
    })

    const saveWhileRecommended = async lexical => {
      const read = name => JSON.parse(readFileSync(new URL(`./fixtures/billing/hall-supply/${name}.json`, import.meta.url), 'utf8'))
      const before = read('before-confirm'), after = read('after-baseline')
      const text = '读书会通知核对', writes = [], reads = [], reply = deferred()
      if (lexical) lexicalOnly(before.recommend.data)
      for (const batch of [before, after]) Object.assign(batch.task, { title: text, description: text })
      const view = { taskId: before.task.id, taskVersion: '0', requirementRevision: '1', title: text, description: text,
        attachments: ['base', 'change'].map(fileId => ({ fileId, version: 1 })), confirmedScope: null,
        scopeOptions: [{ capabilityId: 'notice.check', capabilityVersion: '1', fields: {} }] }
      const api = {
        get: async (url, params, options) => {
          reads.push({ url, params, key: options.headers?.['Idempotency-Key'] })
          if (params?.includeScopeOptions) return view
          return { ...view, taskVersion: '1', requirementRevision: '2', confirmedScope: writes[0].body.scopeConfirmation }
        },
        put: async (url, body, options) => {
          writes.push({ url, body, key: options.headers['Idempotency-Key'] })
          return reply.promise
        }
      }
      const path = '/tasks/1/requirements/edit'
      const { task, data, wrapper, keys, counts, changeSupply } = await pendingHall(layout, before, false, null, api)
      const settle = async () => { await new Promise(resolve => setImmediate(resolve)); await Vue.nextTick() }
      const dialog = window.HTMLDialogElement.prototype, { showModal, close } = dialog
      dialog.showModal = function () { this.open = true }; dialog.close = function () { this.open = false }
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await settle()
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 1文')
        await wrapper.get('.matter-scope-trigger').trigger('click'); await settle()
        const form = document.querySelector('dialog.requirement-edit-dialog'), choice = form.querySelector('.scope-only button')
        expect(reads).to.deep.equal([{ url: path, params: { includeScopeOptions: true }, key: undefined }])
        expect(choice.getAttribute('aria-pressed')).to.equal('false')
        choice.click(); await Vue.nextTick()
        expect(choice.getAttribute('aria-pressed')).to.equal('true')
        const consent = form.querySelector('.requirement-scope > .scope-check input'), save = form.querySelector('.requirement-edit-save')
        expect(form.querySelector('textarea').value).to.equal(text)
        expect(save.disabled).to.equal(true); expect(consent.checked).to.equal(false)
        const files = form.querySelectorAll('fieldset input[type=checkbox]')
        expect(files).to.have.length(2)
        for (const file of files) { expect(file.checked).to.equal(false); file.click(); await Vue.nextTick() }
        consent.click(); await Vue.nextTick(); save.click(); await settle()
        expect(writes).to.have.length(1); expect(writes[0].url).to.equal(path)
        expect(writes[0].body).to.include({ expectedTaskVersion: '0', expectedRequirementRevision: '1' })
        expect(writes[0].body.scopeConfirmation.workItems[0].inputRefs).to.deep.equal(['base@1', 'change@1'])
        const confirm = () => wrapper.get('.matter-primary-action').element
        const lost = layout === 'portrait-command'
        await data.loadTaskDetail(); await settle()
        expect(confirm().disabled).to.equal(true)
        const checkRetryLocked = async () => {
          if (!lexical) return
          const retry = wrapper.get('.matter-recommendation button').element
          expect(retry.disabled).to.equal(true); retry.click(); await settle()
        }
        await checkRetryLocked()
        expect(counts()).to.deep.equal([2, 1, 1])
        if (lost) {
          reply.reject(new Error('reply lost')); await settle()
          await data.loadTaskDetail(); await settle()
          expect(confirm().disabled).to.equal(true); expect(choice.disabled || choice.closest('fieldset').disabled).to.equal(true)
          await checkRetryLocked()
          expect(counts()).to.deep.equal([3, 1, 1]); expect(reads).to.have.length(1)
          changeSupply(after)
          Array.from(form.querySelectorAll('button')).find(b => b.textContent === '查询保存结果').click()
        } else {
          changeSupply(after)
          reply.resolve({ ...view, taskVersion: '1', requirementRevision: '2', confirmedScope: writes[0].body.scopeConfirmation })
        }
        await settle()
        expect(reads).to.have.length(lost ? 2 : 1)
        if (lost) expect(reads[1]).to.deep.equal({ url: path, params: undefined, key: writes[0].key })
        expect(writes).to.have.length(1); expect(form.isConnected).to.equal(false)
        expect(counts()).to.deep.equal([lost ? 4 : 3, 2, 2]); expect(new Set(keys).size).to.equal(2)
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 7文')
        expect(confirm().disabled).to.equal(false)
      } finally {
        wrapper.unmount(); data.dispose()
        if (showModal) dialog.showModal = showModal; else delete dialog.showModal
        if (close) dialog.close = close; else delete dialog.close
      }
    }
    it(`keeps a scope save locked through a detail refresh and reprices only after its receipt (${layout})`, () => saveWhileRecommended(false))
    it(`blocks lexical retry until the scope save is resolved (${layout})`, () => saveWhileRecommended(true))

    it(`holds both refused targets through a failed ranking and only reopens a rechecked offer (${layout})`, async () => {
      const read = () => JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/two-installed.json', import.meta.url), 'utf8'))
      const both = read(), taskId = both.task.id, sent = []
      const [a, b] = both.quotes.data.quotes
      const api = createApi('/agent'), authStore = { authorizationGeneration: 1, token: async () => 'synthetic-test-only' }
      const rejection = JSON.parse(readFileSync(new URL('./fixtures/billing/point-not-ready.json', import.meta.url), 'utf8'))
      const scope = createHydratedIdentityScope({ id: 'owner-a', tenantId: 'tenant-a' }, 'client-a')
      const storage = window.localStorage, store = createPointAndStartIntentStore({ storage, scope, taskId })
      const checks = [], savedFetch = globalThis.fetch
      const pointApi = {
        get: async (url, query, options) => {
          if (url.endsWith('/requirements/current')) return { taskId, taskVersion: '1', requirementRevision: '2', title: '核对活动通知',
            description: null, contentSha256: 'a'.repeat(64), source: 'SCOPED' }
          if (url.endsWith('/request')) {
            checks.push({ url, key: options.headers['Idempotency-Key'] })
            throw Object.assign(new Error('not found'), { status: 404, code: 'ASSIGNMENT_OPERATION_UNAVAILABLE' })
          }
          return both.task
        },
        create: (url, body, options) => api.create(url, body, { ...options, authStore, rum: false })
      }
      const { task, data, wrapper, counts, changeSupply } = await pendingHall(layout, both, false, pointApi)
      const click = async control => { await control.trigger('click'); await new Promise(resolve => setImmediate(resolve)); await Vue.nextTick() }
      const confirm = () => wrapper.get('.matter-primary-action')
      const retry = () => wrapper.get('.matter-recommend-again')
      const choose = async name => {
        if (!wrapper.find('.matter-candidate-card').exists()) await click(wrapper.get('.matter-agent-toggle'))
        await click(wrapper.findAll('.matter-candidate-card').find(card => card.get('strong').text() === name))
      }
      const refused = name => {
        expect(wrapper.get('.matter-assignee-row').text()).to.include('已选承办').and.include(name)
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 4文').and.include('本次未预占费用')
        expect(wrapper.text()).to.include('暂不能接单')
        expect(confirm().element.disabled).to.equal(true)
        expect(wrapper.findAll('.matter-recommend-again')).to.have.length(1)
      }
      try {
        expect(store.read().state).to.equal('ABSENT')
        globalThis.fetch = async (url, config) => {
          const requestId = config.headers['X-Request-Id']
          sent.push({ url, body: JSON.parse(config.body).data, key: config.headers['Idempotency-Key'] })
          // A real business refusal twice, then the same code on an unrelated request is not a receipt.
          const response = sent.length === 3 ? rejection : { ...rejection, requestId }
          return new Response(JSON.stringify(response), { status: 409,
            headers: { 'content-type': 'application/json', 'x-request-id': requestId } })
        }
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        const quotes = data.budget.value.quotesByAgentId
        expect(confirm().text()).to.include('Agent-a')
        await click(confirm()); refused('Agent-a')
        expect(document.activeElement).to.equal(retry().element)
        expect(data.assigneeCandidates.value[0].availability).to.equal('unavailable')
        expect(data.recommendedAgents.value[0].availability).to.equal('unavailable')
        await click(confirm()); expect(sent).to.have.length(1)
        await choose('Agent-b'); expect(confirm().element.disabled).to.equal(false)
        expect(wrapper.text()).not.to.include('本次未预占费用')
        await click(confirm()); refused('Agent-b')
        await choose('Agent-a'); refused('Agent-a')
        expect(counts()).to.deep.equal([1, 1, 1])
        changeSupply({ ...both, recommend: { data: null } }); await click(retry())
        expect(data.recommendationState.value.state).to.equal('ERROR'); refused('Agent-a')
        expect(data.assigneeCandidates.value.map(row => row.availability)).to.deep.equal(['unavailable', 'unavailable'])
        const partial = read(); partial.recommend.data.recommendations[0].agent.status = 'unavailable'
        changeSupply(partial); await click(retry())
        expect(confirm().element.disabled).to.equal(true)
        expect(wrapper.get('.matter-assignee-row').text()).to.include('Agent-a')
        expect(wrapper.get('.matter-quote').text()).not.to.include('未预占')
        expect(wrapper.text()).to.include('暂不能接单')
        changeSupply(both); await click(retry())
        expect(wrapper.find('.matter-recommend-again').exists()).to.equal(false)
        expect(confirm().element.disabled).to.equal(false); expect(confirm().text()).to.include('Agent-a')
        expect(counts()).to.deep.equal([4, 4, 1]); expect(data.budget.value.quotesByAgentId).to.equal(quotes)
        expect(sent).to.have.length(2); await click(confirm())
        expect(sent.map(s => s.body.targetAgentId)).to.deep.equal([a.agentId, b.agentId, a.agentId])
        expect(sent.map(s => s.body.quoteId)).to.deep.equal([a.quoteId, b.quoteId, a.quoteId])
        expect(new Set(sent.map(s => s.key)).size).to.equal(3)
        expect(sent.every(s => s.url.endsWith(`/agent/tasks/${taskId}/point-and-deliberate`))).to.equal(true)
        expect(wrapper.get('.matter-send-status').text()).to.include('请先查询')
        expect(wrapper.text()).not.to.include('本次未预占费用')
        expect(wrapper.find('.matter-primary-action').exists()).to.equal(false)
        expect(store.read().record.key).to.equal(sent[2].key)
        await click(wrapper.get('.matter-send-actions button'))
        expect(checks).to.deep.equal([{ url: `/tasks/${taskId}/point-and-deliberate/request`, key: sent[2].key }])
        expect(sent).to.have.length(3); expect(store.read().record.key).to.equal(sent[2].key)
        expect(wrapper.text()).not.to.include('本次未预占费用')
      } finally {
        globalThis.fetch = savedFetch; wrapper.unmount(); data.dispose()
        if (sent.some(s => s.key === store.read().record?.key)) storage.removeItem(`cyf.juyiting.point-and-start.v1.${encodeURIComponent(scope)}.${taskId}`)
      }
    })

    it(`prefers a ready offer over unavailable but allows offline and busy offers (${layout})`, async () => {
      const wire = JSON.parse(readFileSync(new URL('./fixtures/billing/hall-supply/two-installed.json', import.meta.url), 'utf8'))
      const [first, second] = wire.recommend.data.recommendations
      first.agent.status = 'unavailable'; second.agent.status = 'offline'
      const { task, data, wrapper, counts } = await pendingHall(layout, wire)
      const confirm = () => wrapper.get('.matter-primary-action')
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        expect(confirm().text()).to.include('Agent-b'); expect(confirm().element.disabled).to.equal(false)
        expect(wrapper.text()).not.to.include('本次未预占费用')
        second.agent.status = 'busy'
        await wrapper.get('.matter-recommend-again').trigger('click'); await flushPromises()
        expect(confirm().text()).to.include('Agent-b'); expect(confirm().element.disabled).to.equal(false)
        expect(wrapper.text()).to.include('忙碌')
        second.agent.status = 'unavailable'
        await wrapper.get('.matter-recommend-again').trigger('click'); await flushPromises()
        expect(confirm().element.disabled).to.equal(true)
        expect(wrapper.get('.matter-assignee-row').text()).not.to.include('默认推荐')
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 4文').and.not.include('未预占')
        expect(counts()).to.deep.equal([3, 3, 1])
      } finally { wrapper.unmount(); data.dispose() }
    })

    it(`keeps a withdrawn manual choice until the buyer switches to the other equal-price provider (${layout})`, async () => {
      const read = name => JSON.parse(readFileSync(new URL(`./fixtures/billing/hall-supply/${name}.json`, import.meta.url), 'utf8'))
      const both = read('two-installed'), remaining = read('one-remaining')
      const [a, oldB] = both.quotes.data.quotes, b = remaining.quotes.data.quotes.find(q => q.state === 'AVAILABLE')
      expect(b.agentId).to.equal(oldB.agentId); expect(b.quoteId).not.to.equal(oldB.quoteId)
      const taskId = both.task.id, path = `/tasks/${taskId}`, sent = [], checks = []
      const scope = createHydratedIdentityScope({ id: 'owner-a', tenantId: 'tenant-a' }, 'client-a')
      const storage = window.localStorage, store = createPointAndStartIntentStore({ storage, scope, taskId })
      const projection = { schemaVersion: 2, taskId, targetAgentId: b.agentId, requirementRevision: '2', assignmentRevision: '2',
        taskVersion: '2', grantId: 'grant-choice', grantVersion: '1', grantState: 'ACTIVE', permittedOperations: ['DELIBERATE'], inputs: [],
        bootstrapId: 'boot-choice', bootstrapState: 'PENDING', stateVersion: '1', initialOperation: 'DELIBERATE', conversationId: null,
        initialRequestId: null, currentAssignment: true }
      const pointApi = {
        get: async (url, query, options) => {
          if (url === `${path}/requirements/current`) return { taskId, taskVersion: '1', requirementRevision: '2', title: '核对活动通知',
            description: null, contentSha256: 'a'.repeat(64), source: 'SCOPED' }
          if (url === path) return remaining.task
          checks.push({ url, key: options.headers['Idempotency-Key'] }); return projection
        },
        create: async (url, body, options) => {
          sent.push({ url, body, key: options.headers['Idempotency-Key'] })
          if (body.targetAgentId === a.agentId) throw Object.assign(new Error('withdrawn'), { status: 409, code: 'TASK_QUOTE_UNAVAILABLE' })
          return projection
        }
      }
      const { task, data, wrapper, keys, counts, changeSupply } = await pendingHall(layout, both, false, pointApi)
      const click = async control => { await control.trigger('click'); await new Promise(resolve => setImmediate(resolve)); await Vue.nextTick() }
      const confirm = () => wrapper.get('.matter-primary-action')
      const choose = async name => {
        await click(wrapper.get('.matter-agent-toggle'))
        const cards = wrapper.findAll('.matter-candidate-card')
        expect(cards).to.have.length(2)
        await click(cards.find(card => card.get('strong').text() === name))
        expect(wrapper.get('.matter-assignee-row').text()).to.include('已选承办').and.include(name)
      }
      const body = quote => ({ targetAgentId: quote.agentId, expectedTaskVersion: '1', requirementRevision: '2',
        quoteId: quote.quoteId, recommendationId: quote.recommendationId })
      try {
        await flushPromises(); await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        await choose('Agent-a')
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 4文')
        expect(sent).to.be.empty; changeSupply(remaining); await click(confirm())
        expect(sent.map(v => v.body)).to.deep.equal([body(a)])
        expect(wrapper.get('.matter-quote').text()).to.include('原报价已失效')
        expect(confirm().element.disabled).to.equal(true); expect(counts()).to.deep.equal([1, 1, 1])
        await click(wrapper.get('.matter-quote button'))
        expect(wrapper.get('.matter-assignee-row').text()).to.include('已选承办').and.include('Agent-a')
        expect(wrapper.get('.matter-quote').text()).not.to.include('4文')
        expect(confirm().element.disabled).to.equal(true)
        await choose('Agent-b')
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 4文')
        expect(confirm().element.disabled).to.equal(false); expect(sent).to.have.length(1); expect(checks).to.be.empty
        expect(counts()).to.deep.equal([1, 1, 2]); expect(new Set(keys).size).to.equal(2)
        await click(confirm())
        expect(sent.map(v => v.body)).to.deep.equal([body(a), body(b)])
        expect(sent.map(v => v.url)).to.deep.equal(Array(2).fill(`${path}/point-and-deliberate`))
        expect(sent[1].key).not.to.equal(sent[0].key); expect(store.read().record.body).to.deep.equal(body(b))
        expect(checks).not.to.be.empty
        for (const check of checks) expect(check).to.deep.equal({ url: `${path}/point-and-deliberate/request`, key: sent[1].key })
      } finally {
        wrapper.unmount(); data.dispose()
        if (sent.some(v => v.key === store.read().record?.key)) storage.removeItem(`cyf.juyiting.point-and-start.v1.${encodeURIComponent(scope)}.${taskId}`)
      }
    })

    it(`requires a second explicit confirmation after a remote scope edit reprices the same order (${layout})`, async () => {
      const read = name => JSON.parse(readFileSync(new URL(`./fixtures/billing/hall-supply/${name}.json`, import.meta.url), 'utf8'))
      const before = read('before-confirm'), after = read('after-baseline'), posts = [], preflight = []
      const pointApi = {
        get: async path => {
          preflight.push(path)
          return path.endsWith('/requirements/current') ? { taskId: after.task.id, taskVersion: '1', requirementRevision: '2',
            title: '核对活动通知', description: null, contentSha256: 'a'.repeat(64), source: 'SCOPED' } : after.task
        },
        create: async (path, body) => {
          posts.push({ path, body })
          throw Object.assign(new Error('withdrawn'), { status: 409, code: 'TASK_QUOTE_UNAVAILABLE' })
        }
      }
      const { task, data, wrapper, keys, counts, changeSupply } = await pendingHall(layout, before, false, pointApi)
      const confirm = () => wrapper.get('.matter-primary-action')
      const click = async control => {
        await control.trigger('click')
        // Drain the entire preflight → detail → ranking/price chain, not just the first render.
        await new Promise(resolve => setImmediate(resolve))
        await Vue.nextTick()
      }
      const lag = layout === 'landscape-map'
      try {
        await flushPromises()
        await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 1文')
        if (!lag) changeSupply(after)
        await click(confirm())
        expect(preflight).to.deep.equal([`/tasks/${task.id}/requirements/current`])
        if (lag) {
          for (let n = 2; n <= 3; n++) {
            expect(counts()).to.deep.equal([n, 1, 1])
            expect(confirm().element.disabled).to.equal(true)
            expect(wrapper.find('.matter-quote').exists()).to.equal(false)
            expect(data.recommendationState.value.state).to.equal('STALE')
            if (n === 3) changeSupply(after)
            await click(wrapper.get('.matter-recommendation button'))
          }
        }
        expect(data.recommendationState.value.state).to.equal('READY')
        expect(data.budget.value.state).to.equal('READY')
        expect(counts()).to.deep.equal([lag ? 4 : 2, 2, 2])
        expect(new Set(keys).size).to.equal(2)
        expect(posts).to.be.empty
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 7文')
        expect(confirm().element.disabled).to.equal(false)
        await click(confirm())
        const selected = after.quotes.data.quotes.find(q => q.state === 'AVAILABLE')
        expect(posts).to.deep.equal([{ path: `/tasks/${task.id}/point-and-deliberate`, body: {
          expectedTaskVersion: '1', requirementRevision: '2', targetAgentId: selected.agentId,
          quoteId: selected.quoteId, recommendationId: selected.recommendationId
        } }])
        expect(confirm().element.disabled).to.equal(true)
        expect(wrapper.get('.matter-quote').text()).to.include('原报价已失效')
      } finally { wrapper.unmount(); data.dispose() }
    })

    it(`rechecks a previously matched but entirely unpriced roster through the hall controls (${layout})`, async () => {
      const read = prefix => JSON.parse(readFileSync(new URL(`./fixtures/billing/${prefix}hall-inline.json`, import.meta.url), 'utf8'))
      const { task, data, wrapper, keys, counts, changeSupply } = await pendingHall(layout, read(''))
      const click = async selector => { await wrapper.get(selector).trigger('click'); await flushPromises() }
      const retry = '.matter-recommend-again', renew = '.matter-quote button'
      const confirm = () => wrapper.get('.matter-primary-action')
      try {
        await flushPromises()
        await wrapper.vm.$.setupState.openPendingTaskDetail(task); await flushPromises()
        expect(counts()).to.deep.equal([1, 1, 1])
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 4文')
        expect(wrapper.find(retry).exists()).to.equal(false)
        changeSupply(read('off-')); await click(renew)
        expect(counts()).to.deep.equal([1, 1, 2])
        expect(confirm().element.disabled).to.equal(true)
        expect(wrapper.get('.matter-assignee-row').text()).to.include('暂无可用报价')
        const manual = layout === 'portrait-command'
        if (manual) await click('.matter-candidate-card')
        const selected = wrapper.get('.matter-assignee-row').text()
        await click(retry)
        expect(counts()).to.deep.equal([2, 2, 2])
        expect(data.recommendationState.value.state).to.equal('NO_MATCH')
        changeSupply(read('on-')); await click(retry)
        expect(counts()).to.deep.equal([3, 3, 2])
        expect(data.recommendationState.value.state).to.equal('READY')
        expect(wrapper.get('.matter-assignee-row').text()).to.equal(selected)
        expect(confirm().element.disabled).to.equal(true)
        await click(renew)
        expect(counts()).to.deep.equal([3, 3, 3]); expect(new Set(keys).size).to.equal(3)
        expect(wrapper.find(retry).exists()).to.equal(false)
        expect(wrapper.get('.matter-quote').text()).to.include('本次固定报价 4文')
        expect(wrapper.get('.matter-assignee-row').text()).to.include(manual ? '已选承办' : '默认推荐')
        expect(confirm().element.disabled).to.equal(false)
        expect(wrapper.getComponent(BountyPanel).emitted('assign-task')).to.equal(undefined)
      } finally { wrapper.unmount(); data.dispose() }
    })
  }

  for (const layout of ['portrait-command', 'landscape-map']) {
    it(`loads the task list when returning from a direct home detail (${layout})`, async () => {
      const mode = Vue.ref(layout)
      const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
      const mocks = createActualHallMocks({ mode, mounts: { library: 0, archive: 0 }, counters, actualBountyPanel: BountyPanel })
      const originalData = mocks.useHallData
      const task = { id: 'pending-return', title: '返回后应展示的事项', status: 'open', requiredAbilities: [] }
      let data
      mocks.useHallData = bindings => {
        data = originalData(bindings)
        data.tasks = Vue.ref([])
        data.taskKeyword = Vue.ref('返回')
        data.taskStatusFilter = Vue.ref('pending_assignment')
        data.loadTasks = async () => { counters.loads.tasks += 1; data.tasks.value = [task] }
        return data
      }
      const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
      try {
        await flushPromises()
        const state = wrapper.vm.$.setupState
        await state.openPendingTaskDetail(task)
        await flushPromises()
        expect(counters.loads.tasks).to.equal(0)
        expect(wrapper.find('.bounty-modal').text()).to.include(task.title)
        await wrapper.get('.bounty-back-button').trigger('click')
        await flushPromises()
        expect(wrapper.find('.bounty-modal').exists()).to.equal(false)
        expect(counters.loads.tasks).to.equal(1)
        expect(data.tasks.value.map(row => row.id)).to.deep.equal([task.id])
        expect(wrapper.get('.task-card').text()).to.include(task.title)
        expect(data.taskKeyword.value).to.equal('返回')
        expect(data.taskStatusFilter.value).to.equal('pending_assignment')
        expect(state.selectedTask).to.equal(null)
        await state.selectTask(null)
        expect(counters.loads.tasks).to.equal(1)
      } finally { wrapper.unmount() }
    })
  }

  it('W05 restores exact overview refs and canonical tasks without reloading filtered task lists', async () => {
    const mode = Vue.ref('portrait-command')
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode, mounts: { library: 0, archive: 0 }, counters })
    const openedTasks = []
    mocks.HallOverview = Vue.defineComponent({ setup: () => () => Vue.h('section', { class: 'w05-messages' }, '来源列表') })
    mocks.HallDraftEditor = Vue.defineComponent({
      props: ['initialRef'],
      setup: props => () => Vue.h('section', { class: 'w05-restored-draft' }, `${props.initialRef.sourceType}:${props.initialRef.sourceId}`)
    })
    mocks.BountyPanel = Vue.defineComponent({
      setup (_props, { expose }) {
        expose({ openTask: task => openedTasks.push(task) })
        return () => Vue.h('section', { class: 'w05-original-task' }, '原悬赏入口')
      }
    })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      state.openPanel('messages')
      await Vue.nextTick()
      const source = wrapper.find('.w05-messages').element
      expect(state.openOverviewItem({ sourceType: 'DRAFT', sourceId: 'draft-exact' })).to.equal(true)
      await Vue.nextTick()
      expect(wrapper.find('.w05-restored-draft').text()).to.equal('DRAFT:draft-exact')
      expect(source.hasAttribute('inert')).to.equal(true)
      state.returnPanel()
      await Vue.nextTick()
      expect(wrapper.find('.w05-messages').element).to.equal(source)
      expect(source.hasAttribute('inert')).to.equal(false)
      const canonical = { id: 'task-outside-filter', title: '原榜文', status: 'assigned' }
      expect(await state.openOverviewTask(canonical)).to.equal(true)
      expect(openedTasks).to.deep.equal([canonical])
      expect(state.selectedTask.id).to.equal('task-outside-filter')
      expect(counters.loads.tasks).to.equal(0)
      expect(state.panelFrames).to.deep.equal(['messages', 'tasks'])
      expect(wrapper.findAll('[role="dialog"]')).to.have.length(1)
    } finally { wrapper.unmount() }
  })

  it('W04 returns from treasure to the same source pane, focus and unsaved text without resetting chat', async () => {
    const mode = Vue.ref('portrait-command')
    const mounts = { library: 0, archive: 0 }
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode, mounts, counters })
    let publicResets = 0
    const makeChatContext = mocks.useHallChatContext
    mocks.useHallChatContext = () => ({ ...makeChatContext(), resetToPublic: () => { publicResets += 1 } })
    const SourcePane = Vue.defineComponent({
      setup () {
        const text = Vue.ref('尚未保存的来源编辑')
        return () => Vue.h('section', { class: 'w04-source' }, [
          Vue.h('textarea', { value: text.value, onInput: event => { text.value = event.target.value } }),
          Vue.h('button', { class: 'w04-source-trigger' }, '取资料')
        ])
      }
    })
    mocks.BountyPanel = SourcePane
    mocks.PersonalWorkspace = Vue.defineComponent({ setup: () => () => Vue.h('section', { class: 'w04-files' }, '资料列表') })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      state.openPanel('tasks')
      await Vue.nextTick()
      const source = wrapper.find('.w04-source').element
      const trigger = wrapper.find('.w04-source-trigger').element
      trigger.focus()
      wrapper.find('.floating-panel').element.scrollTop = 91
      state.openBabaoBox()
      await Vue.nextTick()
      expect(state.panelFrames).to.deep.equal(['tasks', 'treasure'])
      expect(source.getAttribute('inert')).to.equal('')
      expect(source.getAttribute('aria-hidden')).to.equal('true')
      expect(wrapper.findAll('[role="dialog"]')).to.have.length(1)
      mode.value = 'landscape-map'
      await Vue.nextTick()
      state.returnPanel()
      await Vue.nextTick()
      expect(wrapper.find('.w04-source').element).to.equal(source)
      expect(wrapper.find('.w04-source textarea').element.value).to.equal('尚未保存的来源编辑')
      expect(source.hasAttribute('inert')).to.equal(false)
      expect(wrapper.find('.floating-panel').element.scrollTop).to.equal(91)
      expect(document.activeElement).to.equal(trigger)
      expect(publicResets).to.equal(0)
      expect(counters.loads.tasks).to.equal(1)
    } finally {
      wrapper.unmount()
    }
  })

  it('W04 bounds navigation to three frames, does not consume composing Escape, and clears hidden panes on identity change', async () => {
    const mode = Vue.ref('portrait-command')
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode, mounts: { library: 0, archive: 0 }, counters })
    const apiStore = Vue.reactive({ authorizationGeneration: 1, oauthClientId: 'client-a', token: async () => '' })
    mocks.useApiStore = () => apiStore
    mocks.PersonalWorkspace = Vue.defineComponent({ setup: () => () => Vue.h('section', 'files') })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      state.openPanel('agents')
      state.openPanel('chat')
      state.openPanel('treasure')
      expect(state.openPanel('catalog')).to.equal(false)
      expect(state.panelFrames).to.deep.equal(['agents', 'chat', 'treasure'])
      await Vue.nextTick()
      await wrapper.find('.floating-panel').trigger('keydown', { key: 'Escape', isComposing: true })
      expect(state.activePanel).to.equal('treasure')
      await wrapper.find('.floating-panel').trigger('keydown', { key: 'Escape' })
      expect(state.activePanel).to.equal('chat')
      apiStore.authorizationGeneration += 1
      await Vue.nextTick()
      expect(state.activePanel).to.equal('')
      expect(state.panelFrames).to.deep.equal([])
      expect(wrapper.find('.floating-panel').exists()).to.equal(false)
    } finally {
      wrapper.unmount()
    }
  })

  it('retains panel/state identity for five cycles and fences stale keyed leaves', async () => {
    foregroundHall()
    const mode = Vue.ref('portrait-command')
    const mounts = { library: 0, archive: 0 }
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const JuyiHall = loadActualJuyiHall(createActualHallMocks({ mode, mounts, counters }))
    const wrapper = mount(JuyiHall, { attachTo: document.body, global: { stubs: { ...stubs, transition: false } } })
    try {
      await flushPromises()
      const originalTrigger = wrapper.find('[data-portrait-action="library"]').element
      originalTrigger.focus()
      await wrapper.find('[data-portrait-action="library"]').trigger('click')
      await Vue.nextTick()
      const floatingPanel = wrapper.find('.floating-panel').element
      const library = wrapper.find('.library-panel-instance').element
      const archive = wrapper.find('.archive-reader-instance').element
      expect(document.activeElement).to.equal(wrapper.find('.panel-return').element)
      expect(wrapper.find('.portrait-shell').attributes('inert')).to.equal('')
      expect(wrapper.find('.portrait-shell').attributes('aria-hidden')).to.equal('true')
      expect(counters.owners).to.deep.equal({ data: 1, conversation: 1, debug: 1 })
      const initialLoads = { ...counters.loads }
      const conversationId = counters.refs.conversationId.value
      const draft = counters.refs.draft.value
      const messages = counters.refs.messages.value

      for (let cycle = 0; cycle < 5; cycle += 1) {
        mode.value = 'landscape-map'; await waitForStageReady()
        expect(wrapper.find('.floating-panel').classes()).to.include('layout-full-window')
        expect(wrapper.find('.hall-board').attributes('inert')).to.equal('')
        mode.value = 'portrait-command'; await Vue.nextTick()
        expect(wrapper.find('.floating-panel').classes()).to.include('layout-full-window')
        expect(wrapper.find('.floating-panel').element).to.equal(floatingPanel)
        expect(wrapper.find('.library-panel-instance').element).to.equal(library)
        expect(wrapper.find('.archive-reader-instance').element).to.equal(archive)
        expect(counters.refs.conversationId.value).to.equal(conversationId)
        expect(counters.refs.draft.value).to.equal(draft)
        expect(counters.refs.messages.value).to.equal(messages)
        expect(counters.loads).to.deep.equal(initialLoads)
        expect(mounts.libraryUnmount || 0).to.equal(0)
        expect(mounts.archiveUnmount || 0).to.equal(0)
      }

      const state = wrapper.vm.$.setupState
      const overlayA = wrapper.find('.panel-overlay').element
      const generationA = overlayA.dataset.panelGeneration
      state.closePanel()
      state.openPanel('library')
      await Vue.nextTick()
      const overlayB = wrapper.findAll('.panel-overlay').find(overlay => overlay.element.dataset.panelGeneration !== generationA).element
      expect(overlayB).not.to.equal(overlayA)
      expect(overlayB.dataset.panelGeneration).not.to.equal(generationA)
      await state.handlePanelAfterLeave(overlayA)
      expect(overlayB.isConnected).to.equal(true)
      state.closePanel()
      await state.handlePanelAfterLeave(overlayA)
      expect(state.renderedPanel).to.equal('library')
      await state.handlePanelAfterLeave(overlayB)
      await Vue.nextTick()
      expect(state.renderedPanel).to.equal('')
      expect(document.activeElement).to.equal(wrapper.find('[data-portrait-action="library"]').element)
      expect(mounts.library).to.equal(2)
      expect(mounts.archive).to.equal(2)
    } finally {
      wrapper.unmount()
    }
    expect(mounts.libraryUnmount).to.equal(2)
    expect(mounts.archiveUnmount).to.equal(2)
  })

  it('cancels chat load and deferred focus when actual JuyiHall unmounts', async () => {
    const mode = Vue.ref('portrait-command')
    const mounts = { library: 0, archive: 0 }
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const JuyiHall = loadActualJuyiHall(createActualHallMocks({ mode, mounts, counters }))
    const external = document.createElement('button')
    document.body.append(external)
    external.focus()
    const wrapper = mount(JuyiHall, { attachTo: document.body, global: { stubs: { ...stubs, transition: false } } })
    await flushPromises()
    wrapper.vm.$.setupState.openPanel('chat')
    wrapper.unmount()
    await new Promise(resolve => setTimeout(resolve, 5))
    expect(counters.loads.messages).to.equal(0)
    expect(document.activeElement).to.equal(external)
    external.remove()
  })

  it('converges Escape, close button, and backdrop and restores landscape/root fallbacks', async () => {
    foregroundHall()
    const mode = Vue.ref('portrait-command')
    const mounts = { library: 0, archive: 0 }
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const JuyiHall = loadActualJuyiHall(createActualHallMocks({ mode, mounts, counters }))
    const wrapper = mount(JuyiHall, { attachTo: document.body, global: { stubs: { ...stubs, transition: false } } })
    const state = wrapper.vm.$.setupState
    try {
      await flushPromises()
      const trigger = wrapper.find('[data-portrait-action="library"]')
      trigger.element.focus()
      await trigger.trigger('click')
      await Vue.nextTick()
      const last = wrapper.find('.library-last').element
      last.focus()
      await wrapper.find('.floating-panel').trigger('keydown', { key: 'Tab' })
      expect(document.activeElement).to.equal(wrapper.find('.panel-return').element)
      await wrapper.find('.floating-panel').trigger('keydown', { key: 'Tab', shiftKey: true })
      expect(document.activeElement).to.equal(last)

      mode.value = 'landscape-map'; await waitForStageReady()
      const escapeOverlay = wrapper.find('.panel-overlay').element
      await wrapper.find('.floating-panel').trigger('keydown', { key: 'Escape' })
      expect(state.activePanel).to.equal('')
      await state.handlePanelAfterLeave(escapeOverlay)
      await Vue.nextTick()
      expect(document.activeElement).to.equal(wrapper.find('.hall-board').element)

      document.activeElement.blur()
      // A persistent landscape Stage is now the first fallback. Make it
      // unavailable explicitly to exercise the final page-root fallback.
      wrapper.find('.hall-board').element.hidden = true
      state.openPanel('library')
      await Vue.nextTick()
      const closeOverlayWrapper = wrapper.findAll('.panel-overlay').at(-1)
      const closeOverlay = closeOverlayWrapper.element
      await closeOverlayWrapper.find('.panel-close').trigger('click')
      expect(state.activePanel).to.equal('')
      await state.handlePanelAfterLeave(closeOverlay)
      await Vue.nextTick()
      expect(document.activeElement).to.equal(wrapper.find('.juyi-page').element)

      state.openPanel('library')
      await Vue.nextTick()
      const backdropOverlayWrapper = wrapper.findAll('.panel-overlay').at(-1)
      const backdropOverlay = backdropOverlayWrapper.element
      await backdropOverlayWrapper.trigger('pointerdown')
      expect(state.activePanel).to.equal('')
      await state.handlePanelAfterLeave(backdropOverlay)
      expect(state.renderedPanel).to.equal('')
    } finally {
      wrapper.unmount()
    }
  })

})

describe('V1-8 actual JuyiHall profile route leave guard', () => {
  it('stays on cancellation, confirms a voice-only turn once, and ignores a duplicate profile click while navigation is pending', async () => {
    global.history = global.window.history
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/juyiting', name: 'JuyiHall', component: { template: '<div />' } },
        { path: '/profile', name: 'UserProfile', component: { template: '<div />' } }
      ]
    })
    await router.push({ name: 'JuyiHall' })
    await router.isReady()
    let profilePushes = 0
    const originalPush = router.push.bind(router)
    router.push = target => {
      if (target?.name === 'UserProfile') profilePushes += 1
      return originalPush(target)
    }
    const decisions = [false, true, true]
    let confirmCalls = 0
    const routeGate = deferred()
    const navigation = {
      router,
      voiceInteractionLocked: false,
      voiceTurnActive: true,
      hasMeaningfulHallLeaveWork,
      confirmHallLeave: ({ hasMeaningfulWork }) => {
        confirmCalls += 1
        expect(hasMeaningfulWork).to.equal(true)
        return decisions.shift()
      },
      onBeforeRouteLeave: guard => router.beforeEach(async (to, from) => {
        if (from.name !== 'JuyiHall') return true
        const allowed = guard(to, from)
        if (!allowed) return false
        if (to.name === 'UserProfile') await routeGate.promise
        return true
      })
    }
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const JuyiHall = loadActualJuyiHall(createActualHallMocks({
      mode: Vue.ref('portrait-command'), mounts: { library: 0, archive: 0 }, counters, navigation
    }))
    const wrapper = mount(JuyiHall, { attachTo: document.body, global: { stubs: { ...stubs, transition: false } } })
    try {
      await flushPromises()
      const account = wrapper.get('[data-hall-account-entry="portrait"]')
      await account.trigger('click')
      await Vue.nextTick()
      expect(router.currentRoute.value.name).to.equal('JuyiHall')
      expect(confirmCalls).to.equal(1)
      expect(profilePushes).to.equal(0)

      await account.trigger('click')
      await account.trigger('click')
      expect(confirmCalls).to.equal(2)
      expect(profilePushes).to.equal(1)
      routeGate.resolve()
      await new Promise(resolve => setTimeout(resolve, 0))
      await Vue.nextTick()
      expect(router.currentRoute.value.name).to.equal('UserProfile')
      expect(confirmCalls).to.equal(2)

      await router.push({ name: 'JuyiHall' })
      await account.trigger('click')
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(router.currentRoute.value.name).to.equal('UserProfile')
      expect(profilePushes).to.equal(2)
      expect(confirmCalls).to.equal(3)
    } finally {
      routeGate.resolve()
      wrapper.unmount()
    }
  })
})



describe('W04 shared-source save-before-leave wiring', () => {
  it('retains the file source/detail through failed close, retry, rotation and one-level return; fences identity changes', async () => {
    const mode = Vue.ref('portrait-command')
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode, mounts: { library: 0, archive: 0 }, counters })
    const epoch = Vue.reactive({ authorizationGeneration: 1, oauthClientId: 'client-a', token: async () => {} })
    const originalGlobal = mocks.useGlobalStore
    mocks.useGlobalStore = () => ({ ...originalGlobal(), user: { id: 'owner-a', tenantId: 'tenant-a' } })
    mocks.useApiStore = () => epoch
    let fail = true
    let calls = 0
    let complete
    const needsSave = Vue.ref(true)
    mocks.HallDraftEditor = Vue.defineComponent({
      props: ['initialContext'],
      setup: (props, { expose }) => {
        expose({ needsSave, busy: false, saveBeforeLeave: async () => {
          calls += 1
          if (complete === 'defer') return new Promise(resolve => { complete = resolve })
          if (fail) return false
          needsSave.value = false
          return true
        }, discardLocalChanges: () => { needsSave.value = false } })
        return () => Vue.h('textarea', { class: 'source-draft-probe', value: props.initialContext?.instruction || '编辑保留' })
      }
    })
    mocks.PersonalWorkspace = Vue.defineComponent({ setup: (_props, { expose }) => {
      expose({ canGoBack: true, back: () => true })
      return () => Vue.h('section', { class: 'file-source-probe' }, '固定旧版本 v2')
    } })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      state.openPanel('treasure')
      await Vue.nextTick()
      const sourceElement = wrapper.find('.file-source-probe').element
      const context = { originRef: 'juyiting:file', sourceRef: { sourceType: 'FILE', sourceId: 'f', version: 2 }, inputs: [{ fileId: 'f', version: 2 }] }
      state.openPrivateDraft(context)
      await Vue.nextTick()
      expect(state.panelDepth).to.equal(3)
      expect(sourceElement.hasAttribute('inert')).to.equal(true)
      await wrapper.find('.panel-return').trigger('click')
      await flushPromises()
      expect(calls).to.equal(1)
      expect(state.renderedPanel).to.equal('draft')
      expect(wrapper.find('.panel-save-warning').text()).to.include('尚未保存')
      mode.value = 'landscape-map'
      await Vue.nextTick()
      expect(wrapper.findComponent(mocks.HallDraftEditor).props('initialContext').sourceRef).to.deep.equal(context.sourceRef)
      fail = false
      await wrapper.findAll('button').find(button => button.text() === '重试保存并继续').trigger('click')
      await flushPromises()
      expect(calls).to.equal(2)
      expect(state.renderedPanel).to.equal('treasure')
      expect(wrapper.find('.file-source-probe').element).to.equal(sourceElement)
      expect(sourceElement.hasAttribute('inert')).to.equal(false)
      needsSave.value = true
      state.openPrivateDraft(context)
      await Vue.nextTick()
      complete = 'defer'
      expect(wrapper.find('.panel-close').exists()).to.equal(false)
      await wrapper.find('.panel-return').trigger('click')
      expect(calls).to.equal(3)
      epoch.authorizationGeneration = 2
      await Vue.nextTick()
      complete(true)
      await flushPromises()
      expect(state.activePanel).to.equal('')
      expect(state.panelFrames).to.deep.equal([])
      expect(wrapper.find('.source-draft-probe').exists()).to.equal(false)
    } finally { wrapper.unmount() }
  })

  it('intercepts navigation and Escape without clearing edits; explicit abandonment does not submit', async () => {
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    let routeLeave
    const mocks = createActualHallMocks({ mode: Vue.ref('portrait-command'), mounts: { library: 0, archive: 0 }, counters, navigation: { onBeforeRouteLeave: hook => { routeLeave = hook } } })
    let saves = 0
    let discards = 0
    mocks.HallDraftEditor = Vue.defineComponent({ setup: (_props, { expose }) => {
      expose({ needsSave: true, busy: false, saveBeforeLeave: async () => { saves += 1; return false }, discardLocalChanges: () => { discards += 1 } })
      return () => Vue.h('textarea', '原文')
    } })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      state.openPrivateDraft()
      await Vue.nextTick()
      expect(await routeLeave()).to.equal(false)
      expect(state.renderedPanel).to.equal('draft')
      state.openPanel('library')
      await flushPromises()
      expect(state.renderedPanel).to.equal('draft')
      await wrapper.findAll('button').find(button => button.text() === '留在当前页').trigger('click')
      await wrapper.find('.floating-panel').trigger('keydown', { key: 'Escape' })
      await flushPromises()
      expect(saves).to.equal(3)
      expect(state.activePanel).to.equal('draft')
      await wrapper.findAll('button').find(button => button.text() === '放弃未保存修改并继续').trigger('click')
      expect(discards).to.equal(1)
      expect(state.activePanel).to.equal('')
    } finally { wrapper.unmount() }
  })
})

describe('A03 real Hall low-height layout wiring', () => {
  it('enables overview before the map mounts and wires its draft action to the explicit roster while retaining the later map', async () => {
    foregroundHall()
    const helpers = await import('../src/composables/juyiting/useHallPanels.js')
    const mode = Vue.ref('landscape-map')
    const home = Vue.ref('overview')
    const mocks = createActualHallMocks({ mode, mounts: { library: 0, archive: 0 }, counters: { panelHelpers: helpers } })
    const oldGlobal = mocks.useGlobalStore
    mocks.useGlobalStore = () => ({ ...oldGlobal(), user: { id: 'owner-a', tenantId: 'tenant-a' } })
    mocks.useApiStore = () => ({ oauthClientId: 'client-a', authorizationGeneration: 1, token: async () => {} })
    mocks.useHallHomeMode = () => ({ homeMode: home, isOverviewHome: Vue.computed(() => home.value === 'overview'), setHomeMode: value => { home.value = value } })
    mocks.HallPortraitHome = Vue.defineComponent({ setup: (_props, { slots, expose }) => {
      const target = Vue.ref(null)
      expose({ livePreviewTarget: target })
      return () => Vue.h('main', [Vue.h('div', { ref: target }), slots.overview?.()])
    } })
    mocks.HallOverview = Vue.defineComponent({ props: ['enabled'], emits: ['start-draft'], setup: (props, { emit }) => () =>
      Vue.h('button', { class: 'overview-create-probe', disabled: !props.enabled, onClick: () => emit('start-draft') }, '提出需求') })
    mocks.HallDraftEditor = Vue.defineComponent({ props: ['initialContext'], setup: (_props, { expose }) => {
      expose({ needsSave: false, busy: false, saveBeforeLeave: async () => true })
      return () => Vue.h('section', '起草交办')
    } })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      expect(state.stageMounted).to.equal(false)
      expect(wrapper.findComponent(mocks.HallOverview).props('enabled')).to.equal(true)
      await wrapper.find('.overview-create-probe').trigger('click')
      expect(state.renderedPanel).to.equal('formalDraft')
      expect(wrapper.findComponent(mocks.HallDraftEditor).props('initialContext')).to.equal(null)
      const overlay = wrapper.find('.panel-overlay').element
      state.closePanel()
      await state.handlePanelAfterLeave(overlay)
      home.value = 'map'
      await flushPromises()
      expect(state.stageMounted).to.equal(true)
      expect(state.portraitPreviewVisible).to.equal(true)
      const stage = wrapper.findComponent(mocks.HallStage).vm
      mode.value = 'portrait-command'
      await flushPromises()
      expect(wrapper.findComponent(mocks.HallStage).vm).to.equal(stage)
      home.value = 'overview'
      await flushPromises()
      expect(state.stageDrawVisible).to.equal(false)
      expect(wrapper.findComponent(mocks.HallStage).vm).to.equal(stage)
      home.value = 'map'
      await flushPromises()
      expect(state.portraitPreviewVisible).to.equal(true)
      expect(wrapper.findComponent(mocks.HallStage).vm).to.equal(stage)
      expect(state.selectedAgent.agentId).to.equal('agent-o04')
      expect(mode.value).to.equal('portrait-command')
    } finally { wrapper.unmount() }
  })

  it('uses available height for fine-pointer windows without remounting the selected file pane on resize', async () => {
    const helpers = await import('../src/composables/juyiting/useHallPanels.js')
    const counters = { panelHelpers: helpers }
    const mode = Vue.ref('landscape-map')
    const height = Vue.ref(390)
    const mocks = createActualHallMocks({ mode, mounts: { library: 0, archive: 0 }, counters })
    const oldExperience = mocks.useHallExperienceMode
    mocks.useHallExperienceMode = () => ({ ...oldExperience(), isMobileCoarse: Vue.ref(false), hallViewportHeight: height })
    mocks.useHallPanels = helpers.useHallPanels
    mocks.PersonalWorkspace = Vue.defineComponent({ props: ['compact'], setup: props => () => Vue.h('section', { class: 'height-file-probe' }, String(props.compact)) })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      await flushPromises()
      const state = wrapper.vm.$.setupState
      state.openPanel('treasure')
      await Vue.nextTick()
      const pane = wrapper.findComponent(mocks.PersonalWorkspace).vm
      expect(wrapper.find('.floating-panel').classes()).to.include('layout-full-window')
      expect(wrapper.find('.panel-overlay').classes()).to.include('is-full-window').and.include('is-low-height')
      expect(wrapper.findComponent(mocks.PersonalWorkspace).props('compact')).to.equal(true)
      height.value = 900
      await Vue.nextTick()
      expect(wrapper.find('.floating-panel').classes()).to.include('layout-center-modal')
      expect(wrapper.findComponent(mocks.PersonalWorkspace).vm).to.equal(pane)
      expect(wrapper.findComponent(mocks.PersonalWorkspace).props('compact')).to.equal(false)
      height.value = 300
      await Vue.nextTick()
      expect(wrapper.find('.floating-panel').classes()).to.include('layout-full-window')
      expect(wrapper.findComponent(mocks.PersonalWorkspace).vm).to.equal(pane)
      expect(mode.value).to.equal('landscape-map')
    } finally { wrapper.unmount() }
  })
})

describe('Agent roster visual close contract', () => {
  it('uses one return for roster details and the workbench root without a duplicate close', async () => {
    const helpers = await import('../src/composables/juyiting/useHallPanels.js')
    const mocks = createActualHallMocks({ mode: Vue.ref('landscape-map'), mounts: { library: 0, archive: 0 }, counters: { panelHelpers: helpers } })
    const oldExperience = mocks.useHallExperienceMode
    mocks.useHallExperienceMode = () => ({ ...oldExperience(), isMobileCoarse: Vue.ref(false) })
    const canGoBack = Vue.ref(true)
    mocks.AgentPanel = Vue.defineComponent({ setup: (_props, { expose }) => { expose({ canGoBack, profileVisible: false, back: () => { canGoBack.value = false; return true } }); return () => Vue.h('div', '详情层') } })
    mocks.useHallPanels = helpers.useHallPanels
    mocks.useHallHomeMode = () => ({ homeMode: Vue.ref('overview'), isOverviewHome: Vue.ref(true), setHomeMode: () => {} })
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    try {
      const state = wrapper.vm.$.setupState
      state.openPanel('agents')
      await flushPromises()
      expect(wrapper.find('.panel-close').exists()).to.equal(false)
      await wrapper.get('.panel-return').trigger('click')
      await Vue.nextTick()
      expect(state.activePanel).to.equal('agents')
      expect(wrapper.find('.panel-close').exists()).to.equal(false)
      const rootReturn = wrapper.get('.panel-return')
      await rootReturn.trigger('click')
      expect(state.activePanel).to.equal('')
    } finally { wrapper.unmount() }
  })
})


describe('discussion retest task status and scroll', () => {
  const props = () => ({ agents: [], draft: '', messages: [{ localId: 'm1', sender: 'AGENT', content: '第一条' }], mentionLabel: a => a.name, senderText: m => m.sender, discussionVariant: 'bounty', selectedTask: { id: '567', status: 'running', title: '复测' }, conversationId: 'c1', connectionStatus: '已完成' })
  it('uses the task phase instead of a completed chat request in the header', async () => {
    const wrapper = mount(ChatPanel, { global: { stubs }, props: props() })
    try {
      expect(wrapper.get('.panel-toolbar').text()).to.include('进行中').and.not.to.include('已完成')
      await wrapper.setProps({ selectedTask: { id: '567', status: 'reviewing' } })
      expect(wrapper.get('.panel-toolbar').text()).to.include('待验收')
    } finally { wrapper.unmount() }
  })
  it('does not pull a reader to the bottom and follows again on explicit action', async () => {
    const wrapper = mount(ChatPanel, { global: { stubs }, props: props() })
    try {
      await Vue.nextTick()
      const box = wrapper.get('.hall-messages').element
      Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 1200 })
      Object.defineProperty(box, 'clientHeight', { configurable: true, value: 400 })
      box.scrollTop = 200
      await wrapper.get('.hall-messages').trigger('scroll')
      await wrapper.setProps({ messages: [...props().messages, { localId: 'm2', sender: 'AGENT', content: '新消息' }] })
      await Vue.nextTick()
      expect(box.scrollTop).to.equal(200)
      await wrapper.get('.new-messages-button').trigger('click')
      expect(box.scrollTop).to.equal(1200)
      expect(wrapper.find('.new-messages-button').exists()).to.equal(false)
      box.scrollTop = 200
      await wrapper.get('.hall-messages').trigger('scroll')
      await wrapper.setProps({ identityScope: 'other-owner', identityEpoch: 2 })
      await Vue.nextTick()
      expect(box.scrollTop).to.equal(1200)
      expect(wrapper.find('.new-messages-button').exists()).to.equal(false)
      await wrapper.setProps({ conversationId: 'c2' })
      expect(wrapper.find('.new-messages-button').exists()).to.equal(false)
    } finally { wrapper.unmount() }
  })
})


describe('JuyiHall direct page-return', () => {
  const make = async (modeName, orientation, options = {}) => {
    const mounts = { library: 0, archive: 0, portrait: 0, stage: 0, panels: [] }
    const counters = { panelHelpers: await import('../src/composables/juyiting/useHallPanels.js') }
    const mocks = createActualHallMocks({ mode: Vue.ref(orientation), mounts, counters })
    const global = Vue.reactive({ user: { id: 5, tenantId: '0' }, getUserId: 5, getOpenid: '', setTitle() {}, setShowBack() {}, setShowAppBar() {}, setShowMore() {} })
    const auth = deferred()
    const api = Vue.reactive({ authorizationGeneration: 1, oauthClientId: 'client-a', token: () => auth.promise })
    const owner = '0\u0000client-a\u00005'
    const storage = { getItem(k) { return this[k] ?? null }, setItem(k, v) { this[k] = String(v) }, removeItem(k) { delete this[k] } }
    const host = { localStorage: storage, crypto: { randomUUID }, location: { href: 'https://kit.chaoyoufan.cn/juyiting' }, history: { replaceState(_a, _b, url) { host.location.href = url } } }
    const store = returnState.createPageReturnStore(host)
    const context = { kind: 'chat', owner, mode: modeName, conversationId: 'original-thread', taskId: options.task || (modeName === 'bounty' ? 'original-task' : ''), agentId: modeName === 'private' ? 'agent-o04' : '', draft: '原议事草稿', discussionContext: options.discussionContext }
    const record = store.prepare({ source: context, scope: owner, selected: [], staged: [] })
    if (!options.pendingOnly) { const url = new URL(host.location.href); url.searchParams.set('wechatImport', record.requestId); url.searchParams.set('wechatFiles', '[]'); url.searchParams.set('wechatState', 'cancelled'); host.location.href = url.href }
    mocks.useHallPageReturn = args => pageReturn.useHallPageReturn({ ...args, host })
    mocks.useGlobalStore = () => global; mocks.useApiStore = () => api
    mocks.useHallChatContext = (await import('../src/composables/juyiting/useHallChatContext.js')).useHallChatContext
    mocks.HallStage = { setup() { Vue.onMounted(() => mounts.stage++); return () => Vue.h('section', { class: 'map-probe' }) } }
    counters.refs.draft.value = ''; counters.refs.conversationId.value = ''
    const baseData = mocks.useHallData, baseConversation = mocks.useHallConversation
    mocks.useHallData = args => { const data = baseData(args); data.operableRosterAgents.value = [{ agentId: 'agent-o04', boundToMe: true, canOperate: true }]; data.agents.value = [...data.operableRosterAgents.value]; return { ...data, loadRosterAgents: async () => true, loadPersonaCatalog: async () => true,
      loadTaskDetail: async () => { if (options.taskWait) await options.taskWait.promise; return true } } }
    mocks.useHallConversation = args => { const conversation = baseConversation(args); return { ...conversation,
      loadHallConversationHistory: async () => { counters.history = (counters.history || 0) + 1; if (options.historyWait) await options.historyWait.promise; conversation.conversationHistory.value = [{ id: 'original-thread' }] },
      selectHallConversation: async id => { (counters.selected ||= []).push(id); if (options.missing) return false; counters.refs.conversationId.value = id; return true },
      sendHallMessage: async () => { counters.sent = true }, newHallConversation: () => { counters.created = true } } }
    for (const [name, variant] of [['PublicDiscussionPanel', 'public'], ['PrivateDiscussionPanel', 'private'], ['BountyDiscussionPanel', 'bounty']]) mocks[name] = {
      props: ['identityScope', 'conversationId', 'selectedTask', 'selectedAgent', 'draft'], emits: ['update:draft'],
      setup(props, { emit }) {
        Vue.onMounted(() => mounts.panels.push(variant))
        pageReturn.useHallReturnReceiver({ context: () => ({ ...context, owner: props.identityScope, conversationId: props.conversationId }),
          scene: () => ({ draft: props.draft || '', committedSelection: [], stagedSelection: [] }),
          apply: scene => emit('update:draft', scene.draft) })
        return () => Vue.h('section', { class: 'return-panel-probe' }, props.draft)
      }
    }
    const wrapper = mount(loadActualJuyiHall(mocks), { attachTo: document.body, global: { stubs } })
    const settle = async () => { for (let n = 0; n < 12; n++) { await flushPromises(); await Vue.nextTick() } }
    return { wrapper, auth, api, counters, mounts, settle, state: wrapper.vm.$.setupState, host, store, record }
  }
  for (const orientation of ['portrait-command', 'landscape-map']) for (const variant of ['public', 'private', 'bounty']) {
    it(`restores exact ${variant} in ${orientation} without mounting home or loading latest`, async () => {
      const f = await make(variant, orientation)
      try {
        expect(f.mounts.portrait + f.mounts.stage).to.equal(0)
        expect(f.counters.loads.agents).to.equal(0)
        f.auth.resolve('token'); await f.settle()
        expect(f.state.pageReturn.error.value).to.equal('')
        expect(f.state.pageReturn.status.value).to.equal('ready')
        expect(f.mounts.portrait + f.mounts.stage).to.equal(0)
        expect(f.mounts.panels).to.deep.equal([variant])
        expect(f.counters.selected).to.deep.equal(['original-thread'])
        expect(f.counters.refs.draft.value).to.equal('原议事草稿')
        expect(f.counters.loads).to.deep.equal({ agents: 0, tasks: 0, messages: 0 })
        expect(f.counters.sent || f.counters.created).not.to.equal(true)
      } finally { f.wrapper.unmount() }
    })
  }
  it('keeps slow exact history neutral and exits unreadable original without creating a replacement', async () => {
    const historyWait = deferred(), f = await make('public', 'portrait-command', { historyWait, missing: true })
    try {
      f.auth.resolve('token'); await f.settle()
      expect(f.state.pageReturn.status.value).to.equal('loading')
      expect(f.mounts.panels).to.deep.equal([])
      expect(f.mounts.portrait).to.equal(0)
      historyWait.resolve(); await f.settle()
      expect(f.state.pageReturn.status.value).to.equal('error')
      expect(f.counters.created).not.to.equal(true)
      f.state.leaveReturn(); await f.settle()
      expect(f.mounts.portrait).to.equal(1)
      expect(f.counters.loads.agents).to.equal(1)
    } finally { f.wrapper.unmount() }
  })
  it('does not automatically resume pending records on ordinary startup', async () => {
    const f = await make('public', 'portrait-command', { pendingOnly: true })
    try { f.auth.resolve('token'); await f.settle(); expect(f.mounts.portrait).to.equal(1); expect(f.counters.selected).to.equal(undefined); expect(f.state.pageReturn.pending.value).to.have.length(1) }
    finally { f.wrapper.unmount() }
  })
  it('opens home only once on closing a cold restored chat', async () => {
    const f = await make('public', 'portrait-command')
    try { f.auth.resolve('token'); await f.settle(); f.state.closePanel(); await f.settle(); expect(f.mounts.portrait).to.equal(1); expect(f.counters.loads.agents).to.equal(1) }
    finally { f.wrapper.unmount() }
  })
  it('does not turn a revoked mentioned target into a public broadcast', async () => {
    const f = await make('public', 'portrait-command', { discussionContext: { mentionAgentIds: ['revoked'], outgoingMetadata: { inputRefs: [] } } })
    try { f.auth.resolve('token'); await f.settle(); expect(f.state.pageReturn.status.value).to.equal('error'); expect(f.state.pageReturn.error.value).to.include('原点名好汉'); expect(f.mounts.panels).to.deep.equal([]) }
    finally { f.wrapper.unmount() }
  })
  for (const orientation of ['portrait-command', 'landscape-map']) it(`restores task-private scope in ${orientation}`, async () => {
    const f = await make('private', orientation, { task: 'original-task' })
    try { f.auth.resolve('token'); await f.settle(); expect(f.state.pageReturn.error.value).to.equal(''); expect(f.state.chatContext.conversationScopeKey).to.equal('task:original-task:agent:agent-o04'); expect(f.mounts.panels).to.deep.equal(['private']); expect(f.mounts.portrait + f.mounts.stage).to.equal(0) }
    finally { f.wrapper.unmount() }
  })
  it('does not apply late task restore after identity changes', async () => {
    const taskWait = deferred(), f = await make('bounty', 'portrait-command', { taskWait })
    try { f.auth.resolve('token'); await f.settle(); f.api.authorizationGeneration++; taskWait.resolve(); await f.settle(); expect(f.counters.selected).to.equal(undefined); expect(f.mounts.panels).to.deep.equal([]) }
    finally { f.wrapper.unmount() }
  })
})
