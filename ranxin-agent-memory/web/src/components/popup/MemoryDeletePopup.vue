<template>
  <n-modal v-model:show="visible" preset="card" :style="{ maxWidth: '600px', transformOrigin: 'center' }" :bordered="false" :closable="false">
    <template #header>
      <div class="flex items-center gap-3">
        <div class="w-9 h-9 rounded-full bg-[rgba(255,80,80,0.15)] flex items-center justify-center flex-shrink-0">
          <RIcon :icon="AlertCircleOutline" :size="18" class="text-[#ff6b6b]" />
        </div>
        <span class="text-xl font-semibold text-[var(--color-text-primary)]">确认删除</span>
      </div>
    </template>
    <div class="py-2">
      <p class="text-sm leading-relaxed text-[var(--color-text-muted-2)] mb-5">确定要删除这条记忆吗？此操作不可撤销。</p>
      <div v-if="memoryContent" class="bg-[var(--color-bg-input-dark)] border border-[var(--color-border-purple)] rounded-lg p-4 mb-2">
        <p class="text-xs text-[var(--color-text-muted)] mb-2">记忆内容</p>
        <p class="text-sm text-[var(--color-text-primary)] leading-relaxed line-clamp-3">{{ memoryContent }}</p>
      </div>
    </div>
    <template #action>
      <div class="flex gap-3 justify-end pt-2">
        <button @click="close(false)" class="px-5 py-2.5 rounded-lg bg-transparent border border-[var(--color-border-pink)] text-[var(--color-primary)] text-sm cursor-pointer transition-all duration-300 hover:bg-[var(--color-bg-pink-subtle)] hover:border-[var(--color-primary)]">取消</button>
        <button @click="confirm(true)" class="px-5 py-2.5 rounded-lg bg-gradient-to-br from-[#ff6b6b] to-[#c0392b] text-white text-sm font-medium cursor-pointer transition-all duration-300 shadow-[0_4px_15px_rgba(255,80,80,0.3)] hover:shadow-[0_6px_25px_rgba(255,80,80,0.4)]">删除记忆</button>
      </div>
    </template>
  </n-modal>
</template>

<script setup lang="ts">
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'
import RIcon from '@/components/RIcon.vue'
import { AlertCircleOutline } from '@vicons/ionicons5'

defineProps<{ memoryContent?: string }>()
const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()
</script>

