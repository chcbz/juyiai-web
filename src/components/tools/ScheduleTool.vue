<template>
  <section v-if="guest" class="schedule-form">
    <p v-if="page.description">{{ page.description }}</p>
    <p>登录后可设置执行时间，确认前不会创建定时任务。</p>
    <button type="button" class="tool-primary" @click="emit('login')">登录后设置</button>
  </section>
  <p v-else-if="!initial" role="alert">任务参数无法读取，请刷新核对。</p>
  <p v-else-if="created" role="status">已创建，请到「我的 → 定时任务」查看关联事项。</p>
  <form v-else class="schedule-form" @submit.prevent="confirm">
    <fieldset :disabled="busy" class="schedule-body">
      <strong v-if="editing">{{ page.title }}</strong>
      <p v-if="page.description">{{ page.description }}</p>
      <label>{{ page.inputLabel }}
        <textarea v-model="input" rows="2" maxlength="200" required />
      </label>
      <ScheduleConfig :creating="!editing" :initial="initial.rule" :completed="Number(editing?.completed || 0)" :load-preview="loadPreview"
        @change="rule=$event" @ready="ready=$event" />
      <ToolResultFields v-if="page.resultSkill" v-model="parameters" :skill="page.resultSkill" />
      <p v-if="editing">修改只影响后续派单。{{ editing.state === 'PAUSED' ? '保存后仍为暂停状态。' : editing.state === 'ENDED' ? '保存后将重新启用。' : '' }}</p>
      <label v-if="!draft" class="consent"><input v-model="consent" type="checkbox" required>同意每期自动创建事项并自动验收（0 文）。</label>
      <p v-if="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="draft || busy || !consent || !ready || !input.trim()">{{ draft ? '仅供预览' : busy ? '保存中…' : editing ? '保存修改' : '创建定时任务' }}</button>
    </fieldset>
  </form>
</template>
<script setup>
import { ref, onBeforeUnmount } from 'vue'
import { agentApi } from '../../composables/useHttp.js'
import ScheduleConfig from './ScheduleConfig.vue'
import { initialRule } from './scheduleRule.js'
import ToolResultFields from './ToolResultFields.vue'
import { resultParameters } from './resultParameters.js'
const props = defineProps({ page:Object, code:String, draft:Boolean, editing:Object, guest:Boolean })
const emit = defineEmits(['saved','login'])
// The published task contract has one text input and optional result-skill arguments.
// Keep credentials and timing outside author scripts, including for older publications.
function readInitial () {
  const item = props.editing
  try {
    const values = item?.parametersJson ? JSON.parse(item.parametersJson) : undefined
    const video = props.page.resultSkill === 'bilibili-publish'
    if (video) {
      const args = item ? resultParameters(props.page.resultSkill, values) : { channel: 'EMAIL', account: '' }
      return { rule: initialRule(item || {}), parameters: { ...args, publish: '' } }
    }
    const parameters = !item && props.page.resultSkill === 'message-send'
      ? { channel: 'EMAIL', account: '' } : resultParameters(props.page.resultSkill, values)
    return { rule: initialRule(item || {}), parameters }
  } catch { return null }
}
const initial = readInitial()
const input = ref(props.editing?.input || ''), parameters = ref(initial?.parameters)
const rule = ref(null), consent = ref(false), ready = ref(false)
const busy = ref(false), created = ref(false), error = ref('')
const ctrl = new AbortController()
let intent
function loadPreview (value, signal) {
  return agentApi.post('/my-schedules/preview', { rule:value, ...(props.editing ? {id:props.editing.id} : {}) }, {needAuth:true,autoLoading:false,signal})
}
onBeforeUnmount(() => ctrl.abort())
async function confirm () {
  if (props.draft || busy.value || created.value || !ready.value || !consent.value || !rule.value) return
  const text = input.value.trim().replace(/[\r\n]+/g, ' ')
  if (!text || text.length > 200 || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(text)) {
    error.value = '请核对输入内容。'
    return
  }
  const fields = { input:text, rule:rule.value }
  try {
    const args = resultParameters(props.page.resultSkill, parameters.value)
    if (args) fields.parameters = args
  } catch { error.value = props.page.resultSkill === 'bilibili-publish' ? '请核对公开投稿授权及接收信息。' : '请核对接收信息。'; return }
  const key = JSON.stringify(fields)
  const edit = props.editing
  if (intent?.key !== key) intent = { key, id:edit?.id ?? crypto.randomUUID() }
  busy.value = true
  error.value = ''
  try {
    const { id } = intent
    const path = '/my-schedules/subscriptions'
    const binding = edit ? {revision:edit.revision} : {id,schedulePersona:props.page.schedulePersona,code:props.code,publicationSha:props.page.publicationSha}
    const result = await agentApi.post(edit ? `${path}/${encodeURIComponent(id)}/edit` : path,
      {...binding,fields,autoConsent:true}, {needAuth:true,autoLoading:false,signal:ctrl.signal})
    if (ctrl.signal.aborted) return
    if (result.id !== id) throw Error('回执不匹配')
    if (edit) emit('saved')
    else created.value = true
  } catch (e) {
    error.value = ({
      VIDEO_ACCOUNT_UNAVAILABLE: '暂时无法确认 B 站账号，请检查发布端是否在线，稍后重试。',
      VIDEO_SKILL_REQUIRED: '请先启用视频制作和 B 站投稿技能。',
      VIDEO_ACCOUNT_CHANGED: 'B 站账号已变更，请恢复原账号或重新订阅。',
      VIDEO_UNAVAILABLE:'视频投稿能力尚未启用。',SUBSCRIPTION_CONFLICT:'任务已变更，请关闭并刷新。',INVALID_ACCOUNT:'请检查接收账号。',NO_REMAINING_RUN:'没有下一次执行时间，请调整规则。',TOOL_UNAVAILABLE:'工具已变更，请重新打开。',AGENT_REQUIRED:'无法确定对应好汉，请检查角色绑定后重试。'})[e.code] || '保存未确认，请到「我的」核对或重试。'
  } finally { busy.value = false }
}
</script>
<style scoped>
.schedule-form{color:#253b35;line-height:1.55;overflow-wrap:anywhere}
.made-tool > .schedule-form{flex:1;min-height:0;overflow:auto;padding:12px 5px calc(24px + env(safe-area-inset-bottom))}
.schedule-body{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;min-width:0;border:0;padding:0;margin:0}
p{margin:0}textarea{display:block;box-sizing:border-box;width:100%;padding:10px;margin-top:6px;border:1px solid #bccdc6;border-radius:9px;background:white;color:inherit;font:inherit;resize:vertical}
.consent{display:flex;align-items:flex-start;gap:6px}.consent input{margin-top:5px}button{min-height:44px;border:0;border-radius:10px;background:#265647;color:white;font:inherit;cursor:pointer}button:disabled{opacity:.6;cursor:default}[role=alert]{color:#923f30}
</style>
