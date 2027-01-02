<template>
  <section v-if="visible" class="team-supply" aria-label="团队接单岗位">
    <header>
      <h3>团队接单岗位</h3>
      <button type="button" :disabled="busy" @click="refresh">
        {{ ['UNKNOWN', 'CHECKING', 'RETRYABLE'].includes(status) ? '查询原操作' : '刷新岗位' }}
      </button>
    </header>
    <p v-if="!error">确认或撤销只影响新单，不改变已接任务。接外单开关独立设置，接受其他用户的团队委派还需开启上方开关。</p>
    <p v-if="receipt" role="status">上次操作：{{ receipt.accepted ? '接单确认已完成。' : '岗位接单已撤销。' }}</p>
    <p v-if="busy" role="status">{{ status === 'SAVING' ? '正在提交…' : status === 'CHECKING' ? '正在查询原操作…' : '正在读取岗位…' }}</p>
    <p v-else-if="error" class="error" role="alert">{{ error }}</p>
    <template v-else-if="status === 'READY' || status === 'RETRYABLE'">
      <p v-if="status === 'RETRYABLE'" role="status">尚未查到原操作结果，不代表失败。可继续查询，或核对下方条件后再次提交原操作。</p>
      <p v-if="!items.length" role="status">暂无可确认或撤销的团队岗位。</p>
    </template>
    <div class="supply-credits">
      <button type="button" :aria-expanded="Boolean(earnings)" @click="earnings ? closeEarnings() : readEarnings()">最近入账</button>
      <div v-if="earnings" role="status">
        <p v-if="earnings.status === 'LOADING'">正在读取入账记录…</p>
        <p v-else-if="earnings.status === 'ERROR'">入账记录暂时无法读取。<button type="button" @click="readEarnings">重试</button></p>
        <p v-else-if="!earnings.rows.length">暂无入账记录。</p>
        <template v-else>
          <p>最近 5 笔 · 仅本好汉</p>
          <ul>
            <li v-for="(row, index) in earnings.rows" :key="index">
              <span>{{ timeText(row.postedAt) }}</span><b>+{{ row.netWen }} 文</b>
            </li>
          </ul>
        </template>
      </div>
    </div>
    <template v-if="status === 'READY' || status === 'RETRYABLE'">
      <article v-for="item in items" :key="item.approvalDigest">
        <strong>模板：{{ label(item.template) }}</strong>
        <div>岗位：{{ label(item.slot) }}{{ leadSlot(item.template) === item.slot ? '（主责，含合稿）' : '' }}</div>
        <p>{{ stateText(item) }}</p>
        <dl>
          <dt>每单价格</dt><dd>{{ item.grossWen }} 文</dd>
          <dt>内扣服务费</dt><dd>{{ item.feeWen }} 文（{{ item.feeBps / 100 }}%）</dd>
          <dt>预计净收入</dt><dd><b>{{ item.netWen }} 文</b></dd>
          <dt>报价有效至</dt><dd>{{ timeText(item.validUntilMs) }}</dd>
          <dt>岗位资格至</dt><dd>{{ timeText(item.capabilityUntilMs) }}</dd>
          <dt>招募权限</dt><dd>{{ item.canRecruit ? '可在发单人授权后招募' : '不可招募' }}</dd>
        </dl>
        <div v-if="item.accepted || (!item.withdrawOnly && !expired(item))" class="actions">
          <template v-if="confirming === item">
            <p>{{ item.accepted ? '撤销后不再按此条件接新单。' : '确认即同意以上报价、服务费和岗位权限，包含约定内返工。新条件将替换同一模板下该岗位的旧条件。' }}</p>
            <button type="button" @click="confirming = null">取消</button>
            <button type="button" class="primary" @click="submit(item)">{{ item.accepted ? '确认撤销' : '同意并确认接单' }}</button>
          </template>
          <button
            v-else
            type="button"
            :class="{ primary: !item.accepted }"
            @click="confirming = item"
          >
            {{ actionText(item) }}
          </button>
        </div>
      </article>
    </template>
  </section>
</template>

<script setup>
import { ref, shallowRef, watch } from 'vue'
import { label, leadSlot, timeText } from '../../composables/juyiting/hallTeamDelivery.js'

const props = defineProps({ supply: { type: Object, required: true } })
const { visible, busy, status, items, error, receipt, refresh, submit } = props.supply
const { earnings, readEarnings, closeEarnings } = props.supply
const confirming = shallowRef(null)
const now = ref(Date.now())
const expired = item => Number(item.validUntilMs) <= now.value
const actionText = item => {
  if (status.value === 'RETRYABLE') return item.accepted ? '继续原撤销' : '继续原确认'
  return item.accepted ? '撤销接单' : '确认岗位'
}
const stateText = item => {
  if (expired(item)) return item.accepted ? '已到期，仅可撤销' : '已到期'
  if (item.withdrawOnly) return '旧条件，仅可撤销'
  return item.accepted ? '已确认' : '待确认'
}
watch(items, (rows, _, cleanup) => {
  confirming.value = null
  let timer
  const update = () => {
    now.value = Date.now()
    const deadlines = rows.filter(row => !expired(row)).map(row => Number(row.validUntilMs))
    if (deadlines.length) timer = setTimeout(update, Math.min(2147483647, Math.min(...deadlines) - now.value))
  }
  update()
  cleanup(() => clearTimeout(timer))
}, { immediate: true })
</script>

<style scoped>
.team-supply { min-width: 0; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--hall-border, #e3e5dc); font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
header, .actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
h3, p, dd { margin: 0; }
h3 { font-size: 14px; }
p { margin-top: 4px; color: var(--hall-text-muted, #68716b); font-size: 13px; }
.error { color: var(--hall-danger, #a13f35); }
article { padding: 12px; margin-top: 12px; border: 1px solid var(--hall-border, #e3e5dc); border-radius: var(--hall-radius-md, 10px); }
dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 12px; margin: 12px 0; font-variant-numeric: tabular-nums; }
dt { color: var(--hall-text-muted, #68716b); }
.actions { justify-content: flex-end; }
.actions p { flex-basis: 100%; }
button { min-height: 44px; padding: 8px 12px; border: 1px solid var(--hall-border-strong, #ccd2c5); border-radius: var(--hall-radius-sm, 7px); background: var(--hall-surface, #fffefa); color: inherit; font: inherit; cursor: pointer; white-space: normal; }
button.primary { color: var(--hall-surface, #fffefa); background: var(--hall-brand, #923f30); border-color: var(--hall-brand, #923f30); }
button:hover:not(:disabled) { filter: brightness(.94); }
button:disabled { opacity: .6; cursor: default; }
button:focus-visible { outline: 2px solid var(--hall-brand, #923f30); outline-offset: 2px; }
.supply-credits { margin-top: 8px; border-top: 1px solid var(--hall-border, #e3e5dc); font-size: 14px; }
.supply-credits > button { display: flex; align-items: center; justify-content: space-between; width: 100%; min-height: 44px; background: transparent; color: inherit; border: 0; padding: 0 4px; font: inherit; cursor: pointer; }
.supply-credits > button::after { content: ''; width: 7px; height: 7px; border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); margin-right: 4px; }
.supply-credits > button[aria-expanded="true"]::after { transform: rotate(225deg); }
.supply-credits p, .supply-credits ul { margin: 0; padding: 0 4px; font-size: 13px; font-variant-numeric: tabular-nums; }
.supply-credits p { color: var(--hall-text-muted, #68716b); }
.supply-credits li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px; padding: 8px 0; }
.supply-credits b { font-size: 14px; color: var(--hall-success, #28654c); }
@media (max-width: 720px) {
  .actions button { flex: 1 1 auto; }
  dl { font-size: 13px; column-gap: 8px; }
}
</style>
