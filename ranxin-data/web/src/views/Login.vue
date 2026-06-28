<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Database, Lock, User } from 'lucide-vue-next'
import { authApi } from '@/api'
import { checkAuth } from '@/auth'

const router = useRouter()
const username = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)

async function submit() {
  loading.value = true
  error.value = ''
  try {
    await authApi.login(username.value.trim(), password.value)
    await checkAuth()
    router.push('/')
  } catch (e: any) {
    error.value = e.message || '登录失败'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="min-h-screen flex items-center justify-center px-4">
    <div
      class="w-full max-w-md cyber-card cyber-card-glow p-8 animate-fadeInUp"
      style="border-radius: var(--radius-lg)"
    >
      <div class="flex items-center justify-center mb-6">
        <div
          class="p-3 rounded-full"
          style="
            background: rgba(0, 240, 255, 0.1);
            box-shadow: 0 0 16px var(--glow-cyan);
          "
        >
          <Database class="w-8 h-8" style="color: var(--accent-cyan)" />
        </div>
      </div>

      <h1 class="text-2xl font-bold text-center mb-1" style="font-family: var(--font-heading)">
        NeonDB
      </h1>
      <p class="text-center mb-8" style="color: var(--text-muted)">
        RANXIN · 数据中枢登录
      </p>

      <div
        v-if="error"
        class="mb-5 p-3 rounded text-sm border"
        style="
          background: rgba(255, 45, 123, 0.1);
          border-color: rgba(255, 45, 123, 0.3);
          color: var(--accent-magenta);
        "
      >
        {{ error }}
      </div>

      <form @submit.prevent="submit" class="space-y-5">
        <div>
          <label class="block text-xs mb-1.5 tracking-wider" style="color: var(--text-secondary)">
            账号
          </label>
          <div class="relative">
            <User
              class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4"
              style="color: var(--text-muted)"
            />
            <input
              v-model="username"
              type="text"
              required
              class="cyber-input pl-10"
              placeholder="ranxin"
            />
          </div>
        </div>

        <div>
          <label class="block text-xs mb-1.5 tracking-wider" style="color: var(--text-secondary)">
            密码
          </label>
          <div class="relative">
            <Lock
              class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4"
              style="color: var(--text-muted)"
            />
            <input
              v-model="password"
              type="password"
              required
              class="cyber-input pl-10"
              placeholder="••••••••"
            />
          </div>
        </div>

        <button
          type="submit"
          :disabled="loading"
          class="cyber-btn cyber-btn-primary w-full"
          style="padding: 10px 14px"
        >
          {{ loading ? '登录中...' : '登录' }}
        </button>
      </form>
    </div>
  </div>
</template>
