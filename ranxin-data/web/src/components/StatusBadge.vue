<template>
  <span :class="['inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium', classes]">
    <span v-if="status === 'running'" class="w-1.5 h-1.5 rounded-full bg-current animate-pulse"></span>
    {{ label }}
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  status: string
}>()

const map: Record<string, { label: string; class: string }> = {
  running: { label: '运行中', class: 'bg-blue-50 text-blue-700' },
  success: { label: '成功', class: 'bg-green-50 text-green-700' },
  failed: { label: '失败', class: 'bg-red-50 text-red-700' },
  normal: { label: '正常', class: 'bg-gray-50 text-gray-700' },
  high: { label: '高危', class: 'bg-orange-50 text-orange-700' },
  blocked: { label: '已拦截', class: 'bg-red-100 text-red-800' },
}

const info = computed(() => map[props.status] || { label: props.status, class: 'bg-gray-50 text-gray-700' })
const label = computed(() => info.value.label)
const classes = computed(() => info.value.class)
</script>
