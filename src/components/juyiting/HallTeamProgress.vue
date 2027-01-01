<template>
  <h3>{{ label(s.plan.template) }} · 第 {{ s.generation }} 轮</h3>
  <p>{{ label(s.mode) }} · {{ label(s.status) }}{{ s.holdState === 'HELD' && s.paused ? ' · 已暂停新步骤，在途仍可完成' : '' }}</p>
  <p v-if="s.blockedReason" role="status">{{ label(s.blockedReason) }}。<template v-if="s.blockedReason === 'TEAM_LIMIT'">办理记录已保留，可核对进展{{ can('CANCEL') ? '或取消事项' : '' }}。</template></p>
  <button v-if="needsAnswer && !discussion && !thread" type="button" @click="emit('discuss')">回原议事决定</button>
  <template v-if="needsAnswer && thread">
    <h3>合稿前请你决定</h3>
    <fieldset v-for="f in s.question.fields" :key="f.fieldId">
      <legend>{{ f.label }}</legend>
      <label v-for="o in f.options" :key="o.optionId"><input
        v-model="answers[f.fieldId]"
        type="radio"
        :name="f.fieldId"
        :value="o.optionId"
      />{{ o.label }}</label>
    </fieldset>
    <button
      type="button"
      class="primary"
      :disabled="s.question.fields.some(f => !answers[f.fieldId])"
      @click="answer"
    >确认答复{{ s.paused ? '（继续暂停）' : '' }}</button>
  </template>
  <ol>
    <li v-for="node in s.nodes" :key="node.workItemId">
      {{ label(node.nodeId) }} · {{ owner(node.nodeId) }} · {{ label(node.status) }}
      <span v-if="node.waitReason">（{{ label(node.waitReason) }}）</span>
      <span v-if="node.adoptedVersion"> · 已采纳第 {{ node.adoptedVersion }} 版</span>
      <span v-if="node.reusedFromGeneration"> · 沿用第 {{ node.reusedFromGeneration }} 轮</span>
    </li>
  </ol>
  <p v-if="s.deliveryRef || (!s.blockedReason && s.holdState === 'HELD')">过程稿不等于正式提交。{{ s.deliveryRef ? `正式成果第 ${s.deliveryRef.deliveryVersion} 版` : '等待主责统一交付。' }}</p>
  <template v-if="canRead">
    <button type="button" :aria-expanded="!!readingTarget" @click="toggleResults">
      {{ readingTarget ? '收起正式成果' : '查看正式成果' }}
    </button>
    <HallTeamResults v-if="readingTarget" :target="readingTarget" />
  </template>
  <details :open="Boolean(s.deliveryRef) || s.holdState !== 'HELD'">
    <summary>当前分工与费用 · {{ s.totalWen }} 文 · {{ label(s.holdState) }}</summary>
    <HallTeamTerms
      :view="s"
      :template="s.plan.template"
      :sources="s.plan.sources"
      :policy="s.replacementPolicy"
      :candidates="team.candidates"
    />
  </details>
  <button
    v-if="can('ACCEPT') && s.deliveryRef"
    type="button"
    class="primary"
    @click="emit('review', s)"
  >查看成果并整批验收</button>
  <div class="row">
    <button
      v-for="action in controls"
      :key="action"
      type="button"
      @click="control(action)"
    >{{ label(action) }}</button>
  </div>
  <p v-if="can('RECOVER_FAILED')">仅重办失败项及后续依赖，其他已采纳成果保留。</p>
  <p v-if="can('DISABLE_REPLACEMENT')">关闭仅影响后续替补，不撤销已完成的调整。</p>
  <template v-if="can('PREVIEW_REPLACEMENT')">
    <button v-if="!swapOpen" type="button" @click="swapOpen = true; team.loadCandidates()">查看替补</button>
    <fieldset v-else>
      <legend>同时处理全部失败职责</legend>
      <template v-if="!swap">
        <label v-for="slot in affected" :key="slot">{{ label(slot) }}
          <select v-model="targets[slot]"><option value="">请选择替补</option>
            <option v-for="p in choices" :key="p.agentId" :value="p.agentId">{{ p.displayName }} · {{ p.isMine ? '我的好汉' : '对外接单' }}</option>
          </select>
        </label>
        <p v-if="team.peopleError" role="alert">{{ team.peopleError }}</p>
        <p v-if="!choices.length && !team.loadingPeople">暂无符合条件的替补，可等待原人。</p>
        <button
          v-if="team.more"
          type="button"
          :disabled="team.loadingPeople"
          @click="team.loadCandidates"
        >加载更多候选</button>
        <button type="button" :disabled="!affected.length || affected.some(slot => !targets[slot])" @click="previewSwap">比较替补方案</button>
      </template>
      <template v-else>
        <p>原总价 {{ s.totalWen }} 文，调整后 {{ swap.totalWen }} 文</p>
        <p v-for="slot in affected" :key="slot">{{ label(slot) }}：{{ person(s,slot) }} → {{ person(swap,slot) }}</p>
        <HallTeamTerms :view="swap" :sources="s.plan.sources" :template="s.plan.template" />
        <p v-if="swap.disposition === 'MANUAL_REVIEW'">已有贡献需要人工核对，不能直接改付。</p>
        <p v-else-if="swap.disposition === 'NEW_ORDER_REQUIRED'">价格或范围变化，不能在原单改扣。可等待原人；如需另签，请先取消并核对全额释放，再另建事项确认新报价。</p>
        <template v-else-if="swap.disposition === 'CONFIRMABLE' && swap.totalWen === s.totalWen">
          <label v-for="(item,i) in swap.accessChanges" :key="i"><input v-model="approved" type="checkbox" :value="i" />允许{{ person(swap,item.slot) }}{{ item.action === 'READ' ? '读取' : '接收' }}{{ source(item) }}第 {{ item.version }} 版</label>
          <button
            type="button"
            class="primary"
            :disabled="approved.length !== swap.accessChanges.length"
            @click="confirmSwap"
          >确认同价换人并授权</button>
        </template>
        <button type="button" @click="swap = null">重新选择</button>
      </template>
    </fieldset>
  </template>
  <details v-if="revisable.length && thread">
    <summary>提修改 · 选择重办范围</summary>
    <p>勾选要重办的部分，再点示例填入。仅支持下列调整，不更改事实。</p>
    <label v-for="node in revisable" :key="node.nodeId">
      <input v-model="redo" type="checkbox" :value="node.nodeId" />
      {{ label(node.nodeId) }}{{ node.nodeId === 'merge' ? '（仅调整统一措辞）' : '' }}
    </label>
    <template v-if="redo.length">
      <p v-if="!redo.includes('merge')">重办：{{ effect.changed.map(label).join('、') }}；原样保留：{{ effect.kept.map(label).join('、') || '无' }}。</p>
      <p>提交后会重新合稿，旧批次不能再验收。</p>
      <div class="row" role="group" aria-label="一键填入修改示例">
        <button v-for="example in examples" :key="example" type="button" @click="instruction = example">填入示例：{{ example }}</button>
      </div>
      <p v-if="s.plan.template === 'notice:1'" role="status">修改要求：{{ instruction || '请先点示例填入' }}</p>
      <label v-else>修改要求（多项用“；”分隔，限五百字）<textarea v-model="instruction" rows="2"></textarea></label>
    </template>
    <button
      class="primary"
      type="button"
      :disabled="!request"
      @click="team.submit('REVISE', request)"
    >确认提交本轮修改</button>
  </details>
  <button v-if="!discussion && !needsAnswer && s.holdState === 'HELD'" type="button" @click="emit('discuss')">{{ revisable.length ? '回原议事提修改' : '进入原议事' }}</button>
  <template v-if="can('CANCEL')">
    <button v-if="!cancel" type="button" @click="cancel = true">取消事项</button>
    <fieldset v-else>
      <legend>确定取消这项分工？</legend>
      <p>将全额释放 {{ s.totalWen }} 文，不分账。已开始的步骤可能仍会完成，不另扣费。</p>
      <button type="button" @click="cancel = false">保留事项</button>
      <button type="button" class="danger" @click="team.submit('CANCEL', { expectedTaskVersion: s.taskVersion })">确认取消并释放</button>
    </fieldset>
  </template>
  <p v-if="warning" role="alert">{{ warning }}</p>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { impact, label, needsTeamAnswer, priced, revision, revisionExamples, revisionNodes, versionOf } from '../../composables/juyiting/hallTeamDelivery.js'
import HallTeamTerms from './HallTeamTerms.vue'
import HallTeamResults from './HallTeamResults.vue'
const props = defineProps({ team: { type: Object, required: true }, thread: String, discussion: Boolean })
const emit = defineEmits(['review', 'discuss'])
const s = computed(() => props.team.snapshot)
const needsAnswer = computed(() => needsTeamAnswer(props.team))
const readingTarget = ref(null)
const canRead = computed(() => !props.team.stale && s.value.deliveryRef?.deliveryId && ['HELD', 'CAPTURED'].includes(s.value.holdState))
watch(() => [s.value, canRead.value, s.value.taskId, s.value.taskVersion, s.value.eventVersion, s.value.holdState,
  s.value.deliveryRef?.deliveryId, s.value.deliveryRef?.deliveryVersion, s.value.deliveryRef?.batchSha256], () => {
  readingTarget.value = null
}, { flush: 'sync' })
function toggleResults () {
  readingTarget.value = readingTarget.value ? null : { taskId: s.value.taskId, deliveryId: s.value.deliveryRef.deliveryId }
}
const can = action => s.value.allowedActions.includes(action)
const controls = computed(() => ['PAUSE_NEW', 'RESUME', 'DISABLE_REPLACEMENT', 'RECOVER_FAILED'].filter(can))
const failed = computed(() => s.value.nodes.filter(n => n.status === 'failed').map(n => n.nodeId).sort())
const slotFor = id => s.value.plan.nodes.find(n => n.nodeId === id)?.slot
const person = (view, slot) => view.participantsView.find(p => p.slot === slot)?.name || '待核对'
const owner = id => person(s.value, slotFor(id))
const cancel = ref(false), answers = ref(Object.create(null)), redo = ref([]), instruction = ref('')
const revisable = computed(() => revisionNodes(s.value))
const examples = computed(() => revisionExamples(redo.value))
// Follow scope changes only for a filled example; never overwrite a manually edited draft.
watch(examples, (next, previous) => {
  const index = previous.indexOf(instruction.value)
  if (index >= 0) instruction.value = next[index] || next[0] || ''
})
const request = computed(() => revision(s.value, redo.value, instruction.value))
const effect = computed(() => impact(s.value.plan, redo.value))
const control = action => props.team.submit('CONTROL', { ...versionOf(s.value), action, ...(action === 'RECOVER_FAILED' ? { targetNodeIds: failed.value } : {}) })
function answer () {
  const { questionId, basisDigest, fields } = s.value.question
  const choices = fields.map(({ fieldId }) => ({ fieldId, optionId: answers.value[fieldId] }))
  return props.team.submit('ANSWER', { ...versionOf(s.value), questionId, basisDigest, choices })
}
const affected = computed(() => [...new Set(failed.value.map(slotFor))].sort())
const swapOpen = ref(false), targets = ref({}), swap = ref(null), approved = ref([]), warning = ref('')
const choices = computed(() => props.team.candidates.filter(c => !s.value.participantsView.some(p => p.agentId === c.agentId)))
const swapVersion = () => ({ ...versionOf(s.value), assignmentRevision: s.value.assignmentRevision })
const source = item => {
  const slot = s.value.plan.sources.find(f => f.fileId === item.refId)?.slot
  return label(slot || item.refId) === '待核对' ? `资料「${item.refId}」` : label(slot || item.refId)
}
async function previewSwap () {
  warning.value = ''; approved.value = []
  const picks = affected.value.map(slot => ({ slot, agentId: targets.value[slot] }))
  const result = await props.team.submit('SWAP_PREVIEW', { ...swapVersion(), targets: picks })
  if (!result) return
  if (!priced(result) || !result.changeId || !result.changeDigest || !Array.isArray(result.accessChanges) ||
    !picks.every(t => result.participantsView.some(p => p.slot === t.slot && p.agentId === t.agentId)) ||
    result.accessChanges.some(c => !['READ', 'RECEIVE'].includes(c.action) || !picks.some(t => t.slot === c.slot && t.agentId === c.agentId))) {
    warning.value = '替补信息不完整，请重新核对。'; return
  }
  swap.value = result
}
async function confirmSwap () {
  const { changeId, changeDigest, expiresAtMs } = swap.value
  if (!(Number(expiresAtMs) > Date.now() + props.team.clockOffset)) { warning.value = '替补方案已到期，请重新选择。'; swap.value = null; return }
  await props.team.submit('SWAP_CONFIRM', { ...swapVersion(), changeId, changeDigest })
  swap.value = null
}
</script>
