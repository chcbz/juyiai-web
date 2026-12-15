<template>
  <fieldset v-if="video || skill === 'message-send'">
    <legend>事项步骤 · {{ video ? '视频制作与公开投稿' : '消息发送' }}</legend>
    <template v-if="video">
      <label>本人 B 站 MID
        <input inputmode="numeric" required pattern="[1-9][0-9]{0,18}" maxlength="19" :value="modelValue.mid"
          @input="emit('update:modelValue', { ...modelValue, mid: $event.target.value, publish: '' })">
      </label>
      <label class="publication"><input type="checkbox" required :checked="modelValue.publish === 'PUBLIC'"
        @change="emit('update:modelValue', { ...modelValue, publish: $event.target.checked ? 'PUBLIC' : '' })">
        授权每期将事项成果制作成视频并在上述账号公开投稿。视频公开核验通过后才发送链接。</label>
    </template>
    <label>接收类型
      <select :value="modelValue.channel" @change="changeChannel">
        <option value="EMAIL">邮箱</option><option value="WECHAT">微信</option>
      </select>
    </label>
    <small v-if="wechat">请先添加微信号 zi_xxx_yue 为好友，再填写自己的微信号。</small>
    <label>接收账号
      <input :type="wechat ? 'text' : 'email'" :value="modelValue.account" required autocomplete="off"
        :maxlength="wechat ? 64 : 254" :placeholder="wechat ? '你的微信号' : '你的邮箱'"
        @input="emit('update:modelValue', { ...modelValue, account: $event.target.value })">
    </label>
    <small>每期事项将{{ video ? '视频链接' : '成果' }}发送至上述账号，渠道受理后自动验收。受理不代表已送达。</small>
  </fieldset>
</template>
<script setup>
import { computed } from 'vue'
const props = defineProps({ skill: String, modelValue: Object })
const emit = defineEmits(['update:modelValue'])
const video = computed(() => props.skill === 'bilibili-publish')
const wechat = computed(() => props.modelValue?.channel === 'WECHAT')
function changeChannel (event) {
  emit('update:modelValue', { ...props.modelValue, channel: event.target.value, account: '' })
}
</script>
<style scoped>
.publication{display:block}.publication input{width:auto;vertical-align:middle}fieldset{display:grid;gap:10px;min-width:0;margin:0;padding:12px;border:1px solid #ccd9d4;border-radius:10px;overflow-wrap:anywhere}
label{display:grid;gap:4px;min-width:0}select,input{box-sizing:border-box;width:100%;min-width:0;border:1px solid #bccdc6;border-radius:8px;padding:9px;background:white;font:inherit;color:inherit}small{line-height:1.6}
</style>
