<template>
  <fieldset v-if="skill === 'message-send' && parameters">
    <legend>事项步骤 · 消息发送</legend>
    <template v-if="edit">
      <label>接收类型
        <select :value="parameters.channel" @change="$emit('update:parameters', { channel: $event.target.value, account: '' })">
          <option v-for="(label, key) in channels" :key="key" :value="key">{{ label }}</option>
        </select>
      </label>
      <small v-if="parameters.channel === 'WECHAT'">请先添加微信号 zi_xxx_yue 为好友。</small>
      <label>接收账号
        <input :value="parameters.account" :type="types[parameters.channel]" maxlength="254" required
          @input="$emit('update:parameters', { ...parameters, account: $event.target.value.trim() })" />
      </label>
    </template>
    <p v-else>{{ channels[parameters.channel] }}：{{ parameters.account }}</p>
    <small>每期将成果发送至上述已授权账号，渠道受理后再自动验收。受理不代表已送达。短信可能产生费用。</small>
  </fieldset>
</template>
<script setup>
defineProps({ skill: String, parameters: Object, edit: Boolean })
defineEmits(['update:parameters'])
const channels = { EMAIL: '邮箱', SMS: '短信', WECHAT: '微信' }
const types = { EMAIL: 'email', SMS: 'tel', WECHAT: 'text' }
</script>
<style scoped>
fieldset{display:grid;gap:10px;min-width:0;margin:12px 0;padding:12px;border:1px solid #ccd9d4;border-radius:10px;overflow-wrap:anywhere}label{display:grid;gap:6px}input,select{min-width:0;padding:9px;border:1px solid #ccd9d4;border-radius:8px;font:inherit}small{line-height:1.6}
</style>
