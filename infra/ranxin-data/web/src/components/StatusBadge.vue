<template>
  <span :class="['cyber-tag', tagClass]">
    <span
      v-if="status === 'running'"
      class="w-1.5 h-1.5 rounded-full animate-pulse-cyber"
      :style="{ background: 'currentColor', boxShadow: '0 0 6px currentColor' }"
    ></span>
    {{ label }}
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  status: string
}>()

const map: Record<string, { label: string; class: string }> = {
  running: { label: '运行中', class: 'cyber-tag-cyan' },
  success: { label: '成功', class: 'cyber-tag-green' },
  failed: { label: '失败', class: 'cyber-tag-magenta' },
  normal: { label: '正常', class: 'cyber-tag-muted' },
  high: { label: '高危', class: 'cyber-tag-orange' },
  blocked: { label: '已拦截', class: 'cyber-tag-magenta' },
}

const info = computed(() => map[props.status] || { label: props.status, class: 'cyber-tag-muted' })
const label = computed(() => info.value.label)
const tagClass = computed(() => info.value.class)
</script>
