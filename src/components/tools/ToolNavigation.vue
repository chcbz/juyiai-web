<template>
  <nav aria-label="聚义快捷工具"><RouterLink v-for="[key,label] in entries" :key="key" :to="publicEntryTarget(`/tools/${key}`, $route.query)">{{ label }}</RouterLink></nav>
</template>
<script setup>
import { publicEntryTarget } from '../../utils/publicEntryNavigation.js'
const entries = [['white-square','方图加白边'],['image-resize','图片改尺寸'],['text-check','投稿字数核对']]
</script>
<style scoped>
nav{display:flex;gap:1em;flex-wrap:wrap;margin-bottom:2em}nav a{color:#71351e}nav .router-link-active{font-weight:bold}
</style>
