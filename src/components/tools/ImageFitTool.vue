<template>
  <main class="image-tool">
    <ToolNavigation />
    <small>聚义 · 本机图片工具</small>
    <h1>{{ white ? '方图加白边' : '图片改尺寸' }}</h1>
    <p>{{ white ? '把整张图放进白色方形画布，不裁边，不去除原背景。' : '把原图等比放进指定尺寸，不拉伸；空余区域保留透明。' }}</p>
    <label>成品尺寸 <select v-model.number="index"><option v-for="([w,h], i) in sizes" :key="i" :value="i">{{ w }} × {{ h }} 像素</option></select></label>
    <label class="choose">{{ file ? '换一张图' : '选图并生成' }}<input type="file" accept="image/jpeg,image/png" @change="choose" /></label>
    <small>静态 JPG / PNG · 不上传原图 · 无需登录</small>
    <p role="status">{{ message }}</p>
    <section v-if="preview"><img :src="preview" alt="成品预览" /><p>{{ sizes[index].join(' × ') }} 像素 · PNG</p><button :disabled="saving" @click="save">保存 PNG</button></section>
  </main>
</template>
<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import ToolNavigation from './ToolNavigation.vue'
import { makeImage } from './imageFit.js'
import { saveOutputBlob } from '../../utils/outputDownload.js'
const props = defineProps({ white: Boolean })
const sizes = computed(() => props.white ? [[800,800],[1080,1080],[1200,1200]] : [[800,600],[1080,1440],[1920,1080],[1080,1920]])
const file = shallowRef(null), index = ref(0), message = ref(''), preview = ref(''), saving = ref(false)
let epoch = 0, result = null
function clear () { epoch++; result = null; if (preview.value) URL.revokeObjectURL(preview.value); preview.value = ''; saving.value = false; message.value = '' }
function choose (event) { const selected = event.target.files[0]; event.target.value = ''; if (selected) file.value = selected }
watch(() => props.white, () => { clear(); file.value = null; index.value = 0 }, { flush: 'sync' })
watch([file,index], async () => {
  clear(); if (!file.value) return
  const current = epoch; message.value = '正在本机生成…'
  try { const blob = await makeImage(file.value, ...sizes.value[index.value], props.white); if (epoch !== current) return
    result = blob; preview.value = URL.createObjectURL(blob); message.value = '已生成，可预览并保存。'
  } catch (e) { if (current === epoch) message.value = e.message }
})
async function save () {
  if (!result || saving.value) return
  const current = epoch; saving.value = true
  try { await saveOutputBlob({ blob: result, item: { name: `聚义-${sizes.value[index.value].join('x')}.png` }, isCurrent: () => current === epoch }); if (current === epoch) message.value = '已发起保存，请在设备上确认。' }
  catch (e) { if (current === epoch) message.value = e.message }
  finally { if (current === epoch) saving.value = false }
}
onBeforeUnmount(clear)
</script>
<style scoped>
.image-tool{margin:0 auto;padding:24px 18px 48px;max-width:560px;color:#30261d;line-height:1.6}.image-tool nav{display:flex;gap:1em;margin-bottom:2em}.image-tool nav a{color:#71351e}.image-tool nav .router-link-active{font-weight:bold}.image-tool h1{margin:.25em 0}.image-tool select,.image-tool button,.choose{font:inherit;padding:.6em;border-radius:8px}.choose,.image-tool button{background:#773e24;color:white;border:none;cursor:pointer}.choose{position:relative;text-align:center;display:block;margin:1em 0 .4em}.choose input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}.choose:focus-within{outline:3px solid #2269be}.image-tool img{max-width:100%;max-height:36vh;border:1px solid #ccc}.image-tool small{color:#645747}
</style>
