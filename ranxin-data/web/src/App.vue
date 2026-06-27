<template>
  <RouterView />
  <!-- 全局扫描线叠加层（HUD CRT 质感） -->
  <div class="cyber-scanline" aria-hidden="true"></div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { router } from './router'

onMounted(() => {
  // 初始化逻辑占位
})
</script>
