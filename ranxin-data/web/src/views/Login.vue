<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Database, Loader2, Lock, User } from 'lucide-vue-next'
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
  <div class="login-root">
    <div class="login-card cyber-corners">
      <div class="login-icon">
        <Database class="w-8 h-8" />
      </div>

      <h1 class="login-title">NeonDB</h1>
      <p class="login-subtitle">RANXIN · 数据中枢登录</p>

      <div v-if="error" class="login-error">
        {{ error }}
      </div>

      <form @submit.prevent="submit" class="login-form">
        <div class="login-field">
          <label>账号</label>
          <div class="login-input-wrap">
            <User class="login-input-icon" />
            <input
              v-model="username"
              type="text"
              required
              class="login-input"
              placeholder="ranxin"
            />
          </div>
        </div>

        <div class="login-field">
          <label>密码</label>
          <div class="login-input-wrap">
            <Lock class="login-input-icon" />
            <input
              v-model="password"
              type="password"
              required
              class="login-input"
              placeholder="••••••••"
            />
          </div>
        </div>

        <button type="submit" class="login-submit" :disabled="loading">
          <Loader2 v-if="loading" class="login-spinner" />
          <span>{{ loading ? '登录中...' : '登 录' }}</span>
        </button>
      </form>
    </div>
  </div>
</template>

<style scoped>
.login-root {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.login-card {
  width: 100%;
  max-width: 420px;
  padding: 40px 36px;
  background: var(--bg-surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: 0 0 40px rgba(0, 240, 255, 0.08), inset 0 0 60px rgba(0, 240, 255, 0.02);
  animation: fadeInUp 0.35s ease both;
}

.login-card:hover::before,
.login-card:hover::after {
  opacity: 0.9;
  box-shadow: 0 0 8px var(--glow-cyan);
}

.login-icon {
  width: 64px;
  height: 64px;
  margin: 0 auto 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(0, 240, 255, 0.08);
  border: 1px solid rgba(0, 240, 255, 0.25);
  color: var(--accent-cyan);
  box-shadow: 0 0 24px var(--glow-cyan);
}

.login-title {
  text-align: center;
  font-size: 26px;
  font-family: var(--font-heading);
  letter-spacing: 3px;
  margin-bottom: 6px;
}

.login-subtitle {
  text-align: center;
  color: var(--text-muted);
  font-size: 12px;
  letter-spacing: 2px;
  margin-bottom: 28px;
}

.login-error {
  margin-bottom: 20px;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: rgba(255, 45, 123, 0.1);
  border: 1px solid rgba(255, 45, 123, 0.3);
  color: var(--accent-magenta);
  font-size: 12px;
}

.login-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.login-field label {
  display: block;
  margin-bottom: 6px;
  font-size: 11px;
  letter-spacing: 1.5px;
  color: var(--text-secondary);
  text-transform: uppercase;
  font-family: var(--font-heading);
}

.login-input-wrap {
  position: relative;
}

.login-input-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  width: 16px;
  height: 16px;
  color: var(--text-muted);
  pointer-events: none;
}

.login-input {
  width: 100%;
  height: 42px;
  padding: 0 12px 0 40px;
  background: var(--bg-primary);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  font-family: var(--font-code);
  font-size: 13px;
  transition: all 150ms ease;
}

.login-input::placeholder {
  color: var(--text-muted);
}

.login-input:hover {
  border-color: var(--border-accent);
}

.login-input:focus {
  outline: none;
  border-color: var(--accent-cyan);
  box-shadow: 0 0 12px var(--glow-cyan);
}

/* 覆盖浏览器自动填充的浅色背景 */
.login-input:-webkit-autofill,
.login-input:-webkit-autofill:hover,
.login-input:-webkit-autofill:focus,
.login-input:-webkit-autofill:active {
  -webkit-box-shadow: 0 0 0 1000px var(--bg-primary) inset !important;
  -webkit-text-fill-color: var(--text-primary) !important;
  caret-color: var(--text-primary);
  border-color: var(--accent-cyan);
}

.login-submit {
  margin-top: 8px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: transparent;
  border: 1px solid var(--accent-cyan);
  border-radius: var(--radius-sm);
  color: var(--accent-cyan);
  font-family: var(--font-heading);
  font-size: 13px;
  letter-spacing: 3px;
  text-transform: uppercase;
  cursor: pointer;
  box-shadow: 0 0 12px var(--glow-cyan), inset 0 0 12px var(--glow-cyan);
  transition: all 150ms ease;
}

.login-submit:hover:not(:disabled) {
  background: var(--glow-cyan);
  color: var(--bg-primary);
  box-shadow: 0 0 24px var(--glow-cyan);
}

.login-submit:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.login-spinner {
  width: 16px;
  height: 16px;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>
