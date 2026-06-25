<template>
  <n-modal v-model:show="visible" preset="card" :style="{ maxWidth: '600px' }" :bordered="false" :closable="false">
    <template #header>
      <div class="flex items-center gap-3">
        <span class="inline-flex items-center justify-center w-8 h-8 rounded-full bg-amber-500/20 text-amber-400">
          <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="23 4 23 10 17 10" />
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
          </svg>
        </span>
        <span class="text-xl font-semibold text-[var(--color-text-primary)]">重新生成密钥</span>
      </div>
    </template>

    <div class="space-y-4">
      <p class="text-sm leading-relaxed text-[var(--color-text-muted-2)]">确定要重新生成以下密钥吗？此操作将使旧密钥立即失效。</p>

      <div class="flex items-center gap-2 px-4 py-3 rounded-lg bg-[var(--color-bg-input-dark)] border border-[var(--color-border-pink)]">
        <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-[var(--color-text-muted-2)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
        </svg>
        <span class="text-sm font-mono text-[var(--color-text-primary)] truncate">{{ keyLabel || keyPrefix }}</span>
      </div>

      <div class="flex items-start gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
        <span class="text-amber-400 text-sm shrink-0 mt-0.5">⚠️</span>
        <p class="text-sm leading-relaxed text-amber-300 m-0">旧密钥将立即失效，所有使用该密钥的应用将无法继续访问，此操作无法撤销。</p>
      </div>
    </div>

    <template #action>
      <div class="flex gap-3 justify-end pt-2">
        <button @click="close(false)" class="px-5 py-2.5 rounded-lg bg-transparent border border-[var(--color-border-pink)] text-[var(--color-primary)] text-sm cursor-pointer transition-all duration-300 hover:bg-[var(--color-bg-pink-subtle)] hover:border-[var(--color-primary)]">取消</button>
        <button @click="confirm(true)" class="px-5 py-2.5 rounded-lg bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-secondary)] text-[var(--color-text-white)] text-sm cursor-pointer transition-all duration-300 hover:shadow-[0_0_15px_var(--color-shadow-pink)]">重新生成</button>
      </div>
    </template>
  </n-modal>
</template>

<script setup lang="ts">
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'

defineProps<{
  keyLabel: string
  keyPrefix: string
}>()

const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()
</script>

