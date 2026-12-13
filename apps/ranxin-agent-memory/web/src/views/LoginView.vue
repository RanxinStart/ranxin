<template>
  <div class="login">
    <!-- 舞台侧光 -->
    <div class="login__beam login__beam--left" aria-hidden="true" />
    <div class="login__beam login__beam--right" aria-hidden="true" />

    <div class="login__card">
      <span class="login__corner login__corner--tl" aria-hidden="true" />
      <span class="login__corner login__corner--tr" aria-hidden="true" />
      <span class="login__corner login__corner--bl" aria-hidden="true" />
      <span class="login__corner login__corner--br" aria-hidden="true" />

      <div class="login__meta">
        <span class="label-caps">Access Terminal</span>
        <span class="login__index">No. 01</span>
      </div>

      <div class="login__brand">
        <span class="login__rule" aria-hidden="true" />
        <h1 class="login__title">记忆宫殿</h1>
        <p class="login__sub">Memory Palace</p>
      </div>

      <form class="login__form" @submit.prevent="handleLogin">
        <GField label="账户">
          <GInput
            v-model="username"
            :icon="PersonOutline"
            placeholder="输入管理员账户"
            autocomplete="username"
            :disabled="loading"
          />
        </GField>

        <GField label="密码">
          <GInput
            v-model="password"
            type="password"
            :icon="LockClosedOutline"
            placeholder="输入密码"
            autocomplete="current-password"
            :disabled="loading"
          />
        </GField>

        <p v-if="errorMsg" class="login__error">
          <RIcon :icon="AlertCircleOutline" :size="13" />
          {{ errorMsg }}
        </p>

        <GButton type="submit" variant="primary" size="lg" block :loading="loading">
          {{ loading ? '正在验证…' : '进 入' }}
        </GButton>
      </form>

      <div class="login__foot">
        <span>Ranxin Memory System</span>
        <span class="login__dot" aria-hidden="true">·</span>
        <span>v{{ version }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import GButton from '@/components/ui/GButton.vue'
import GField from '@/components/ui/GField.vue'
import GInput from '@/components/ui/GInput.vue'
import RIcon from '@/components/RIcon.vue'
import { AlertCircleOutline, LockClosedOutline, PersonOutline } from '@vicons/ionicons5'
import { authApi } from '@/api'
import { setToken } from '@/utils/auth'

const router = useRouter()
const version = __APP_VERSION__

const username = ref('')
const password = ref('')
const loading = ref(false)
const errorMsg = ref('')

const handleLogin = async () => {
  if (!username.value || !password.value) {
    errorMsg.value = '请填写账户与密码'
    return
  }

  loading.value = true
  errorMsg.value = ''

  try {
    const response = await authApi.login(username.value, password.value)
    setToken(response.data.token)
    router.push('/overview')
  } catch (e: any) {
    errorMsg.value = e?.response?.data?.detail || '登录失败，请检查账户与密码'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: 32px 20px;
  overflow: hidden;
}

/* 两束从画面外侧打进来的淡光 */
.login__beam {
  position: absolute;
  pointer-events: none;
  filter: blur(10px);
}

.login__beam--left {
  top: -18%;
  left: -12%;
  width: 46vw;
  height: 86vh;
  background: radial-gradient(closest-side, rgba(var(--sakura-rgb) / 0.1), transparent 72%);
  transform: rotate(-12deg);
}

.login__beam--right {
  bottom: -22%;
  right: -14%;
  width: 50vw;
  height: 80vh;
  background: radial-gradient(closest-side, rgba(var(--sky-rgb) / 0.08), transparent 70%);
  transform: rotate(10deg);
}

.login__card {
  position: relative;
  width: 100%;
  max-width: 400px;
  padding: 30px 34px 24px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-xl);
  background: linear-gradient(180deg, rgba(21, 26, 46, 0.92), rgba(17, 22, 42, 0.96));
  box-shadow: var(--shadow-3);
  backdrop-filter: blur(8px);
  animation: login-rise 620ms var(--ease-out) both;
}

@keyframes login-rise {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* 四角裁切线：像一张待裁的校样 */
.login__corner {
  position: absolute;
  width: 11px;
  height: 11px;
  border-color: rgba(var(--sakura-rgb) / 0.4);
  border-style: solid;
  border-width: 0;
  pointer-events: none;
}

.login__corner--tl {
  top: 9px;
  left: 9px;
  border-top-width: 1px;
  border-left-width: 1px;
}

.login__corner--tr {
  top: 9px;
  right: 9px;
  border-top-width: 1px;
  border-right-width: 1px;
}

.login__corner--bl {
  bottom: 9px;
  left: 9px;
  border-bottom-width: 1px;
  border-left-width: 1px;
}

.login__corner--br {
  bottom: 9px;
  right: 9px;
  border-bottom-width: 1px;
  border-right-width: 1px;
}

.login__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 26px;
}

.login__index {
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--fg-4);
}

.login__brand {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 26px;
}

.login__rule {
  width: 26px;
  height: 1px;
  margin-bottom: 16px;
  background: linear-gradient(90deg, transparent, var(--gold), transparent);
}

.login__title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 34px;
  font-weight: 600;
  letter-spacing: 0.16em;
  line-height: 1.2;
  color: var(--fg-1);
  text-indent: 0.16em;
}

.login__sub {
  margin: 9px 0 0;
  font-size: 9.5px;
  font-weight: 500;
  letter-spacing: 0.36em;
  text-transform: uppercase;
  color: var(--fg-4);
}

.login__form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.login__error {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 0;
  padding: 9px 11px;
  border: 1px solid rgba(var(--alert-rgb) / 0.34);
  border-radius: var(--r-sm);
  background: rgba(var(--alert-rgb) / 0.08);
  font-size: 12px;
  line-height: 1.6;
  color: #f09aa0;
}

.login__foot {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid var(--line-1);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--fg-4);
}

.login__dot {
  opacity: 0.6;
}

@media (max-width: 480px) {
  .login__card {
    padding: 26px 22px 20px;
  }

  .login__title {
    font-size: 28px;
  }
}
</style>
