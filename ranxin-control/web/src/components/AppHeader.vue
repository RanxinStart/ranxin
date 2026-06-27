<script setup lang="ts">
import { Terminal } from 'lucide-vue-next'
</script>

<template>
  <header class="fixed top-0 left-0 right-0 h-16 bg-rx-panel border-b border-rx-border z-50 flex items-center px-6">
    <div class="flex items-center gap-3">
      <div class="w-8 h-8 rounded bg-rx-primary flex items-center justify-center">
        <Terminal class="w-5 h-5 text-white" />
      </div>
      <h1 class="text-lg font-semibold tracking-wide">RANXIN CONTROL</h1>
    </div>
    <div class="ml-auto text-sm text-rx-muted">
      统一控制面
    </div>
  </header>
</template>
