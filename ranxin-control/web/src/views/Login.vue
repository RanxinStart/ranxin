<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { Shield, Lock, User, Cpu, Globe, Zap } from 'lucide-vue-next'
import { login } from '../api'
import { checkAuth } from '../auth'

const router = useRouter()
const username = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)
const mounted = ref(false)

onMounted(() => {
  requestAnimationFrame(() => { mounted.value = true })
})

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
  <div class="login-root">
    <!-- 背景网格 -->
    <div class="bg-grid"></div>

    <!-- 浮动光晕 -->
    <div class="glow-orb glow-orb--cyan"></div>
    <div class="glow-orb glow-orb--purple"></div>
    <div class="glow-orb glow-orb--blue"></div>

    <!-- 粒子层 -->
    <div class="particles">
      <span v-for="i in 30" :key="i" class="particle" :style="{
        left: `${(i * 37.7) % 100}%`,
        top: `${(i * 53.3) % 100}%`,
        animationDelay: `${(i * 0.4) % 8}s`,
        animationDuration: `${6 + (i % 8)}s`,
        width: `${2 + (i % 4)}px`,
        height: `${2 + (i % 4)}px`,
      }"></span>
    </div>

    <!-- 主容器 -->
    <div :class="['login-container', { 'is-mounted': mounted }]">
      <!-- 品牌区 -->
      <div class="brand-area">
        <div class="brand-icon">
          <Shield class="w-9 h-9" />
          <div class="brand-icon-ring"></div>
          <div class="brand-icon-ring brand-icon-ring--outer"></div>
        </div>
        <h1 class="brand-title">Ranxin Control</h1>
        <p class="brand-subtitle">统一控制面 · Unified Control Plane</p>
        <div class="brand-divider">
          <span class="brand-divider-dot"></span>
        </div>
      </div>

      <!-- 登录表单 -->
      <form @submit.prevent="submit" class="login-form">
        <div v-if="error" class="error-banner">
          <Zap class="w-4 h-4 error-icon-pulse" />
          <span>{{ error }}</span>
        </div>

        <div class="field-group">
          <label class="field-label">
            <User class="w-3.5 h-3.5" />
            <span>账号</span>
          </label>
          <div class="field-input-wrap">
            <input
              v-model="username"
              type="text"
              required
              class="field-input"
              placeholder="ranxin"
              autocomplete="username"
            />
            <div class="field-input-glow"></div>
          </div>
        </div>

        <div class="field-group">
          <label class="field-label">
            <Lock class="w-3.5 h-3.5" />
            <span>密码</span>
          </label>
          <div class="field-input-wrap">
            <input
              v-model="password"
              type="password"
              required
              class="field-input"
              placeholder="••••••••"
              autocomplete="current-password"
            />
            <div class="field-input-glow"></div>
          </div>
        </div>

        <button type="submit" class="submit-btn" :disabled="loading">
          <span v-if="loading" class="loading-dots">
            <span class="loading-dots__dot"></span>
            <span class="loading-dots__dot"></span>
            <span class="loading-dots__dot"></span>
          </span>
          <template v-else>
            <span class="submit-btn__text">登 录</span>
            <span class="submit-btn__arrow">&rarr;</span>
          </template>
        </button>
      </form>

      <!-- 底部状态 -->
      <div class="footer-bar">
        <div class="footer-bar__item">
          <Globe class="w-3 h-3" />
          <span>control.ranxin.cc</span>
        </div>
        <div class="footer-bar__dot"></div>
        <div class="footer-bar__item">
          <Cpu class="w-3 h-3" />
          <span>System Online</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ===== 背景 ===== */
.login-root {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  overflow: hidden;
  background: var(--rx-bg);
}

.bg-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(88, 166, 255, 0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(88, 166, 255, 0.03) 1px, transparent 1px);
  background-size: 60px 60px;
  mask-image: radial-gradient(ellipse at center, black 30%, transparent 75%);
  -webkit-mask-image: radial-gradient(ellipse at center, black 30%, transparent 75%);
}

/* 浮动光晕 */
.glow-orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  opacity: 0.4;
  animation: orbFloat 12s ease-in-out infinite;
  pointer-events: none;
}
.glow-orb--cyan {
  width: 320px;
  height: 320px;
  background: rgba(88, 166, 255, 0.12);
  top: -10%;
  left: -5%;
  animation-delay: 0s;
}
.glow-orb--purple {
  width: 260px;
  height: 260px;
  background: rgba(136, 87, 229, 0.1);
  bottom: -8%;
  right: -3%;
  animation-delay: -4s;
}
.glow-orb--blue {
  width: 200px;
  height: 200px;
  background: rgba(56, 189, 248, 0.08);
  top: 50%;
  right: 15%;
  animation-delay: -8s;
}

@keyframes orbFloat {
  0%, 100% { transform: translate(0, 0) scale(1); }
  33% { transform: translate(30px, -20px) scale(1.05); }
  66% { transform: translate(-20px, 15px) scale(0.95); }
}

/* 粒子 */
.particles {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.particle {
  position: absolute;
  background: var(--rx-primary);
  border-radius: 50%;
  opacity: 0;
  animation: particleDrift linear infinite;
}

@keyframes particleDrift {
  0% { opacity: 0; transform: translateY(0) scale(0.5); }
  10% { opacity: 0.6; }
  90% { opacity: 0.6; }
  100% { opacity: 0; transform: translateY(-120px) scale(1); }
}

/* ===== 主容器 ===== */
.login-container {
  position: relative;
  width: 100%;
  max-width: 440px;
  margin: 16px;
  padding: 40px 36px 28px;
  background: rgba(22, 27, 34, 0.65);
  backdrop-filter: blur(24px) saturate(1.2);
  -webkit-backdrop-filter: blur(24px) saturate(1.2);
  border: 1px solid rgba(88, 166, 255, 0.1);
  border-radius: 20px;
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.03),
    0 4px 40px rgba(0, 0, 0, 0.4),
    0 0 80px rgba(88, 166, 255, 0.04);
  opacity: 0;
  transform: translateY(24px) scale(0.97);
  transition: opacity 0.6s cubic-bezier(0.16, 1, 0.3, 1),
              transform 0.6s cubic-bezier(0.16, 1, 0.3, 1);
}

.login-container.is-mounted {
  opacity: 1;
  transform: translateY(0) scale(1);
}

/* ===== 品牌区 ===== */
.brand-area {
  text-align: center;
  margin-bottom: 32px;
}

.brand-icon {
  position: relative;
  width: 72px;
  height: 72px;
  margin: 0 auto 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: linear-gradient(135deg, rgba(88, 166, 255, 0.12), rgba(136, 87, 229, 0.08));
  color: var(--rx-primary);
}

/* 脉冲环 */
.brand-icon-ring,
.brand-icon-ring--outer {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1px solid rgba(88, 166, 255, 0.3);
}
.brand-icon-ring {
  animation: ringPulse 3s ease-in-out infinite;
}
.brand-icon-ring--outer {
  inset: -8px;
  border-color: rgba(88, 166, 255, 0.12);
  animation: ringPulse 3s ease-in-out infinite 0.5s;
}

@keyframes ringPulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.4; transform: scale(1.08); }
}

.brand-title {
  font-size: 24px;
  font-weight: 700;
  letter-spacing: 1.5px;
  margin-bottom: 6px;
  background: linear-gradient(135deg, var(--rx-text) 0%, var(--rx-primary) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.brand-subtitle {
  font-size: 11px;
  letter-spacing: 2px;
  color: var(--rx-muted);
}

.brand-divider {
  margin: 20px auto 0;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.brand-divider::before,
.brand-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(88, 166, 255, 0.15), transparent);
}

.brand-divider-dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--rx-primary);
  margin: 0 12px;
  box-shadow: 0 0 8px var(--rx-primary);
}

/* ===== 表单 ===== */
.login-form {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

/* 错误横幅 */
.error-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-radius: 10px;
  background: rgba(248, 81, 73, 0.08);
  border: 1px solid rgba(248, 81, 73, 0.2);
  color: var(--rx-danger);
  font-size: 13px;
  animation: errorShake 0.4s ease;
}

.error-icon-pulse {
  animation: iconPulse 1.5s ease-in-out infinite;
  flex-shrink: 0;
}

@keyframes errorShake {
  0%, 100% { transform: translateX(0); }
  20% { transform: translateX(-6px); }
  40% { transform: translateX(6px); }
  60% { transform: translateX(-4px); }
  80% { transform: translateX(4px); }
}

@keyframes iconPulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}

/* 字段组 */
.field-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.field-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  letter-spacing: 1.5px;
  text-transform: uppercase;
  color: var(--rx-muted);
}

/* 输入框 */
.field-input-wrap {
  position: relative;
  border-radius: 10px;
}

.field-input {
  width: 100%;
  height: 46px;
  padding: 0 16px;
  background: rgba(13, 17, 23, 0.7);
  border: 1px solid var(--rx-border);
  border-radius: 10px;
  color: var(--rx-text);
  font-size: 14px;
  transition: all 0.25s ease;
  position: relative;
  z-index: 1;
}

.field-input::placeholder {
  color: var(--rx-text-tertiary);
}

.field-input:hover {
  border-color: rgba(88, 166, 255, 0.3);
}

.field-input:focus {
  outline: none;
  border-color: var(--rx-primary);
  box-shadow: 0 0 0 3px rgba(88, 166, 255, 0.1);
}

/* 聚焦时的底部光晕 */
.field-input-glow {
  position: absolute;
  bottom: -1px;
  left: 20%;
  right: 20%;
  height: 2px;
  background: var(--rx-primary);
  filter: blur(4px);
  opacity: 0;
  transition: opacity 0.3s ease;
  border-radius: 1px;
  z-index: 2;
}

.field-input:focus ~ .field-input-glow {
  opacity: 0.6;
}

/* 覆盖浏览器自动填充样式 */
.field-input:-webkit-autofill,
.field-input:-webkit-autofill:hover,
.field-input:-webkit-autofill:focus,
.field-input:-webkit-autofill:active {
  -webkit-box-shadow: 0 0 0 1000px rgba(13, 17, 23, 0.95) inset !important;
  -webkit-text-fill-color: var(--rx-text) !important;
  caret-color: var(--rx-text);
  border-color: var(--rx-primary);
}

/* 提交按钮 */
.submit-btn {
  margin-top: 4px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: none;
  border-radius: 12px;
  background: linear-gradient(135deg, var(--rx-primary), #6e56cf);
  color: white;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 4px;
  cursor: pointer;
  position: relative;
  overflow: hidden;
  transition: all 0.3s ease;
  box-shadow: 0 4px 24px rgba(88, 166, 255, 0.2);
}

.submit-btn::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(135deg, transparent, rgba(255, 255, 255, 0.1), transparent);
  transform: translateX(-100%);
  transition: transform 0.5s ease;
}

.submit-btn:hover:not(:disabled)::before {
  transform: translateX(100%);
}

.submit-btn:hover:not(:disabled) {
  box-shadow: 0 4px 32px rgba(88, 166, 255, 0.35);
  transform: translateY(-1px);
}

.submit-btn:active:not(:disabled) {
  transform: translateY(0);
}

.submit-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.submit-btn__arrow {
  font-size: 18px;
  transition: transform 0.2s ease;
}

.submit-btn:hover:not(:disabled) .submit-btn__arrow {
  transform: translateX(3px);
}

/* 加载动画 */
.loading-dots {
  display: flex;
  gap: 6px;
}
.loading-dots__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: white;
  animation: dotBounce 1.2s ease-in-out infinite;
}
.loading-dots__dot:nth-child(2) { animation-delay: 0.15s; }
.loading-dots__dot:nth-child(3) { animation-delay: 0.3s; }

@keyframes dotBounce {
  0%, 80%, 100% { transform: scale(0.4); opacity: 0.3; }
  40% { transform: scale(1); opacity: 1; }
}

/* ===== 底部状态栏 ===== */
.footer-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-top: 24px;
  padding-top: 20px;
  border-top: 1px solid rgba(48, 54, 61, 0.5);
}

.footer-bar__item {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10px;
  letter-spacing: 1px;
  color: var(--rx-text-tertiary);
}

.footer-bar__dot {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--rx-text-tertiary);
  opacity: 0.5;
}
</style>
