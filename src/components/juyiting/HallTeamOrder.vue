<template>
  <template v-if="offer">
    <h3>{{ label(mode) }} · {{ label(template) }}</h3>
    <HallTeamTerms
      :view="offer"
      :template="template"
      :sources="frozen.sources"
      :files="options.files"
      :candidates="team.candidates"
      :policy="delegated ? frozen.replacementPolicy : offer.replacementPolicy"
      :fee-bps="feeBps"
    />
    <p>{{ delegated ? '只授权一次，未签可撤回。招募时不能读取资料，签约时才按实际报价预占，无需再次确认。' : '确认后按此方案预占，整批验收后扣除。' }}</p>
    <button type="button" @click="invalidate">调整分工</button>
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
    <p v-if="options.maxMembers < 3">本单最多 {{ options.maxMembers }} 人，暂不支持三人交付。</p>
    <p v-if="missingSource" role="alert">所选资料已变化，请重新核对。</p>
    <template v-if="sourceGap">
      <p role="status">还需 {{ sourceGap }} 份文字资料。分工需要{{ requiredSources.map(label).join('、') }}{{ requiredSources.length > 1 ? '各一份' : '' }}。</p>
      <slot name="materials" />
    </template>
    <template v-else-if="spec">
      <label v-for="slot in sourceFields" :key="slot">{{ label(slot) }}{{ optionalSource(slot) ? '（选填）' : '' }}
        <select :value="sourceIndex(slot)" :required="!optionalSource(slot)" @change="inputs[slot] = fileKeys[$event.target.value]">
          <option v-if="sourceIndex(slot) === -1" value="-1" disabled>请重新选择资料</option>
          <option value="">请选择资料</option>
          <option v-for="(file,i) in options.files" :key="i" :value="i">{{ file.name }} · 第 {{ file.version }} 版</option>
        </select>
      </label>
      <div class="row"><button
        v-for="m in modes"
        :key="m"
        type="button"
        :aria-pressed="mode === m"
        @click="mode = m"
      >{{ label(m) }}</button></div>
      <template v-if="team.peopleError">
        <p role="alert">{{ team.peopleError }}</p>
        <button type="button" @click="team.loadCandidates">{{ team.candidates.length ? '重试加载更多' : '重新加载人选' }}</button>
      </template>
      <p v-else-if="missingChoice && !team.locked" role="alert">{{ team.more ? '请加载更多并核对人选。' : '请核对人选，重新选择缺少的人选。' }}</p>
      <p v-else-if="!team.more && !team.candidates.length">暂无可选人选，请稍后再试。</p>
      <button
        v-if="canFold"
        class="preference-toggle"
        type="button"
        :aria-expanded="editingPeople"
        @click="editingPeople = !editingPeople"
      >调整人选与替补（可选）</button>
      <div v-show="!canFold || editingPeople" class="team-preferences">
        <p v-if="hasSingleLimit">标有“暂不能单人承办”的好汉仍可选择。能否组队以分工预览为准。</p>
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
            <option v-if="missing(picks[slot])" :value="picks[slot]" disabled>{{ missingLabel }}</option>
            <option value="">{{ mode === 'RECOMMENDED' ? '请系统推荐' : '请选择人选' }}</option>
            <option v-for="p in team.candidates" :key="p.agentId" :value="p.agentId">{{ name(p) }}</option>
          </select>
          <label><input
            v-model="locks"
            type="checkbox"
            :value="slot"
            :disabled="delegated && slot === lead"
          />锁定，不允许自动替补</label>
          <label v-if="auto && !locks.includes(slot)">替补人选
            <select v-model="alternates[slot]">
              <option v-if="missing(alternates[slot])" :value="alternates[slot]" disabled>{{ missingLabel }}</option>
              <option value="">本职责不替补</option>
              <option v-for="p in team.candidates" :key="p.agentId" :value="p.agentId">{{ name(p) }}</option>
            </select>
          </label>
        </fieldset>
        <button
          v-if="team.more && !team.peopleError"
          type="button"
          :disabled="team.loadingPeople"
          @click="team.loadCandidates"
        >{{ team.loadingPeople ? '读取中…' : '加载更多可接单好汉' }}</button>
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
      </div>
      <template v-if="rejectedPreview && !team.pending && !team.stale">
        <div role="alert">
          <p>{{ rejectedPreview }}：未找到合格组合，没有分工报价。未签约、未占款，也未授权招募。</p>
          <p>可返回事项，或刷新人选、调整分工后重新预览。</p>
        </div>
        <slot name="single" />
      </template>
      <button class="primary" :disabled="team.locked || missingSource || missingChoice">{{ previewLabel }}</button>
    </template>
  </form>
  <p v-if="error && !sourceGap" role="alert">{{ error }}</p>
</template>
<script setup>
import { computed, onScopeDispose, ref, watch } from 'vue'
import { confirmation, label, leadSlot, mandateFeeSample, teamErrors, validProposal } from '../../composables/juyiting/hallTeamDelivery.js'
import { reviewVersion } from '../../composables/juyiting/hallDeliveryReviewIntent.js'
import HallTeamTerms from './HallTeamTerms.vue'
const props = defineProps({ team: { type: Object, required: true } })
const options = computed(() => props.team.options)
const templates = computed(() => options.value?.templates.filter(t => t.slots.length <= options.value.maxMembers) || [])
const modes = ['RECOMMENDED', 'MANUAL', 'DELEGATED']
const template = ref(''), mode = ref(modes[0]), inputs = ref({}), picks = ref({}), allowed = ref({}), locks = ref([])
const spec = computed(() => templates.value.find(t => t.template === template.value))
const lead = computed(() => leadSlot(template.value)), delegated = computed(() => mode.value === 'DELEGATED')
const auto = ref(false), alternates = ref({}), maxChanges = ref(1), budget = ref(''), deadline = ref('')
const offer = ref(null), frozen = ref(null), error = ref(''), feeBps = ref(0), expired = ref(false)
const rejectedPreview = ref('')
const editingPeople = ref(false)
// Keep explicit choices visible, even while a refreshed page omits a selected agent.
const canFold = computed(() => mode.value === 'RECOMMENDED' && !auto.value && !locks.value.length && !Object.values(picks.value).some(Boolean))
const previewLabel = computed(() => {
  if (rejectedPreview.value) return delegated.value ? '重新预览 · 不授权' : '重新预览 · 不签约'
  return delegated.value ? '预览招募授权' : '预览分工与报价'
})
const hasSingleLimit = computed(() => props.team.candidates.some(p => p.availability === 'unavailable'))
const name = p => `${p.displayName} · ${p.isMine ? '我的好汉' : '对外接单'}${p.availability === 'unavailable' ? ' · 暂不能单人承办' : ''}`
// The parent closes the dialog on identity/epoch changes. A pending fee read
// must not start another request after disposal or after any edit to this draft.
let generation = 0
function invalidate () {
  generation++
  offer.value = frozen.value = null
}
onScopeDispose(invalidate)
watch([template, mode, inputs, picks, allowed, locks, auto, alternates, maxChanges, budget, deadline], invalidate, { deep: true, flush: 'sync' })
watch([() => props.team, () => options.value?.taskId, () => options.value?.taskVersion, () => options.value?.requirementRevision], () => {
  invalidate()
  template.value = budget.value = deadline.value = ''
  mode.value = modes[0]; maxChanges.value = 1
}, { flush: 'sync' })
watch(template, () => {
  rejectedPreview.value = ''
  const slots = spec.value?.slots || []
  inputs.value = {}
  picks.value = Object.fromEntries(slots.map(s => [s, '']))
  alternates.value = { ...picks.value }
  allowed.value = Object.fromEntries(slots.map(s => [s, []]))
}, { flush: 'sync' })
watch([template, mode], () => {
  locks.value = !spec.value ? [] : delegated.value ? [lead.value] : mode.value === 'MANUAL' ? [...spec.value.slots] : []
  editingPeople.value = Object.values(picks.value).some(Boolean)
  auto.value = false; error.value = ''
}, { flush: 'sync' })
const fail = text => { error.value = text || '方案不完整，请刷新并重新选择。' }
// Only the current unsigned preview can establish this outcome, never a shared
// operation error, a recovered receipt or a failure after signing.
function failPreview (result) {
  if (result.state === 'COMMITTED' && result.available === false && Array.isArray(result.reasons) && result.reasons.includes('NOT_ELIGIBLE')) {
    rejectedPreview.value = delegated.value ? '招募试算' : `${label(mode.value)}预览`
  } else fail(teamErrors[result.reasons?.[0]])
}
// Retire the quote on reset, not on pagination. Keep the editable draft even
// when the refreshed first page temporarily omits a selected agent.
watch(() => props.team.peopleGeneration, () => {
  if (offer.value) fail('已撤下原方案，请核对人选后重新预览。')
  invalidate()
}, { flush: 'sync' })
const feeChanged = '费率有变化，请刷新后重新预览。'
watch([() => options.value?.feeRevision, () => options.value?.feeBps], () => {
  if (!delegated.value) return
  invalidate(); fail(feeChanged)
}, { flush: 'sync' })

// The team-2 v1 catalogue lists all roles in wire order, including optional ones.
const optionalSource = slot => slot === 'brand'
const requiredSources = computed(() => spec.value?.sourceSlots.filter(slot => !optionalSource(slot)) || [])
const fileCount = computed(() => new Set(options.value.files.map(file => file.fileId)).size)
const sourceGap = computed(() => Math.max(0, requiredSources.value.length - fileCount.value))
// Keep an invalid optional selection visible until the user clears or replaces it.
const sourceFields = computed(() => requiredSources.value.concat(spec.value.sourceSlots.filter(slot =>
  optionalSource(slot) && (fileCount.value > requiredSources.value.length || inputs.value[slot]))))

// Positions belong to one options response. Keep the selected snapshot across refreshes.
const fileKeys = computed(() => (options.value?.files || []).map(f => JSON.stringify([f.fileId, f.version, f.sha256])))
const sourceIndex = slot => inputs.value[slot] ? fileKeys.value.indexOf(inputs.value[slot]) : ''
const missingSource = computed(() => spec.value?.sourceSlots.some(slot => sourceIndex(slot) === -1))
// The quote binds the whole input catalogue, not only the chosen slots.
watch(() => JSON.stringify([...fileKeys.value].sort()), invalidate, { flush: 'sync' })

const listed = computed(() => new Set(props.team.candidates.map(p => p.agentId)))
const missing = id => id && !listed.value.has(id)
// Only draft choices depend on the picker. A new server proposal may include people on later pages.
const missingLabel = computed(() => props.team.more ? '待加载' : '请重新选择')
const missingChoice = computed(() => spec.value?.slots.some(slot => {
  const choiceMissing = delegated.value && slot !== lead.value ? allowed.value[slot].some(missing) : missing(picks.value[slot])
  return choiceMissing || (auto.value && !locks.value.includes(slot) && missing(alternates.value[slot]))
}))
// A reset or partial page can temporarily hide valid choices. Return to the
// editable form for pagination, but only prune after the cursor is exhausted.
watch([listed, () => props.team.more, () => props.team.loadingPeople, delegated], () => {
  if (!missingChoice.value) return
  if (offer.value) fail('名单已更新，请核对人选后重新预览。')
  invalidate()
  if (!delegated.value || props.team.more !== false || props.team.loadingPeople) return
  const lost = spec.value.slots.filter(slot => slot !== lead.value && allowed.value[slot].some(missing))
  if (!lost.length) return
  for (const slot of lost) allowed.value[slot] = allowed.value[slot].filter(id => !missing(id))
  fail(`${lost.map(label).join('、')}的失效协办人选已移除，请核对或补选后重新预览。`)
})

// Browser timers are capped at a signed 32-bit delay; only the server deadline
// expires the offer. Adjustment, clock resync and disposal retire the old timer.
watch([offer, () => props.team.clockOffset], ([result, offset], _, onCleanup) => {
  if (!result) return
  let expiry
  function checkExpiry () {
    const remaining = Number(result.expiresAtMs) - Date.now() - offset
    expired.value = remaining <= 0
    if (!expired.value) expiry = setTimeout(checkExpiry, Math.min(2147483647, remaining))
  }
  checkExpiry()
  onCleanup(() => clearTimeout(expiry))
}, { flush: 'sync' })

async function preview () {
  if (!spec.value || props.team.locked || offer.value || sourceGap.value || missingSource.value || missingChoice.value) return
  const token = ++generation
  error.value = ''
  const { taskVersion, requirementRevision, files } = options.value
  const { slots, sourceSlots, goals } = spec.value
  const expiresAtMs = String(new Date(deadline.value).getTime())
  if ((auto.value || delegated.value) && (!reviewVersion(expiresAtMs) || Number(expiresAtMs) <= Date.now() + props.team.clockOffset)) return fail('请选择未来的截止时间。')
  const sources = []
  for (const slot of sourceSlots) {
    const file = files[sourceIndex(slot)]
    if (!file) { if (!optionalSource(slot)) return fail('请选择所需资料。'); continue }
    const { fileId, version, sha256 } = file
    if (sources.some(s => s.fileId === fileId)) return fail('请为不同用途选择不同资料。')
    sources.push({ slot, fileId, version, sha256 })
  }
  const subs = auto.value ? slots.filter(s => !locks.value.includes(s) && alternates.value[s]).map(slot => ({ slot, agentId: alternates.value[slot] })) : []
  if (auto.value && !subs.length) return fail('请先解锁可替补的职责并选择替补人选。')
  const replacementPolicy = { enabled: auto.value, lockedSlots: [...locks.value].sort(), alternates: subs, maxChanges: auto.value ? maxChanges.value : 0, expiresAtMs: auto.value ? expiresAtMs : '0' }
  const common = { taskVersion, requirementRevision, sources, goals, replacementPolicy }
  let body
  let rate = 0
  if (delegated.value) {
    const leadId = picks.value[lead.value]
    const allowedCandidates = slots.flatMap(slot => (slot === lead.value ? [leadId] : allowed.value[slot]).map(agentId => ({ template: template.value, slot, agentId })))
    if (!reviewVersion(budget.value) || !leadId || slots.some(s => !allowedCandidates.some(a => a.slot === s))) return fail('请选择主责和每项协办候选，并填写总预算。')
    const sample = mandateFeeSample(slots, allowedCandidates, subs)
    if (!sample) return fail('请为各职责选择不同的可接单人选，替补不能同时任职。')
    body = { ...common, templateIds: [template.value], leadId, allowedCandidates, maxMembers: slots.length,
      maxTotalWen: budget.value, expiresAtMs, feeRevision: options.value.feeRevision }
    const feeRequest = { ...common, template: template.value, mode: 'MANUAL', preferences: sample }
    rejectedPreview.value = ''
    const quote = await props.team.submit('PREVIEW', feeRequest)
    if (token !== generation || !quote) return
    if (!validProposal(quote, feeRequest)) return failPreview(quote)
    rate = quote.pricing.feeBps
    if (quote.pricing.feeRevision !== body.feeRevision || (options.value.feeBps != null && options.value.feeBps !== rate)) return fail(feeChanged)
  } else {
    const preferences = slots.filter(s => picks.value[s]).map(slot => ({ slot, agentId: picks.value[slot] }))
    if (new Set(preferences.map(p => p.agentId)).size !== preferences.length) return fail('不同职责需要不同好汉。')
    body = { ...common, template: template.value, mode: mode.value, preferences }
  }
  rejectedPreview.value = ''
  const result = await props.team.submit(body.templateIds ? 'MANDATE_PREVIEW' : 'PREVIEW', body)
  if (token !== generation || !result) return
  if (result.available === false) return failPreview(result)
  if (body.templateIds && (result.feeRevision !== body.feeRevision || (result.feeBps != null && result.feeBps !== rate))) return fail(feeChanged)
  if (!validProposal(result, body)) return failPreview(result)
  feeBps.value = rate
  frozen.value = body; offer.value = result
}
async function confirm () {
  if (!offer.value || expired.value || props.team.locked || missingChoice.value) return
  if (Date.now() + props.team.clockOffset >= Number(offer.value.expiresAtMs)) { expired.value = true; return }
  const token = generation
  if (frozen.value.templateIds) await props.team.submit('MANDATE', { ...frozen.value, scopeDigest: offer.value.scopeDigest })
  else await props.team.submit('CONFIRM', confirmation(offer.value))
  if (token === generation) invalidate()
}
</script>
