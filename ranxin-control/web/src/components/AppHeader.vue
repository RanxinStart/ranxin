<script setup lang="ts">
import { Terminal, LogOut, User } from 'lucide-vue-next'
import { currentUser, logout } from '../auth'
</script>

<template>
  <header class="fixed top-0 left-0 right-0 h-16 bg-rx-panel border-b border-rx-border z-50 flex items-center px-6">
    <div class="flex items-center gap-3">
      <div class="w-8 h-8 rounded bg-rx-primary flex items-center justify-center">
        <Terminal class="w-5 h-5 text-white" />
      </div>
      <h1 class="text-lg font-semibold tracking-wide">RANXIN CONTROL</h1>
    </div>
    <div class="ml-auto flex items-center gap-4">
      <div class="flex items-center gap-2 text-sm text-rx-muted">
        <User class="w-4 h-4" />
        <span>{{ currentUser || '未知用户' }}</span>
      </div>
      <button
        class="flex items-center gap-1.5 text-sm text-rx-muted hover:text-rx-danger transition-colors"
        @click="logout"
      >
        <LogOut class="w-4 h-4" />
        退出
      </button>
    </div>
  </header>
</template>
