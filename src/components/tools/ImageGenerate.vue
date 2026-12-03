<template><main class="single-tool"><ToolNavigation/><h1>图片生成</h1><p>写下画面要求，带入工作台交给具备「图片生成」技能的好汉。你确认委托后才开始生成，成品在事项中预览和下载。</p><form @submit.prevent="next"><label>画面描述<textarea v-model.trim="prompt" maxlength="1800" required rows="5" placeholder="例如：一张横版水彩插画，清晨的小船停在江南石桥旁，无文字。" /></label><button :disabled="!prompt">带入工作台生成</button></form><p role="status">{{notice||'需要登录；打开草稿不会自动下单或扣费。'}}</p></main></template>
<script setup>
import {ref} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import ToolNavigation from './ToolNavigation.vue'
import {publicEntryTarget} from '../../utils/publicEntryNavigation.js'
const route=useRoute(),router=useRouter(),prompt=ref(''),notice=ref('')
async function next(){if(!prompt.value)return;try{sessionStorage.setItem('juyi.image-request',JSON.stringify({prompt:prompt.value,at:Date.now()}));await router.push(publicEntryTarget('/juyiting',route.query,{compose:'image-generate'}))}catch{notice.value='无法打开工作台，请检查浏览器是否允许会话存储。'}}
</script><style src="./singleTool.css" scoped></style>
