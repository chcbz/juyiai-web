<template>
  <nav aria-label="聚义 · 顺手小工具"><RouterLink :to="publicEntryTarget('/quick-tools', $route.query)">工具首页</RouterLink><RouterLink v-for="[key,label] in entries" :key="key" :to="publicEntryTarget(`/tools/${key}`, $route.query)">{{ label }}</RouterLink></nav>
</template>
<script setup>
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
import { entries } from './toolEntries.js'
</script>
<style scoped>
nav{display:flex;gap:1em;flex-wrap:wrap;margin-bottom:2em}nav a{color:#71351e}nav .router-link-active{font-weight:bold}
</style>
