<template><main class="single-tool"><ToolNavigation/><h1>B站视频字幕提取</h1><p>粘贴 BV 号或完整视频链接，读取当前分 P 可公开访问的字幕；不转录音频，不读取你的 B 站账号。</p><form @submit.prevent="extract"><label>视频地址或 BV 号<input v-model="link" required maxlength="2048" placeholder="https://www.bilibili.com/video/BV…" @input="reset" /></label><button :disabled="busy">{{busy?'正在读取…':'提取字幕'}}</button></form><p>也可从自己的 BCC / JSON 字幕文件提取正文，文件不会上传。</p><label>导入字幕文件<input type="file" accept=".bcc,.json,application/json" @change="importFile" /></label><p role="status">{{message}}</p><template v-if="text"><label>字幕正文<textarea :value="text" readonly rows="10" /></label><button @click="save">保存 TXT</button></template></main></template>
<script setup>
import {ref,onBeforeUnmount} from 'vue'
import ToolNavigation from './ToolNavigation.vue'
import {createApi} from '../../composables/useHttp.js'
import {saveOutputBlob} from '../../utils/outputDownload.js'
import {videoRef,transcript} from './subtitles.js'
const link=ref(''),text=ref(''),message=ref(''),busy=ref(false),api=createApi('/media');let id=0,controller
function reset(){id++;controller?.abort();busy.value=false;text.value='';message.value=''}
onBeforeUnmount(reset)
async function extract(){reset();const n=id;try{const {bv,part}=videoRef(link.value);busy.value=true;controller=new AbortController();const doc=await api.get('/bilibili-subtitles',{bv,part},{needAuth:false,signal:controller.signal});if(n!==id)return;text.value=transcript(JSON.stringify(doc));message.value='已提取公开视频字幕。'}catch(e){if(n===id)message.value=e.message||'字幕暂不可读取。'}finally{if(n===id)busy.value=false}}
async function importFile(e){const f=e.target.files[0];e.target.value='';if(!f)return;reset();const n=id;try{if(f.size>2097152)throw Error('字幕文件不能超过 2 MB。');const result=transcript(await f.text());if(n===id){text.value=result;message.value='已从文件提取字幕。'}}catch(e){if(n===id)message.value=e.message}}
async function save(){const n=id;try{await saveOutputBlob({blob:new Blob([text.value+'\n'],{type:'text/plain;charset=utf-8'}),item:{name:'B站视频字幕.txt'},isCurrent:()=>n===id})}catch(e){if(n===id)message.value=e.message}}
</script><style src="./singleTool.css" scoped></style>
