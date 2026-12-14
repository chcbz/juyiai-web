<template>
  <p v-if="editing && !editState" role="alert">原任务参数不可用，请刷新后核对。</p>
  <p v-else-if="created" role="status">已创建，请到「我的 → 定时任务」查看关联事项。</p>
  <CodeToolFrame v-else :files="page.files" :title="page.title" :schedule="request" :state="editState" />
  <dialog ref="dialog" aria-label="确认定时任务" @cancel.prevent="cancel">
    <template v-if="pending">
      <h3>确认定时任务</h3>
      <p>「{{ page.title }}」 · {{ pending.input }}</p>
      <p>{{ periods.get(pending.period) }} 09:00（北京时间），至 {{ pending.endDate }}（含）</p>
      <ToolResultFields :skill="page.resultSkill" :parameters="pending.parameters" />
      <p>每期自动创建事项并自动验收（0 文）。</p>
      <p v-if="page.description">{{ page.description }}</p>
      <p v-if="editing">修改只影响后续派单。{{ editing.state === 'PAUSED' ? '保存后仍为暂停状态。' : editing.state === 'ENDED' ? '保存后将重新启用。' : '' }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <button :disabled="busy" @click="cancel">取消</button>
      <button :disabled="busy" @click="confirm">{{ busy ? '保存中…' : editing ? '同意并保存修改' : '同意并创建' }}</button>
    </template>
  </dialog>
</template>
<script setup>
import { ref, onBeforeUnmount } from 'vue'
import { agentApi } from '../../composables/useHttp.js'
import ToolResultFields from './ToolResultFields.vue'
import { resultParameters } from './resultParameters.js'
import CodeToolFrame from './CodeToolFrame.vue'
const props = defineProps({ page:Object, code:String, agentId:String, draft:Boolean, editing:Object })
const emit = defineEmits(['saved'])
// Only validated form fields cross the isolated frame boundary, never the schedule row.
function initialState(item) {
  if (!item) return null
  const { input, period, endDate, parametersJson } = item
  let parameters
  try { parameters = resultParameters(props.page.resultSkill, parametersJson ? JSON.parse(parametersJson) : undefined) }
  catch { return null }
  return { schedule: { input, period, endDate, ...(parameters ? { parameters } : {}) } }
}
const editState = initialState(props.editing)
const periods = new Map([['DAILY','每天'],['WEEKLY','每周一'],['MONTHLY','每月 1 日']])
const dialog=ref(null), pending=ref(null), busy=ref(false), created=ref(false), error=ref('')
const ctrl=new AbortController()
let resolve, reject, intent
function request({input,period,endDate,parameters}) {
  if (props.draft) throw Error('仅供预览，请发布后使用。')
  if (pending.value || created.value || ctrl.signal.aborted) throw Error('请勿重复提交。')
  if (!periods.has(period) || typeof endDate!=='string' || !/^\d{4}-\d\d-\d\d$/.test(endDate)
    || typeof input!=='string' || !input.trim() || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(input)
    || input.length>200) throw Error('请核对输入、周期和结束日期。')
  const fields={input:input.trim(),period,endDate}
  const args=resultParameters(props.page.resultSkill,parameters)
  if(args) fields.parameters=args
  const key=JSON.stringify(fields)
  if (intent?.key!==key) intent={key,id:props.editing?.id ?? crypto.randomUUID()}
  pending.value=fields;error.value='';dialog.value.showModal()
  return new Promise((ok,fail)=>{resolve=ok;reject=fail})
}
function cancel(){
  if (busy.value || !pending.value) return
  dialog.value.close();pending.value=null;reject(Error('已取消'))
}
onBeforeUnmount(()=>{ctrl.abort();reject?.(Error('工具已关闭'))})
async function confirm(){
  if (busy.value || !pending.value) return
  busy.value=true;error.value=''
  try {
    const {id}=intent
    const edit=props.editing
    const path='/my-schedules/subscriptions'
    const target=props.agentId ? {agentId:props.agentId} : {schedulePersona:props.page.schedulePersona}
    const binding=edit ? {revision:edit.revision} : {id,...target,code:props.code,publicationSha:props.page.publicationSha}
    const result=await agentApi.post(edit ? `${path}/${encodeURIComponent(id)}/edit` : path,
      {...binding,fields:{...pending.value},autoConsent:true},{needAuth:true,autoLoading:false,signal:ctrl.signal})
    if(ctrl.signal.aborted)return
    if(result.id!==id)throw Error('回执不匹配')
    resolve(edit ? {updated:true} : {created:true})
    dialog.value.close();pending.value=null;intent=null
    if(edit) emit('saved')
    else created.value=true
  } catch(e) {
    error.value=({SUBSCRIPTION_CONFLICT:'任务已变更，请关闭并刷新。',INVALID_ACCOUNT:'请取消并检查接收账号。',NO_REMAINING_RUN:'请取消并延后结束日期。',TOOL_UNAVAILABLE:'工具已变更，请重新打开。',AGENT_REQUIRED:'请先绑定对应好汉，或从本人密议打开。'})[e.code] || '保存未确认，请到「我的」核对或重试。'
  } finally {busy.value=false}
}
</script>
<style scoped>
dialog{max-width:min(86vw,400px);max-height:80vh;border:0;border-radius:16px;padding:20px;color:#253b35;overflow-wrap:anywhere;line-height:1.6}dialog::backdrop{background:#13272180}button{padding:10px 16px;margin:12px 10px 0 0;border:0;border-radius:9px}button:last-child{background:#285446;color:white}iframe{height:68svh}
</style>
