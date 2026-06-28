<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Shield, Lock, User } from 'lucide-vue-next'
import { login } from '../api'
import { checkAuth } from '../auth'

const router = useRouter()
const username = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)

async function submit() {
  loading.value = true
  error.value = ''
  try {
    await login(username.value.trim(), password.value)
    await checkAuth()
    router.push('/dashboard')
  } catch (e: any) {
    error.value = e.message || '登录失败'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="min-h-screen flex items-center justify-center bg-rx-bg px-4">
    <div class="w-full max-w-md bg-rx-panel border border-rx-border rounded-2xl p-8 shadow-xl">
      <div class="flex items-center justify-center mb-8">
        <div class="p-3 rounded-full bg-rx-primary/10">
          <Shield class="w-8 h-8 text-rx-primary" />
        </div>
      </div>
      <h1 class="text-2xl font-bold text-center mb-2">Ranxin Control</h1>
      <p class="text-rx-muted text-center mb-8">统一控制面登录</p>

      <div v-if="error" class="mb-4 p-3 rounded-lg bg-rx-danger/10 text-rx-danger text-sm border border-rx-danger/20">
        {{ error }}
      </div>

      <form @submit.prevent="submit" class="space-y-5">
        <div>
          <label class="block text-sm text-rx-muted mb-1">账号</label>
          <div class="relative">
            <User class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-rx-muted" />
            <input
              v-model="username"
              type="text"
              required
              class="w-full bg-rx-bg border border-rx-border rounded-lg py-2.5 pl-10 pr-3 text-sm focus:outline-none focus:border-rx-primary"
              placeholder="ranxin"
            />
          </div>
        </div>
        <div>
          <label class="block text-sm text-rx-muted mb-1">密码</label>
          <div class="relative">
            <Lock class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-rx-muted" />
            <input
              v-model="password"
              type="password"
              required
              class="w-full bg-rx-bg border border-rx-border rounded-lg py-2.5 pl-10 pr-3 text-sm focus:outline-none focus:border-rx-primary"
              placeholder="••••••••"
            />
          </div>
        </div>
        <button
          type="submit"
          :disabled="loading"
          class="w-full py-2.5 rounded-lg bg-rx-primary text-rx-bg font-medium hover:bg-rx-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {{ loading ? '登录中...' : '登录' }}
        </button>
      </form>
    </div>
  </div>
</template>
