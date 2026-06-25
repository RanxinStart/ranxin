<template>
  <n-modal v-model:show="visible" preset="card" :style="{ maxWidth: '760px', maxHeight: '85vh', transformOrigin: 'center' }" :bordered="false" :closable="false">
    <template #header>
      <div class="flex items-center gap-3">
        <div class="w-8 h-8 rounded-lg bg-[rgba(147,112,219,0.15)] flex items-center justify-center flex-shrink-0">
          <RIcon :icon="DocumentTextOutline" :size="16" class="text-[#9370db]" />
        </div>
        <span class="text-xl font-semibold text-[var(--color-text-primary)]">记忆详情</span>
      </div>
    </template>
    <div class="overflow-y-auto" style="max-height: 65vh">
      <div class="p-5 bg-[var(--color-bg-input-dark)] border border-[var(--color-border-purple)] rounded-lg mb-5">
        <div class="text-[15px] leading-[1.8] text-[var(--color-text-primary)] whitespace-pre-wrap break-words">{{ content }}</div>
      </div>

      <div class="grid grid-cols-2 gap-x-8 gap-y-3 mb-5">
        <div class="col-span-2">
          <span class="text-xs uppercase tracking-wider text-[var(--color-text-muted)]">ID</span>
          <p class="text-sm font-medium text-[#9370db] break-all font-['Courier_New',monospace] mt-1">{{ id }}</p>
        </div>
      </div>

      <div class="border-t border-[var(--color-border-purple)] pt-4 mt-4 mb-5">
        <div class="grid grid-cols-2 gap-x-8 gap-y-3">
          <div>
            <span class="text-xs uppercase tracking-wider text-[var(--color-text-muted)]">项目</span>
            <p class="text-sm font-medium text-[var(--color-text-primary)] mt-1">{{ projectName || '-' }}</p>
          </div>
          <div>
            <span class="text-xs uppercase tracking-wider text-[var(--color-text-muted)]">客户端</span>
            <p class="text-sm font-medium text-[var(--color-text-primary)] mt-1">{{ clientName || '-' }}</p>
          </div>
          <div class="col-span-2">
            <span class="text-xs uppercase tracking-wider text-[var(--color-text-muted)]">API Key</span>
            <p class="text-sm font-medium text-[var(--color-text-primary)] mt-1">{{ apiKeyLabel || '-' }}</p>
          </div>
        </div>
      </div>

      <div class="border-t border-[var(--color-border-purple)] pt-4 mt-4 mb-5">
        <div class="grid grid-cols-2 gap-x-8 gap-y-3">
          <div>
            <span class="text-xs uppercase tracking-wider text-[var(--color-text-muted)]">可信度</span>
            <div class="mt-1">
              <span v-if="credibility !== undefined" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium"
                :class="credibilityBadgeClass">
                {{ (credibility * 100).toFixed(0) }}%
              </span>
              <span v-else class="text-sm font-medium text-[var(--color-text-primary)]">-</span>
            </div>
          </div>
          <div v-if="score !== undefined">
            <span class="text-xs uppercase tracking-wider text-[var(--color-text-muted)]">相似度</span>
            <div class="mt-1">
              <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium"
                :class="scoreBadgeClass">
                {{ (score * 100).toFixed(1) }}%
              </span>
            </div>
          </div>
          <div>
            <span class="text-xs uppercase tracking-wider text-[var(--color-text-muted)]">使用次数</span>
            <p class="text-sm font-medium text-[var(--color-text-primary)] mt-1">{{ useCount ?? '-' }}</p>
          </div>
        </div>
      </div>

      <div class="border-t border-[var(--color-border-purple)] pt-4 mt-4 mb-5">
        <div class="grid grid-cols-2 gap-x-8 gap-y-3">
          <div>
            <span class="text-xs uppercase tracking-wider text-[var(--color-text-muted)]">正面反馈</span>
            <p class="text-sm font-medium text-[#4ade80] mt-1">{{ successCount ?? '-' }}</p>
          </div>
          <div>
            <span class="text-xs uppercase tracking-wider text-[var(--color-text-muted)]">负面反馈</span>
            <p class="text-sm font-medium text-[#f87171] mt-1">{{ failCount ?? '-' }}</p>
          </div>
          <div class="col-span-2">
            <span class="text-xs uppercase tracking-wider text-[var(--color-text-muted)]">创建时间</span>
            <p class="text-sm font-medium text-[var(--color-text-primary)] mt-1">{{ createdAt }}</p>
          </div>
        </div>
      </div>

      <div v-if="metadata && Object.keys(metadata).length > 0" class="border-t border-[var(--color-border-purple)] pt-4 mt-4">
        <span class="text-xs uppercase tracking-wider text-[var(--color-text-muted)]">元数据</span>
        <div class="mt-2 bg-[var(--color-bg-input-dark)] border border-[var(--color-border-purple)] rounded-lg p-4 overflow-x-auto">
          <pre class="text-xs text-[var(--color-text-muted-2)] m-0 whitespace-pre-wrap font-['Courier_New',monospace] break-all leading-relaxed">{{ JSON.stringify(metadata, null, 2) }}</pre>
        </div>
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
import RIcon from '@/components/RIcon.vue'
import { DocumentTextOutline } from '@vicons/ionicons5'

const props = defineProps<{
  content: string
  id: string
  projectName?: string
  clientName?: string
  apiKeyLabel?: string
  credibility?: number
  useCount?: number
  successCount?: number
  failCount?: number
  createdAt: string
  score?: number
  metadata?: any
}>()
const visible = usePopupVisible()
const { close } = usePopupMethods()

const credibilityBadgeClass = computed(() => {
  if (props.credibility === undefined) return ''
  if (props.credibility >= 0.8) return 'bg-[rgba(74,222,128,0.15)] text-[#4ade80]'
  if (props.credibility >= 0.5) return 'bg-[rgba(251,191,36,0.15)] text-[#fbbf24]'
  return 'bg-[rgba(248,113,113,0.15)] text-[#f87171]'
})

const scoreBadgeClass = computed(() => {
  if (props.score === undefined) return ''
  if (props.score >= 0.8) return 'bg-[rgba(74,222,128,0.15)] text-[#4ade80]'
  if (props.score >= 0.5) return 'bg-[rgba(251,191,36,0.15)] text-[#fbbf24]'
  return 'bg-[rgba(248,113,113,0.15)] text-[#f87171]'
})
</script>

