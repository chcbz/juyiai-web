<template>
  <section
    ref="container"
    class="pdf-document-preview"
    aria-label="PDF 原文件预览"
    :aria-busy="busy"
  >
    <p v-if="busy" role="status">正在读取 PDF…</p>
    <p v-if="state.status === 'error'" role="alert">{{ state.message }}</p>
    <canvas
      v-show="state.status === 'ready' || state.status === 'rendering'"
      ref="canvas"
      role="img"
      :aria-label="`PDF 第 ${state.page} 页`"
    ></canvas>
    <div
      v-if="state.pageCount"
      class="pdf-page-navigation"
      role="group"
      aria-label="PDF 分页"
    >
      <button type="button" :aria-disabled="busy || state.page <= 1" @click="turnPage(-1, $event)">上一页</button>
      <span role="status">{{ busy ? '读取中…' : `第 ${state.page} / ${state.pageCount} 页` }}</span>
      <button type="button" :aria-disabled="busy || state.page >= state.pageCount" @click="turnPage(1, $event)">下一页</button>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createPdfPreviewSession } from '@/utils/pdfPreviewSession'
const props = defineProps({ blob: { type: Object, required: true } })
const container = ref(null), canvas = ref(null)
const state = ref({ status: 'loading', page: 1, pageCount: 0, message: '' })
const busy = computed(() => ['loading', 'loaded', 'rendering'].includes(state.value.status))
const session = createPdfPreviewSession({ onState: value => { state.value = value } })
let disposed = false, observer = null, lastWidth = 0, sourceGeneration = 0
const showPage = number => {
  if (disposed || !canvas.value || !container.value) return
  const width = container.value.clientWidth
  if (width <= 0) return
  lastWidth = width
  return session.render(canvas.value, width, number, window.devicePixelRatio || 1)
}
const turnPage = (delta, event) => {
  const target = state.value.page + delta
  if (busy.value || target < 1 || target > state.value.pageCount) return
  // A native disabled button loses focus. Keep Esc inside the panel, without
  // moving focus back if the user leaves the controls during rendering.
  event.currentTarget.focus({ preventScroll: true })
  void showPage(target)
}
watch(() => props.blob, async blob => {
  // Clear the previous source synchronously, before the next Vue paint.
  const current = ++sourceGeneration
  session.close()
  state.value = { status: 'loading', page: 1, pageCount: 0, message: '' }
  await nextTick()
  if (!disposed && current === sourceGeneration && await session.open(blob) && current === sourceGeneration) await showPage(1)
}, { immediate: true })
onMounted(() => {
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(() => {
    const width = container.value?.clientWidth
    if (width > 0 && width !== lastWidth && ['loaded', 'ready', 'rendering'].includes(state.value.status)) void showPage(state.value.page)
  })
  observer.observe(container.value)
})
onBeforeUnmount(() => { disposed = true; observer?.disconnect(); session.close() })
</script>

<style scoped>
/* Reserve the scrollbar only on PDF scroll hosts: a narrower canvas would
   otherwise become short enough to remove the scrollbar and repeat. */
:global(.personal-workspace.is-hall-treasure:has(.pdf-document-preview)),
:global(.personal-workspace .babao-modal:has(.pdf-document-preview)),
:global(.quick-material-preview:has(.pdf-document-preview)) { scrollbar-gutter: stable; }
.pdf-document-preview { position: relative; width: 100%; min-width: 0; min-height: 44px; }
.pdf-document-preview > p[role="status"] { position: absolute; inset: 0 auto auto 0; margin: 0; }
.pdf-document-preview[aria-busy="true"] canvas { visibility: hidden; }
.pdf-document-preview canvas { display: block; max-width: 100%; margin: 0 auto; }
.pdf-page-navigation { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 12px; margin-top: 12px; }
.pdf-page-navigation span { min-width: 5em; text-align: center; }
.pdf-page-navigation button { min-height: 44px; }
.pdf-page-navigation button[aria-disabled="true"] { opacity: .55; cursor: default; }
.pdf-page-navigation button:focus-visible { outline: 2px solid var(--hall-info, #21604d); outline-offset: 2px; }
</style>
