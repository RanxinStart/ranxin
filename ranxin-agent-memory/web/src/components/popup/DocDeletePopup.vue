<template>
  <n-modal v-model:show="visible" preset="card" :style="{ maxWidth: '600px' }" :bordered="false" :closable="false">
    <template #header>
      <div class="flex items-center gap-3">
        <div class="w-9 h-9 rounded-full bg-[rgba(255,80,80,0.15)] flex items-center justify-center flex-shrink-0">
          <RIcon :icon="AlertCircleOutline" :size="18" class="text-[#ff6b6b]" />
        </div>
        <span class="text-xl font-semibold text-[var(--color-text-primary)]">确认删除文档</span>
      </div>
    </template>
    <div class="py-2">
      <p class="text-sm leading-relaxed text-[var(--color-text-muted-2)] mb-5">确定要删除以下文档吗？此操作不可撤销。</p>
      <div class="bg-[var(--color-bg-input-dark)] border border-[var(--color-border-purple)] rounded-lg p-4 mb-4">
        <p class="text-sm text-[var(--color-text-primary)] font-medium mb-2">{{ docTitle }}</p>
        <p class="text-xs text-[var(--color-text-muted)]">包含 {{ chunkCount }} 个分块</p>
      </div>
      <p class="text-sm leading-relaxed text-[var(--color-text-muted-2)]">该文档的所有 {{ chunkCount }} 个分块都将被删除，此操作不可撤销。</p>
    </div>
    <template #action>
      <div class="flex gap-3 justify-end pt-2">
        <button @click="close(false)" class="px-5 py-2.5 rounded-lg bg-transparent border border-[var(--color-border-pink)] text-[var(--color-primary)] text-sm cursor-pointer transition-all duration-300 hover:bg-[var(--color-bg-pink-subtle)] hover:border-[var(--color-primary)]">取消</button>
        <button @click="confirm(true)" class="px-5 py-2.5 rounded-lg bg-gradient-to-br from-[#ff6b6b] to-[#c0392b] text-white text-sm font-medium cursor-pointer transition-all duration-300 shadow-[0_4px_15px_rgba(255,80,80,0.3)] hover:shadow-[0_6px_25px_rgba(255,80,80,0.4)]">删除文档</button>
      </div>
    </template>
  </n-modal>
</template>

<script setup lang="ts">
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'
import RIcon from '@/components/RIcon.vue'
import { AlertCircleOutline } from '@vicons/ionicons5'

defineProps<{
  docTitle: string
  chunkCount: number
}>()

const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()
</script>

