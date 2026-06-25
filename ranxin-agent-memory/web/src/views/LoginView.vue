<template>
  <div class="min-h-screen flex items-center justify-center relative p-5 login-root">
    <div class="vn-particles">
      <div v-for="i in 25" :key="i" class="particle" :style="particleStyle(i)"></div>
    </div>

    <div :class="[tailwindStyle.card, 'login-card-anim']">
      <div class="text-center mb-5">
        <h2 :class="tailwindStyle.title">记忆宫殿</h2>
        <p class="text-[var(--color-text-muted)] text-xs tracking-[2px] uppercase">Memory Palace · Access Terminal</p>
      </div>

      <div class="h-px bg-gradient-to-r from-transparent via-[var(--color-primary)] to-transparent my-4"></div>

      <form @submit.prevent="handleLogin" class="flex flex-col gap-5">
        <div class="flex flex-col gap-2">
          <label class="text-xs text-[var(--color-primary)] tracking-[1px] uppercase"><RIcon :icon="PersonOutline" :size="12" /> 账户</label>
          <input
            v-model="username"
            type="text"
            class="px-3 py-2 bg-[var(--color-bg-input)] border border-[var(--color-border-pink)] rounded-md text-[var(--color-text-primary)] text-[13px] outline-none transition-colors duration-200 focus:border-[var(--color-primary)]"
            placeholder="Enter username..."
            autocomplete="username"
          />
        </div>

        <div class="flex flex-col gap-1.5">
          <label class="text-xs text-[var(--color-primary)] tracking-[1px] uppercase"><RIcon :icon="LockClosedOutline" :size="12" /> 密码</label>
          <input
            v-model="password"
            type="password"
            class="px-3 py-2 bg-[var(--color-bg-input)] border border-[var(--color-border-pink)] rounded-md text-[var(--color-text-primary)] text-[13px] outline-none transition-colors duration-200 focus:border-[var(--color-primary)]"
            placeholder="Enter password..."
            autocomplete="current-password"
          />
        </div>

        <div v-if="errorMsg" class="bg-[rgba(255,80,80,0.1)] border border-[rgba(255,80,80,0.3)] rounded-lg px-4 py-3 text-[#ff8080] text-[13px] flex items-center gap-2">
          <RIcon :icon="AlertCircleOutline" :size="16" class="error-icon" />
          {{ errorMsg }}
        </div>

        <button
          type="submit"
          :class="tailwindStyle.btnPrimary"
          :disabled="loading"
        >
          <span v-if="loading" class="loading-dots">登录中<span>.</span><span>.</span><span>.</span></span>
          <span v-else class="flex items-center justify-center gap-2"><RIcon :icon="LogInOutline" :size="16" /> 登 录</span>
        </button>
      </form>

      <div class="flex items-center justify-center gap-3 mt-6 text-[var(--color-text-muted)] text-[11px]">
        <RIcon :icon="DiamondOutline" :size="10" class="opacity-50 text-[var(--color-primary)]" />
        <span class="tracking-[1px]">Ranxin Memory System v1.0</span>
        <RIcon :icon="DiamondOutline" :size="10" class="opacity-50 text-[var(--color-primary)]" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { authApi } from '@/api'
import { setToken } from '@/utils/auth'
import RIcon from '@/components/RIcon.vue'
import { PersonOutline, LockClosedOutline, AlertCircleOutline, DiamondOutline, LogInOutline } from '@vicons/ionicons5'

const tailwindStyle = {
  card: 'w-full max-w-[420px] px-8 py-8 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-lg',
  btnPrimary: 'w-full py-3 text-[15px] tracking-[4px] mt-1 bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-secondary)] text-white rounded-lg cursor-pointer transition-all duration-300 hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed border-none',
  title: 'text-[32px] mb-2 font-bold bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-secondary)] bg-clip-text text-transparent',
}

const router = useRouter()
const username = ref('')
const password = ref('')
const loading = ref(false)
const errorMsg = ref('')

const particleStyle = (i: number) => {
  const seed = i * 137.508
  const x = (seed * 7) % 100
  const delay = (seed * 3) % 20
  const duration = 15 + (seed % 10)
  const size = 4 + (i % 6)
  return {
    left: `${x}%`,
    animationDelay: `${delay}s`,
    animationDuration: `${duration}s`,
    width: `${size}px`,
    height: `${size}px`,
    opacity: 0.15 + (i % 3) * 0.1,
  }
}

const handleLogin = async () => {
  if (!username.value || !password.value) {
    errorMsg.value = '请输入账户和密码'
    return
  }

  loading.value = true
  errorMsg.value = ''

  try {
    const response = await authApi.login(username.value, password.value)
    setToken(response.data.token)
    router.push('/memories')
  } catch (e: any) {
    errorMsg.value = e?.response?.data?.detail || '登录失败，请检查账户密码'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-root {
  background: linear-gradient(135deg, #0a0a12 0%, #12121f 50%, #0a0a18 100%);
}

.login-card-anim {
  animation: fadeInUp 0.8s ease;
}

@keyframes fadeInUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes loading-dot {
  0%, 80%, 100% { opacity: 0; }
  40% { opacity: 1; }
}

@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}

.loading-dots span {
  animation: loading-dot 1.4s infinite ease-in-out both;
}
.loading-dots span:nth-child(1) { animation-delay: 0s; }
.loading-dots span:nth-child(2) { animation-delay: 0.2s; }
.loading-dots span:nth-child(3) { animation-delay: 0.4s; }

.error-icon {
  animation: blink 1.5s ease-in-out infinite;
}
</style>
