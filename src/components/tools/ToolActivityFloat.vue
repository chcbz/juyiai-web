<template>
  <aside class="activity-bar" aria-label="任务动态">
    <span role="status" :class="{ reply: showReply }">{{ showReply ? notice.reply : notice.label }}</span>
    <small v-if="elapsed" role="timer" aria-live="off" aria-label="已用时间">已用 {{ elapsed }}</small>
    <button v-if="notice.retry" type="button" @click="$emit('retry')">重新连接</button>
    <RouterLink v-else-if="notice.canLeave && historyTarget" :to="historyTarget">使用记录</RouterLink>
    <small v-if="longWait && notice.canLeave && !notice.retry && historyTarget" class="leave-hint">不用停留在此页，稍后可从使用记录查看结果。</small>
  </aside>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
const props = defineProps({ notice: { type: Object, required: true }, historyTarget: Object })
defineEmits(['retry'])
const showReply = computed(() => !props.notice.terminal && !props.notice.retry && Boolean(props.notice.reply))
const elapsed = ref(''), longWait = ref(false)
// Anchor to authenticated server time, never to page mount or the device wall clock.
watch([() => props.notice.terminal, () => props.notice.timing?.createdAt, () => props.notice.timing?.serverTime],
  ([terminal, createdAt, serverTime], _, cleanup) => {
    elapsed.value = ''
    longWait.value = false
    if (terminal || !createdAt || !(serverTime >= createdAt)) return
    const start = performance.now()
    const tick = () => {
      const seconds = Math.floor((serverTime - createdAt + performance.now() - start) / 1000)
      longWait.value = seconds >= 60
      elapsed.value = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
    }
    tick()
    const clock = setInterval(tick, 1000)
    cleanup(() => clearInterval(clock))
  }, { immediate: true })
</script>
<style scoped>
.activity-bar {
  box-sizing:border-box;
  width:100%;
  min-height:44px;
  display:grid;
  grid-template-columns:minmax(0,1fr) auto auto;
  align-items:center;
  gap:8px;
  padding:0 10px env(safe-area-inset-bottom,0px);
  border-top:1px solid #d9e1dc;
  background:#fafbf9;
  color:#405449;
  font:13px/1.45 system-ui,sans-serif;
}
.leave-hint { grid-column:1 / -1; padding-bottom:6px; color:#52645d; font-size:12px; }
.activity-bar [role=timer] {grid-column:2;white-space:nowrap;font-size:12px;font-variant-numeric:tabular-nums;color:#52645d}
.activity-bar [role=status] {overflow-wrap:anywhere;padding:4px 0}
/* Only a long agent reply is abbreviated. Keep errors and recovery instructions legible. */
.activity-bar .reply {display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.activity-bar a,.activity-bar button {
  grid-column:3;
  display:inline-flex;
  align-items:center;
  min-width:44px;
  min-height:44px;
  padding:0;
  background:none;
  border:none;
  color:#21604d;
  text-decoration:underline;
  text-underline-offset:3px;
  white-space:nowrap;
  cursor:pointer;
  font:inherit;
}
</style>
