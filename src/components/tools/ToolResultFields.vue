<template>
  <fieldset v-if="skill === 'message-send' && parameters">
    <legend>事项步骤 · 消息发送</legend>
    <p>{{ channels[parameters.channel] }}：{{ parameters.account }}</p>
    <small>每期将成果发送至上述已授权账号，渠道受理后再自动验收。受理不代表已送达。</small>
  </fieldset>
</template>
<script setup>
defineProps({ skill: String, parameters: Object })
const channels = { EMAIL: '邮箱', WECHAT: '微信' }
</script>
<style scoped>
fieldset{display:grid;gap:10px;min-width:0;margin:12px 0;padding:12px;border:1px solid #ccd9d4;border-radius:10px;overflow-wrap:anywhere}small{line-height:1.6}
</style>
