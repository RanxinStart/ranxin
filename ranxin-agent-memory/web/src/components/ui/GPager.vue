<template>
  <div class="g-pager">
    <GButton variant="ghost" size="sm" :disabled="disabled || page <= 1" @click="$emit('prev')">
      <RIcon :icon="ChevronBackOutline" :size="12" />
      上一页
    </GButton>

    <span class="g-pager__count">
      <b>{{ pad(page) }}</b>
      <span class="g-pager__sep">/</span>
      {{ pad(totalPage) }}
    </span>

    <GButton
      variant="ghost"
      size="sm"
      :disabled="disabled || page >= totalPage"
      @click="$emit('next')"
    >
      下一页
      <RIcon :icon="ChevronForwardOutline" :size="12" />
    </GButton>
  </div>
</template>

<script setup lang="ts">
import GButton from '@/components/ui/GButton.vue'
import RIcon from '@/components/RIcon.vue'
import { ChevronBackOutline, ChevronForwardOutline } from '@vicons/ionicons5'

withDefaults(defineProps<{
  page: number
  totalPage: number
  disabled?: boolean
}>(), {
  disabled: false,
})

defineEmits<{
  prev: []
  next: []
}>()

const pad = (value: number) => String(value).padStart(2, '0')
</script>

<style scoped>
.g-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding-top: 8px;
}

.g-pager__count {
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.08em;
  color: var(--fg-3);
}

.g-pager__count b {
  font-weight: 600;
  color: var(--fg-1);
}

.g-pager__sep {
  margin: 0 4px;
  color: var(--fg-4);
}
</style>
