<template>
  <div class="space-y-6 w-full">
    <!-- 头部栏 -->
    <div class="flex items-center justify-between mb-2">
      <div class="flex items-baseline gap-4">
        <h2 class="text-xl text-[var(--color-text-primary)] font-medium tracking-wide flex items-center gap-2 m-0">
          <RIcon :icon="KeyOutline" :size="20" class="text-[var(--color-primary)] animate-pulse" /> API 密钥管理
        </h2>
      </div>
      <button @click="openCreateKey" :class="tailwindStyle.btnPrimary" class="flex items-center gap-1.5">
        <RIcon :icon="AddOutline" :size="16" /> 新建密钥
      </button>
    </div>

    <!-- 说明面板 -->
    <div :class="tailwindStyle.card" class="p-5 flex gap-4 items-start border-[rgba(80,200,120,0.25)] shadow-[0_4px_24px_rgba(0,0,0,0.3)]">
      <RIcon :icon="KeyOutline" :size="22" class="text-emerald-400 shrink-0 mt-0.5" />
      <div>
        <h4 class="text-sm font-semibold text-[var(--color-text-primary)] m-0 mb-1.5">密钥安全说明</h4>
        <p class="text-[13px] text-[var(--color-text-muted)] leading-[1.6] m-0">
          API 密钥用于对外部客户端（如 Cursor、Trae、Claude CLI 等）或 REST API 的调用进行认证。完整密钥存储于服务端，可随时在此页面明文显示与快捷复制。
        </p>
      </div>
    </div>

    <!-- 密钥列表 -->
    <div class="space-y-4">
      <div class="text-xs text-[var(--color-primary)] tracking-[1.5px] uppercase font-semibold flex items-center gap-1.5 px-1">
        <RIcon :icon="KeyOutline" :size="12" /> 我的 API 密钥列表
      </div>

      <!-- 加载状态 -->
      <div v-if="loading" class="flex flex-col gap-4">
        <div class="shimmer-line" v-for="i in 3" :key="i"></div>
      </div>

      <!-- 空状态 -->
      <div v-else-if="apiKeys.length === 0" class="flex flex-col items-center justify-center p-12 bg-[var(--color-bg-card)] border border-dashed border-[var(--color-border-pink)] rounded-2xl text-center shadow-[0_4px_24px_rgba(0,0,0,0.2)]">
        <RIcon :icon="KeyOutline" :size="48" class="text-[var(--color-primary)] opacity-35 mb-4" />
        <h4 class="text-sm font-semibold text-[var(--color-text-primary)] m-0 mb-1">暂无 API 密钥</h4>
        <p class="text-xs text-[var(--color-text-muted)] max-w-[280px] leading-relaxed m-0">您还没有创建过任何 API 密钥。请点击右上角「新建密钥」开始使用。</p>
      </div>

      <!-- 密钥网格 -->
      <div v-else class="flex flex-col gap-4">
        <div
          v-for="key in apiKeys"
          :key="key.id"
          :class="tailwindStyle.keyItem"
        >
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 w-full">
            <!-- 左侧密钥信息 -->
            <div class="flex flex-col gap-2 flex-1 min-w-0">
              <div class="flex items-center gap-3">
                <span class="text-[15px] font-semibold text-[var(--color-text-primary)]">{{ key.label || '未命名密钥' }}</span>
                <span class="text-[10px] font-mono text-[var(--color-text-muted)] bg-[var(--color-bg-input)] px-2 py-0.5 rounded border border-[rgba(255,255,255,0.03)]">{{ key.id }}</span>
              </div>
              
              <div class="flex flex-wrap items-center gap-3">
                <!-- 密钥值展示 -->
                <span
                  v-if="key.key_plain"
                  class="text-xs font-mono text-[var(--color-primary)] bg-[var(--color-bg-pink-subtle)] border border-[rgba(255,143,163,0.15)] px-3 py-1 rounded-xl break-all select-all font-semibold shadow-[0_0_10px_rgba(255,143,163,0.05)]"
                >
                  {{ key.key_plain }}
                </span>
                <span v-else class="text-xs text-[var(--color-text-muted)] font-mono bg-[rgba(0,0,0,0.15)] border border-[rgba(255,255,255,0.04)] px-3 py-1 rounded-xl">
                  {{ key.key_prefix }}••••••••
                </span>
                
                <!-- 复制按钮 -->
                <button
                  v-if="key.key_plain"
                  @click="copyKeyVal(key.key_plain, key.id)"
                  :class="tailwindStyle.btnOutline"
                  class="!px-2.5 !py-1 !text-[11px] !rounded-lg flex items-center gap-1 cursor-pointer"
                  title="复制完整密钥"
                >
                  <RIcon :icon="copiedKeyId === key.id ? CheckmarkOutline : CopyOutline" :size="12" />
                  {{ copiedKeyId === key.id ? '已复制' : '复制' }}
                </button>
              </div>
            </div>

            <!-- 右侧动作按钮与创建时间 -->
            <div class="flex items-center justify-between md:justify-end gap-5 shrink-0 border-t md:border-0 border-[rgba(255,255,255,0.04)] pt-3 md:pt-0">
              <span class="text-xs text-[var(--color-text-muted)] font-mono">创建于: {{ formatDate(key.created_at) }}</span>
              <div class="flex items-center gap-2">
                <!-- 轮转 -->
                <button @click="confirmRotate(key)" :class="tailwindStyle.btnOutline" class="!w-8 !h-8 !p-0 flex items-center justify-center !rounded-xl" title="重新生成/轮转密钥">
                  <RIcon :icon="RefreshOutline" :size="14" />
                </button>
                <!-- 注销 -->
                <button @click="confirmRevoke(key)" :class="tailwindStyle.btnDanger" class="!w-8 !h-8 !p-0 flex items-center justify-center !rounded-xl" title="彻底注销/删除密钥">
                  <RIcon :icon="CloseCircleOutline" :size="14" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useFunctionComponent } from '@stardev/fn-component-gen'
import { authApi } from '@/api'
import { formatDateShort } from '@/utils/dayjs'
import RIcon from '@/components/RIcon.vue'
import { KeyOutline, AddOutline, RefreshOutline, CloseCircleOutline, CopyOutline, CheckmarkOutline } from '@vicons/ionicons5'

interface ApiKey {
  id: string
  key_prefix: string
  key_plain: string
  label: string
  created_at: string
}

const tailwindStyle = {
  card: 'p-5 min-[1920px]:p-6 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)]',
  btnPrimary: 'bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-deep)] text-white rounded-xl px-4 py-2 text-sm font-medium cursor-pointer transition-all duration-300 hover:shadow-[0_4px_15px_var(--color-shadow-pink)] disabled:opacity-50 disabled:cursor-not-allowed',
  btnOutline: 'bg-transparent border border-[var(--color-border-pink)] rounded-xl text-[var(--color-primary)] px-4 py-2 text-sm font-medium cursor-pointer transition-all duration-300 hover:bg-[var(--color-bg-pink-subtle)] hover:border-[var(--color-primary)] hover:shadow-[0_0_15px_var(--color-shadow-pink)] disabled:opacity-40 disabled:cursor-not-allowed',
  btnDanger: 'bg-transparent border border-[rgba(248,113,113,0.3)] text-[#f87171] rounded-xl px-4 py-2 text-sm font-medium cursor-pointer transition-all duration-300 hover:bg-[rgba(248,113,113,0.1)] hover:border-[#f87171] disabled:opacity-50 disabled:cursor-not-allowed',
  keyItem: 'group relative overflow-hidden p-5 bg-[var(--color-bg-card)] border border-[rgba(147,112,219,0.25)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] hover:border-[var(--color-secondary)] hover:shadow-[0_0_15px_rgba(147,112,219,0.15)] transition-all duration-300 flex flex-col gap-3.5',
}

const apiKeys = ref<ApiKey[]>([])
const loading = ref(false)
const copiedKeyId = ref('')

const copyKeyVal = async (text: string, id: string) => {
  try {
    await navigator.clipboard.writeText(text)
    copiedKeyId.value = id
    setTimeout(() => { copiedKeyId.value = '' }, 2000)
  } catch (e) {
    const textarea = document.createElement('textarea')
    textarea.value = text
    document.body.appendChild(textarea)
    textarea.select()
    document.execCommand('copy')
    document.body.removeChild(textarea)
    copiedKeyId.value = id
    setTimeout(() => { copiedKeyId.value = '' }, 2000)
  }
}

const loadKeys = async () => {
  loading.value = true
  try {
    const response = await authApi.listKeys()
    apiKeys.value = response.data || []
  } catch (e) {
    console.error('Failed to load keys:', e)
  } finally {
    loading.value = false
  }
}

const openCreateKey = async () => {
  try {
    await useFunctionComponent({
      component: (await import('@/components/popup/KeyCreatePopup.vue')).default,
      props: {},
    })
    await loadKeys()
  } catch {}
}

const confirmRotate = async (key: ApiKey) => {
  try {
    await useFunctionComponent({
      component: (await import('@/components/popup/KeyRotateConfirmPopup.vue')).default,
      props: { keyLabel: key.label, keyPrefix: key.key_prefix },
    })
    const response = await authApi.rotateKey(key.id)
    
    await loadKeys()
    await useFunctionComponent({
      component: (await import('@/components/popup/KeyRotateResultPopup.vue')).default,
      props: { rotatedKey: response.data.key },
    })
  } catch {}
}

const confirmRevoke = async (key: ApiKey) => {
  try {
    await useFunctionComponent({
      component: (await import('@/components/popup/KeyRevokePopup.vue')).default,
      props: { keyLabel: key.label, keyPrefix: key.key_prefix },
    })
    await authApi.revokeKey(key.id)
    await loadKeys()
  } catch {}
}

const formatDate = (dateStr: string) => {
  if (!dateStr) return ''
  return formatDateShort(dateStr)
}

onMounted(() => {
  loadKeys()
  loadSavedKeys()
})
</script>

<style scoped>
.shimmer-line {
  height: 96px;
  border-radius: 16px;
  background: linear-gradient(90deg,
    rgba(20, 20, 40, 0.8) 25%,
    rgba(255, 143, 163, 0.08) 50%,
    rgba(20, 20, 40, 0.8) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
}

@keyframes shimmer {
  0% { background-position: -200% 0; }
  100% { background-position: 200% 0; }
}
</style>
