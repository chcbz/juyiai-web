<template>
  <section class="terms">
    <strong v-if="pricing">总价 {{ view.totalWen }} 文 · 已含服务费 {{ pricing.totalFeeWen }} 文（{{ pricing.feeBps / 100 }}%）</strong>
    <strong v-else>最多 {{ view.maxMembers }} 人，最多 {{ view.maxTotalWen }} 文（含服务费 {{ feeBps / 100 }}%）</strong>
    <p v-if="view.holdState">{{ label(view.holdState) }} · 第 {{ view.allocationRevision }} 版分配</p>
    <p v-else-if="view.expiresAtMs">有效至 {{ timeText(view.expiresAtMs) }}</p>
    <article v-for="p in people" :key="JSON.stringify([p.slot,p.agentId])">
      <b>{{ p.name }} · {{ p.ownedByMe ? '我的好汉' : '对外接单' }}</b>
      <p>{{ p.slot === leadSlot(template) ? '主责兼合稿' : '协办' }} · {{ label(p.slot) }}{{ policy?.lockedSlots.includes(p.slot) ? ' · 已锁定' : '' }}</p>
      <p v-if="pricing">报价 {{ line(p).grossWen }} 文，内含服务费 {{ line(p).feeWen }} 文，{{ view.holdState === 'CAPTURED' ? '已入账' : view.holdState === 'RELEASED' ? '未支付，原定' : '验收后得' }} {{ line(p).netWen }} 文</p>
      <p>可读：{{ p.inputLabels.map(source).join('、') || '仅接收获准的上游稿' }}</p>
      <p v-for="edge in p.handoffs" :key="edge.fromNodeId + edge.port + edge.toNodeId">{{ label(edge.fromNodeId) }}的{{ label(edge.port) }} → {{ lead }}{{ label(edge.toNodeId) }}</p>
    </article>
    <template v-if="policy">
      <p v-if="policy.enabled">确认失败后仅同价、同职责、同范围自动替补，最多 {{ policy.maxChanges }} 次，至 {{ timeText(policy.expiresAtMs) }}。</p>
      <p v-else>未开启自动替补。</p>
      <p v-for="alt in policy.alternates" :key="alt.slot + alt.agentId">{{ label(alt.slot) }}替补：{{ personName(alt.agentId) }}，可读和转交范围同该职责。</p>
    </template>
    <p>包含合稿和约定内返工，不另收费。仅按所列范围转交，不对外发布。</p>
  </section>
</template>
<script setup>
import { computed } from 'vue'
import { label, leadSlot, timeText } from '../../composables/juyiting/hallTeamDelivery.js'
const props = defineProps({ view: { type: Object, required: true }, template: String, sources: Array, files: Array, policy: Object, candidates: Array, feeBps: Number })
const people = computed(() => props.view.participantsView || props.view.candidateViews)
const pricing = computed(() => props.view.pricing)
const line = p => pricing.value.lines.find(l => l.slot === p.slot && l.agentId === p.agentId)
const lead = computed(() => people.value.find(p => p.slot === leadSlot(props.template))?.name || '主责')
const personName = id => people.value.find(p => p.agentId === id)?.name || props.candidates?.find(p => p.agentId === id)?.displayName || props.view.candidates?.find(p => p.agentId === id)?.name || '名单待核对'
function source (slot) {
  const row = props.sources?.find(s => s.slot === slot)
  const file = props.files?.find(f => f.fileId === row?.fileId && f.version === row.version)
  return `${label(slot)}${file ? `《${file.name}》` : ''}${row ? ` 第${row.version}版` : ''}`
}
</script>
<style scoped>
article { margin: 10px 0; border: 1px solid var(--hall-border,#e3e5dc); padding: 12px; border-radius: 10px; }
p { margin: 4px 0; font-size: 14px; }
strong { color: var(--hall-brand,#923f30); }
</style>
