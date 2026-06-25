<template>
  <n-modal v-model:show="visible" preset="card" :style="{ maxWidth: '640px' }" :bordered="false" :closable="false">
    <template #header>
      <div class="flex items-center gap-3">
        <span class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-400">
          <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </span>
        <span class="text-xl font-semibold text-[var(--color-text-primary)]">新密钥已生成</span>
      </div>
    </template>

    <div class="space-y-4">
      <div class="flex items-start gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
        <span class="text-amber-400 text-sm shrink-0 mt-0.5">⚠️</span>
        <p class="text-sm leading-relaxed text-amber-300 m-0">新密钥仅显示一次，请复制保存</p>
      </div>

      <div class="bg-[var(--color-bg-input-dark)] border border-[var(--color-border-pink)] rounded-lg p-5">
        <code class="block text-base font-mono break-all text-[var(--color-text-primary)] leading-relaxed">{{ rotatedKey }}</code>
      </div>

      <button @click="copyKey" :class="[copySuccess ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400' : 'bg-transparent border-[var(--color-border-pink)] text-[var(--color-primary)] hover:bg-[var(--color-bg-pink-subtle)] hover:border-[var(--color-primary)]', 'w-full px-5 py-2.5 rounded-lg border text-sm cursor-pointer transition-all duration-300 flex items-center justify-center gap-2']">
        <svg v-if="copySuccess" xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
        <svg v-else xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
        {{ copySuccess ? '已复制!' : '复制密钥' }}
      </button>
    </div>

    <template #action>
      <div class="flex gap-3 justify-end pt-2">
        <button @click="confirm(true)" class="px-5 py-2.5 rounded-lg bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-secondary)] text-[var(--color-text-white)] text-sm cursor-pointer transition-all duration-300 hover:shadow-[0_0_15px_var(--color-shadow-pink)]">我已保存</button>
      </div>
    </template>
  </n-modal>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'

const props = defineProps<{
  rotatedKey: string
}>()

const visible = usePopupVisible()
const { confirm } = usePopupMethods()

const copySuccess = ref(false)

const copyKey = async () => {
  try {
    await navigator.clipboard.writeText(props.rotatedKey)
    copySuccess.value = true
    setTimeout(() => { copySuccess.value = false }, 2000)
  } catch (e) {
    console.error('Copy failed:', e)
  }
}
</script>

