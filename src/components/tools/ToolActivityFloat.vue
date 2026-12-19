<template>
  <aside class="activity-bar" aria-label="任务动态">
    <span role="status">{{ (!notice.terminal && notice.reply) || notice.label }}</span>
    <small v-if="elapsed" role="timer" aria-live="off">已用 {{ elapsed }}</small>
    <button v-if="notice.retry" type="button" @click="$emit('retry')">重新连接</button>
    <RouterLink v-else-if="notice.canLeave" :to="historyTarget">
      {{ notice.terminal ? '返回使用记录' : '稍后可从「使用记录」找回' }}
    </RouterLink>
  </aside>
</template>
<script setup>
import { ref, watch } from 'vue'
const props = defineProps({ notice: { type: Object, required: true }, historyTarget: Object })
defineEmits(['retry'])
const elapsed = ref('')
// Anchor to authenticated server time, never to page mount or the device wall clock.
watch([() => props.notice.terminal, () => props.notice.timing?.createdAt, () => props.notice.timing?.serverTime],
  ([terminal, createdAt, serverTime], _, cleanup) => {
    elapsed.value = ''
    if (terminal || !createdAt || !(serverTime >= createdAt)) return
    const start = performance.now()
    const tick = () => {
      const seconds = Math.floor((serverTime - createdAt + performance.now() - start) / 1000)
      elapsed.value = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
    }
    tick()
    const clock = setInterval(tick, 1000)
    cleanup(() => clearInterval(clock))
  }, { immediate: true })
</script>
<style scoped>
.activity-bar{box-sizing:border-box;width:100%;border-top:1px solid #d9e1dc;background:#fafbf9;color:#405449;padding:6px 12px calc(6px + env(safe-area-inset-bottom,0px));font:14px/1.45 system-ui,sans-serif;display:flex;flex-wrap:wrap;align-items:center;gap:2px 12px}
.activity-bar [role=timer]{font-size:12px;font-variant-numeric:tabular-nums;color:#52645d}
.activity-bar [role=status]{flex:1 1 128px;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.activity-bar a,.activity-bar button{background:none;border:none;color:#21604d;text-decoration:underline;cursor:pointer;padding:0;min-height:44px;display:inline-flex;align-items:center;font:inherit}
</style>
