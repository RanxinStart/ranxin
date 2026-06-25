<template>
  <n-modal v-model:show="visible" preset="card" :style="{ maxWidth: '640px' }" :bordered="false" :closable="false">
    <template #header>
      <div class="flex items-center gap-3">
        <span class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[var(--color-primary)]/20 text-[var(--color-primary)]">
          <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
          </svg>
        </span>
        <span class="text-xl font-semibold text-[var(--color-text-primary)]">创建 API 密钥</span>
      </div>
    </template>

    <div v-if="!createdKey" class="space-y-4">
      <div>
        <label class="block text-xs text-[var(--color-primary)] tracking-[1px] uppercase mb-2 font-medium">密钥标签</label>
        <input
          v-model="newKeyLabel"
          type="text"
          class="w-full px-4 py-3 text-sm rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border-pink)] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-primary)] transition-colors placeholder:text-[var(--color-text-muted-2)]"
          placeholder="例如：生产环境密钥"
        />
      </div>
      <p class="text-sm leading-relaxed text-[var(--color-text-muted-2)]">为密钥设置一个标签以便于识别和管理。创建后密钥将自动保存在当前设备，方便您明文查看和复制。</p>
    </div>

    <div v-else class="space-y-4">
      <div class="flex items-center gap-3 mb-1">
        <span class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-400">
          <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </span>
        <span class="text-lg font-semibold text-[var(--color-text-primary)]">密钥创建成功</span>
      </div>

      <div class="flex items-start gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
        <span class="text-emerald-400 text-sm shrink-0 mt-0.5">💡</span>
        <p class="text-sm leading-relaxed text-emerald-300 m-0">该密钥已自动保存在您的浏览器中，您可以在密钥管理页面随时明文显示和复制。</p>
      </div>

      <div class="bg-[var(--color-bg-input-dark)] border border-[var(--color-border-pink)] rounded-lg p-5">
        <code class="block text-base font-mono break-all text-[var(--color-text-primary)] leading-relaxed">{{ createdKey }}</code>
      </div>

      <button @click="copyKey" :class="[copySuccess ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400' : 'bg-transparent border-[var(--color-border-pink)] text-[var(--color-primary)] hover:bg-[var(--color-bg-pink-subtle)] hover:border-[var(--color-primary)]', 'w-full px-5 py-2.5 rounded-lg border text-sm cursor-pointer transition-all duration-300 flex items-center justify-center gap-2']">
        <svg v-if="copySuccess" xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
        <svg v-else xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
        {{ copySuccess ? '已复制!' : '复制密钥' }}
      </button>
    </div>

    <template #action>
      <div class="flex gap-3 justify-end pt-2">
        <button v-if="!createdKey" @click="createKey" :disabled="creating" class="px-5 py-2.5 rounded-lg bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-secondary)] text-[var(--color-text-white)] text-sm cursor-pointer transition-all duration-300 hover:shadow-[0_0_15px_var(--color-shadow-pink)] disabled:opacity-50 disabled:cursor-not-allowed">
          {{ creating ? '创建中...' : '创建密钥' }}
        </button>
        <button v-else @click="confirm(createdKey)" class="px-5 py-2.5 rounded-lg bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-secondary)] text-[var(--color-text-white)] text-sm cursor-pointer transition-all duration-300 hover:shadow-[0_0_15px_var(--color-shadow-pink)]">
          完成
        </button>
      </div>
    </template>
  </n-modal>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'
import { authApi } from '@/api'

const visible = usePopupVisible()
const { confirm } = usePopupMethods()

const newKeyLabel = ref('')
const createdKey = ref('')
const creating = ref(false)
const copySuccess = ref(false)

const createKey = async () => {
  creating.value = true
  try {
    const response = await authApi.createKey(newKeyLabel.value)
    createdKey.value = response.data.key
    // 自动保存新创建的完整密钥到 localStorage
    try {
      const savedKeys = JSON.parse(localStorage.getItem('saved_api_keys') || '{}')
      savedKeys[response.data.id] = response.data.key
      localStorage.setItem('saved_api_keys', JSON.stringify(savedKeys))
    } catch (err) {
      console.error('Failed to save new key to localStorage:', err)
    }
  } catch (e) {
    console.error('Failed to create key:', e)
  } finally {
    creating.value = false
  }
}

const copyKey = async () => {
  try {
    await navigator.clipboard.writeText(createdKey.value)
    copySuccess.value = true
    setTimeout(() => { copySuccess.value = false }, 2000)
  } catch (e) {
    console.error('Copy failed:', e)
  }
}
</script>

