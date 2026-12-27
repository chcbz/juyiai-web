<template>
  <template v-if="offer">
    <h3>{{ label(mode) }} · {{ label(template) }}</h3>
    <HallTeamTerms
      :view="offer"
      :template="template"
      :sources="frozen.sources"
      :files="options.files"
      :candidates="team.candidates"
      :policy="offer.replacementPolicy || frozen.replacementPolicy"
      :fee-bps="feeBps"
    />
    <p>{{ delegated ? '只授权一次，未签可撤回。招募时不能读取资料，签约时才按实际报价预占，无需再次确认。' : '确认后按此方案预占，整批验收后扣除。' }}</p>
    <button type="button" @click="offer = null">调整分工</button>
    <button
      class="primary"
      type="button"
      :disabled="team.locked || expired"
      @click="confirm"
    >{{ expired ? '已到期，请重新预览' : delegated ? '确认授权主责招募一次' : `确认分工并预占 ${offer.totalWen} 文` }}</button>
  </template>
  <form v-else @submit.prevent="preview">
    <label>需要交付
      <select v-model="template" required><option value="">请选择交付范围</option><option v-for="t in templates" :key="t.template" :value="t.template">{{ label(t.template) }} · {{ t.slots.length }} 人</option></select>
    </label>
    <p>本单最多 {{ options.maxMembers }} 人。{{ options.maxMembers < 3 ? '暂不支持三人交付。' : '需要常见问题时再选择三件。' }}</p>
    <template v-if="spec">
      <p v-if="!options.files.length">请先补充可转交的文字资料，再刷新事项。</p>
      <label v-for="slot in spec.sourceSlots" :key="slot">{{ label(slot) }}{{ slot === 'brand' ? '（选填）' : '' }}
        <select v-model="inputs[slot]" :required="slot !== 'brand'"><option :value="undefined">请选择资料</option><option v-for="(file,i) in options.files" :key="i" :value="i">{{ file.name }} · 第 {{ file.version }} 版</option></select>
      </label>
      <div class="row"><button
        v-for="m in modes"
        :key="m"
        type="button"
        :aria-pressed="mode === m"
        @click="mode = m"
      >{{ label(m) }}</button></div>
      <fieldset v-for="slot in spec.slots" :key="slot">
        <legend>{{ slot === lead ? '主责兼合稿' : '协办' }} · {{ label(slot) }}</legend>
        <template v-if="delegated && slot !== lead">
          <p>仅允许下列勾选的人选</p>
          <label v-for="p in team.candidates" :key="p.agentId"><input v-model="allowed[slot]" type="checkbox" :value="p.agentId" />{{ name(p) }}</label>
        </template>
        <select
          v-else
          v-model="picks[slot]"
          :aria-label="label(slot) + '人选'"
          :required="mode !== 'RECOMMENDED'"
        >
          <option value="">{{ mode === 'RECOMMENDED' ? '请系统推荐' : '请选择人选' }}</option>
          <option v-for="p in team.candidates" :key="p.agentId" :value="p.agentId">{{ name(p) }}</option>
        </select>
        <label><input
          v-model="locks"
          type="checkbox"
          :value="slot"
          :disabled="delegated && slot === lead"
        />锁定，不允许自动替补</label>
        <label v-if="auto && !locks.includes(slot)">替补人选<select v-model="alternates[slot]"><option value="">本职责不替补</option><option v-for="p in team.candidates" :key="p.agentId" :value="p.agentId">{{ name(p) }}</option></select></label>
      </fieldset>
      <p v-if="team.peopleError" role="alert">{{ team.peopleError }}</p>
      <button
        v-if="team.more"
        type="button"
        :disabled="team.loadingPeople"
        @click="team.loadCandidates"
      >{{ team.loadingPeople ? '读取中…' : '加载更多可接单好汉' }}</button>
      <p v-else-if="!team.candidates.length">暂无可选人选，请稍后再试。</p>
      <label v-if="delegated">总预算上限（文，含服务费）<input
        v-model="budget"
        required
        inputmode="numeric"
        pattern="[1-9][0-9]{0,18}"
      /></label>
      <label><input v-model="auto" type="checkbox" />允许失败后自动替补</label>
      <label v-if="auto">最多替补次数<input
        v-model.number="maxChanges"
        type="number"
        min="1"
        max="100"
        required
      /></label>
      <label v-if="auto || delegated">本次授权截止<input v-model="deadline" type="datetime-local" required /></label>
      <button class="primary" :disabled="team.locked || !options.files.length">{{ delegated ? '预览招募授权' : '预览分工与报价' }}</button>
    </template>
  </form>
  <p v-if="error" role="alert">{{ error }}</p>
</template>
<script setup>
import { computed, onScopeDispose, ref, watch } from 'vue'
import { confirmation, label, leadSlot, teamErrors, validProposal } from '../../composables/juyiting/hallTeamDelivery.js'
import { reviewVersion } from '../../composables/juyiting/hallDeliveryReviewIntent.js'
import HallTeamTerms from './HallTeamTerms.vue'
const props = defineProps({ team: { type: Object, required: true } })
const options = computed(() => props.team.options)
const templates = computed(() => options.value.templates.filter(t => t.slots.length <= options.value.maxMembers))
const modes = ['RECOMMENDED', 'MANUAL', 'DELEGATED']
const template = ref(''), mode = ref(modes[0]), inputs = ref({}), picks = ref({}), allowed = ref({}), locks = ref([])
const spec = computed(() => templates.value.find(t => t.template === template.value))
const lead = computed(() => leadSlot(template.value)), delegated = computed(() => mode.value === 'DELEGATED')
const auto = ref(false), alternates = ref({}), maxChanges = ref(1), budget = ref(''), deadline = ref('')
const offer = ref(null), frozen = ref(null), error = ref(''), feeBps = ref(0), expired = ref(false)
const name = p => `${p.displayName} · ${p.isMine ? '我的好汉' : '对外接单'}`
let expiry
onScopeDispose(() => clearTimeout(expiry))
watch(template, () => { inputs.value = {}; picks.value = {}; alternates.value = {}; allowed.value = Object.fromEntries((spec.value?.slots || []).map(s => [s, []])) }, { flush: 'sync' })
watch([template, mode], () => {
  locks.value = !spec.value ? [] : delegated.value ? [lead.value] : mode.value === 'MANUAL' ? [...spec.value.slots] : []
  auto.value = false; error.value = ''
})
const fail = text => { error.value = text || '方案不完整，请刷新并重新选择。' }
async function preview () {
  if (!spec.value || props.team.locked) return
  error.value = ''
  const { taskVersion, requirementRevision, files } = options.value
  const { slots, sourceSlots, goals } = spec.value
  const expiresAtMs = String(new Date(deadline.value).getTime())
  if ((auto.value || delegated.value) && (!reviewVersion(expiresAtMs) || Number(expiresAtMs) <= Date.now() + props.team.clockOffset)) return fail('请选择未来的截止时间。')
  const sources = []
  for (const slot of sourceSlots) {
    const file = files[inputs.value[slot]]
    if (!file) { if (slot !== 'brand') return fail('请选择所需资料。'); continue }
    const { fileId, version, sha256 } = file
    if (sources.some(s => s.fileId === fileId)) return fail('请为不同用途选择不同资料。')
    sources.push({ slot, fileId, version, sha256 })
  }
  const subs = auto.value ? slots.filter(s => !locks.value.includes(s) && alternates.value[s]).map(slot => ({ slot, agentId: alternates.value[slot] })) : []
  if (auto.value && !subs.length) return fail('请先解锁可替补的职责并选择替补人选。')
  const replacementPolicy = { enabled: auto.value, lockedSlots: [...locks.value].sort(), alternates: subs, maxChanges: auto.value ? maxChanges.value : 0, expiresAtMs: auto.value ? expiresAtMs : '0' }
  const common = { taskVersion, requirementRevision, sources, goals, replacementPolicy }
  const preferences = slots.filter(s => picks.value[s] && (!delegated.value || s === lead.value)).map(slot => ({ slot, agentId: picks.value[slot] }))
  if (new Set(preferences.map(p => p.agentId)).size !== preferences.length) return fail('不同职责需要不同好汉。')
  const direct = { ...common, template: template.value, mode: delegated.value ? 'RECOMMENDED' : mode.value, preferences }
  let body = direct
  if (delegated.value) {
    const leadId = picks.value[lead.value]
    const allowedCandidates = slots.flatMap(slot => (slot === lead.value ? [leadId] : allowed.value[slot]).map(agentId => ({ template: template.value, slot, agentId })))
    if (!reviewVersion(budget.value) || !leadId || slots.some(s => !allowedCandidates.some(a => a.slot === s))) return fail('请选择主责和每项协办候选，并填写总预算。')
    const quote = await props.team.submit('PREVIEW', direct)
    if (!quote) return
    if (!validProposal(quote, direct)) return fail(teamErrors[quote.reasons?.[0]])
    feeBps.value = quote.pricing.feeBps
    body = { ...common, templateIds: [template.value], leadId, allowedCandidates, maxMembers: slots.length,
      maxTotalWen: budget.value, expiresAtMs, feeRevision: quote.pricing.feeRevision }
  }
  const result = await props.team.submit(delegated.value ? 'MANDATE_PREVIEW' : 'PREVIEW', body)
  if (!result) return
  if (!validProposal(result, body)) return fail(teamErrors[result.reasons?.[0]])
  frozen.value = body; offer.value = result; expired.value = false
  clearTimeout(expiry)
  expiry = setTimeout(() => { expired.value = true }, Math.min(2147483647, Number(result.expiresAtMs) - Date.now() - props.team.clockOffset))
}
async function confirm () {
  if (Date.now() + props.team.clockOffset >= Number(offer.value.expiresAtMs)) { expired.value = true; return }
  if (delegated.value) await props.team.submit('MANDATE', { ...frozen.value, scopeDigest: offer.value.scopeDigest })
  else await props.team.submit('CONFIRM', confirmation(offer.value))
  offer.value = null
}
</script>
