<template>
  <main class="text-check"><ToolNavigation />
    <small>聚义 · 本机文稿工具</small><h1>投稿字数核对</h1>
    <p>粘贴即数。只数正文汉字，不计标题、标点、数字和空格，不上传文稿。</p>
    <label>正文<textarea v-model="body" rows="7" placeholder="粘贴待交的正文"></textarea></label>
    <p role="status"><strong>{{ count }} 个汉字</strong> · {{ verdict }}</p>
    <details><summary>设置字数要求（可选）</summary><label>最少 <input
      v-model="min"
      type="number"
      min="0"
      inputmode="numeric"
    /></label><label>最多 <input
      v-model="max"
      type="number"
      min="0"
      inputmode="numeric"
    /></label></details>
    <label>标题（导出时需要）<input v-model="title" placeholder="文章标题" /></label>
    <button :disabled="!canSave || busy" @click="save">保存 TXT</button><p role="status">{{ feedback }}</p>
  </main>
</template>
<script setup>
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import ToolNavigation from './ToolNavigation.vue'
import { saveOutputBlob } from '../../utils/outputDownload.js'
const body = ref(''), title = ref(''), min = ref(''), max = ref(''), busy = ref(false), feedback = ref('')
const count = computed(() => (body.value.match(/\p{Script=Han}/gu) || []).length)
const range = computed(() => [min.value === '' ? 0 : Number(min.value),max.value === '' ? Number.MAX_SAFE_INTEGER : Number(max.value)])
const valid = computed(() => range.value.every(n => Number.isSafeInteger(n) && n >= 0) && range.value[0] <= range.value[1])
const verdict = computed(() => !valid.value ? '请填写有效的字数范围' : count.value < range.value[0] ? `还差 ${range.value[0] - count.value} 字` : count.value > range.value[1] ? `超出 ${count.value-range.value[1]} 字` : min.value !== '' || max.value !== '' ? '符合所设字数范围' : '未设字数要求')
const canSave = computed(() => valid.value && count.value >= range.value[0] && count.value <= range.value[1] && title.value.trim() && body.value.trim() && !/[\r\n\0]/.test(title.value) && !body.value.includes('\0'))
let epoch=0
function invalidate () { epoch++; feedback.value=''; busy.value=false }
watch([body,title,min,max], invalidate, { flush:'sync' });onBeforeUnmount(invalidate)
async function save () {
  if (!canSave.value || busy.value) return
  const current=epoch; busy.value=true
  try { await saveOutputBlob({blob:new Blob([`${title.value}\n\n${body.value}\n`],{type:'text/plain'}),item:{name:`${title.value}.txt`},isCurrent:()=>epoch===current});if(epoch===current)feedback.value='已发起保存。' }
  catch(e){if(epoch===current)feedback.value=e.message}finally{if(epoch===current)busy.value=false}
}
</script>
<style scoped>
.text-check{max-width:560px;margin:auto;padding:24px 18px 48px;color:#30261d;line-height:1.65}.text-check label{display:block;margin:1em 0}.text-check textarea,.text-check input{box-sizing:border-box;display:block;width:100%;font:inherit;padding:.5em;border:1px solid #aaa;border-radius:8px}.text-check button{background:#773e24;color:white;padding:.6em 1.4em;border:0;border-radius:8px;font:inherit}.text-check button:disabled{opacity:.5}.text-check summary{cursor:pointer}
</style>
