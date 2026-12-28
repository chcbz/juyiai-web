<template>
  <section class="team-results" aria-label="正式成果">
    <p v-if="failed" role="alert">
      暂时无法核对本批成果，请重试。
      <button type="button" @click="attempt++">重试</button>
    </p>
    <p v-else-if="!rows.length" role="status">正在读取并核对正式成果…</p>
    <article v-for="(item, index) in rows" :key="item.artifactId">
      <h3>成果 {{ index + 1 }} · {{ item.label }}</h3>
      <template v-if="item.shots">
        <p class="preview-note">分镜排版预览 · 复制和下载均为 JSON 原文</p>
        <ol>
          <li v-for="(shot, i) in item.shots" :key="i">
            <strong>第 {{ i + 1 }} 镜</strong> <span>{{ shot.range }}</span>
            <dl>
              <dt>画面</dt><dd>{{ shot.visual }}</dd>
              <dt>字幕</dt><dd>{{ shot.caption }}</dd>
            </dl>
          </li>
        </ol>
        <details>
          <summary>核对 JSON 原文</summary>
          <pre>{{ item.text }}</pre>
        </details>
      </template>
      <pre v-else>{{ item.text }}</pre>
      <button type="button" @click="copy(item)">复制原文</button>
      <button type="button" @click="download(item, index)">下载原文</button>
      <span v-if="feedback?.item === item" role="status">{{ feedback.message }}</span>
    </article>
  </section>
</template>
<script setup>
import { ref, shallowRef, watch } from 'vue'
import { agentApi } from '../../composables/useHttp.js'
import { presentTeamResult, readTeamResults } from '../../composables/juyiting/hallTeamResults.js'

const props = defineProps({ target: { type: Object, required: true } })
const emit = defineEmits(['verified'])
const rows = shallowRef([])
const feedback = shallowRef(null)
const failed = ref(false)
const attempt = ref(0)

watch([() => props.target, attempt], async ([target], previous, onCleanup) => {
  const controller = new AbortController()
  const { signal } = controller
  onCleanup(() => {
    controller.abort()
    rows.value = []
    feedback.value = null
  })
  failed.value = false
  emit('verified', null)
  try {
    const results = await readTeamResults(agentApi, target, signal)
    if (signal.aborted) return
    rows.value = results.map(presentTeamResult)
    emit('verified', target)
  } catch {
    if (!signal.aborted) failed.value = true
  }
}, { immediate: true, deep: true, flush: 'sync' })

async function copy (item) {
  let message
  try {
    await navigator.clipboard.writeText(item.text)
    message = '已复制原文。'
  } catch {
    message = '复制失败，请选中原文手动复制。'
  }
  if (rows.value.includes(item)) feedback.value = { item, message }
}
function download (item, index) {
  let url
  feedback.value = null
  try {
    url = URL.createObjectURL(new Blob([item.text], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `正式成果-${index + 1}.txt`
    link.click()
  } catch {
    feedback.value = { item, message: '下载失败，请复制原文保存。' }
  } finally {
    if (url) URL.revokeObjectURL(url)
  }
}
</script>
<style scoped>
.team-results { min-width: 0; overflow-wrap: anywhere; }
article { padding: 12px 0; border-top: 1px solid var(--hall-border, #e3e5dc); }
h3 { margin: 0; font-size: 15px; }
.preview-note { margin: 6px 0; font-size: 13px; }
ol { margin: 0; padding: 0; list-style: none; }
li { margin-top: 8px; padding: 10px; border-radius: 7px; background: var(--hall-surface-subtle, #f3f3ed); }
li span { margin-left: 8px; font-variant-numeric: tabular-nums; }
dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 10px; margin: 6px 0 0; line-height: 1.6; }
dd { margin: 0; white-space: pre-wrap; }
summary { padding: 12px 0; cursor: pointer; }
pre { margin: 8px 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; line-height: 1.65; user-select: text; }
button { margin-right: 8px; min-height: 44px; padding: 8px 12px; font: inherit; color: inherit; background: transparent; border: 1px solid var(--hall-border-strong, #ccd2c5); border-radius: 7px; cursor: pointer; }
button:hover { background: var(--hall-surface-subtle, #f3f3ed); }
button:focus-visible, summary:focus-visible { outline: 3px solid var(--hall-focus-ring, #923f3052); }
</style>
