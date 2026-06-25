<template>
  <n-modal v-model:show="visible" preset="card" :style="{ maxWidth: '800px', maxHeight: '85vh' }" :bordered="false" :closable="false">
    <template #header>
      <div class="flex items-center gap-3">
        <div class="w-9 h-9 rounded-full bg-[var(--color-bg-purple-subtle)] flex items-center justify-center flex-shrink-0">
          <svg class="w-4 h-4 text-[var(--color-secondary)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
        </div>
        <span class="text-xl font-semibold text-[var(--color-text-primary)]">{{ docTitle }}</span>
      </div>
    </template>

    <div class="flex items-center gap-3 mb-5 pb-4 border-b border-[rgba(255,255,255,0.06)]">
      <span v-if="status" class="text-xs px-2.5 py-1 rounded-full font-medium" :class="statusClass">
        {{ statusLabel }}
      </span>
      <span class="text-xs text-[var(--color-secondary)] bg-[var(--color-bg-purple-subtle)] px-2.5 py-1 rounded-full">{{ chunkCount }} 个分块</span>
      <span v-if="createdAt" class="text-xs text-[var(--color-text-muted)] ml-auto">{{ createdAt }}</span>
    </div>

    <div class="overflow-y-auto flex flex-col gap-4 mb-5" style="max-height: 55vh">
      <div v-for="(chunk, idx) in chunks" :key="chunk.id" class="p-5 bg-[var(--color-bg-input-dark)] border border-[rgba(255,255,255,0.06)] rounded-xl">
        <div class="flex items-center gap-2.5 mb-3">
          <span class="text-[11px] text-[var(--color-secondary)] bg-[var(--color-bg-purple-subtle)] px-2 py-0.5 rounded-full font-mono font-medium">#{{ chunk.metadata?.chunk_index ?? idx + 1 }}</span>
          <span v-if="chunk.metadata?.heading" class="text-sm text-[var(--color-text-primary)] font-medium truncate">{{ chunk.metadata.heading }}</span>
        </div>
        <div class="text-[15px] leading-relaxed text-[var(--color-text-muted-2)] whitespace-pre-wrap break-words">{{ chunk.content }}</div>
      </div>
    </div>

    <template #action>
      <div class="flex gap-3 justify-end pt-2">
        <button @click="close(false)" class="px-5 py-2.5 rounded-lg bg-transparent border border-[var(--color-border-pink)] text-[var(--color-primary)] text-sm cursor-pointer transition-all duration-300 hover:bg-[var(--color-bg-pink-subtle)] hover:border-[var(--color-primary)]">关闭</button>
      </div>
    </template>
  </n-modal>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'

interface Chunk {
  id: string
  content: string
  metadata?: {
    heading?: string
    chunk_index?: number
    [key: string]: any
  }
}

const props = defineProps<{
  docTitle: string
  chunkCount: number
  status: string
  createdAt: string
  chunks: Chunk[]
}>()

const visible = usePopupVisible()
const { close } = usePopupMethods()

const statusLabel = computed(() => {
  const map: Record<string, string> = {
    active: '已嵌入',
    embedded: '已嵌入',
    pending: '处理中',
    draft: '草稿',
    deprecated: '已废弃',
    error: '错误',
    failed: '失败',
  }
  return map[props.status] || props.status
})

const statusClass = computed(() => {
  const map: Record<string, string> = {
    active: 'text-[#4ade80] bg-[rgba(74,222,128,0.12)]',
    embedded: 'text-[#4ade80] bg-[rgba(74,222,128,0.12)]',
    pending: 'text-[#fbbf24] bg-[rgba(251,191,36,0.12)]',
    draft: 'text-[#fbbf24] bg-[rgba(251,191,36,0.12)]',
    error: 'text-[#f87171] bg-[rgba(248,113,113,0.12)]',
    failed: 'text-[#f87171] bg-[rgba(248,113,113,0.12)]',
    deprecated: 'text-[#f87171] bg-[rgba(248,113,113,0.12)]',
  }
  return map[props.status] || 'text-[var(--color-text-muted)] bg-[rgba(255,255,255,0.06)]'
})
</script>

