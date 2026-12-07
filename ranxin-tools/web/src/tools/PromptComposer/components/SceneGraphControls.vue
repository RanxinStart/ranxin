<script setup lang="ts">
defineProps<{ scale: number }>();
const emit = defineEmits<{ zoom: [factor: number]; reset: [] }>();
</script>

<template>
  <div
    class="absolute bottom-3 left-3 flex items-center gap-1 rounded-xl bg-white/80 px-2 py-1 text-xs text-slate-600 shadow ring-1 ring-black/5 backdrop-blur"
  >
    <button
      type="button"
      class="px-1.5 hover:text-indigo-600"
      aria-label="缩小"
      @click="emit('zoom', 0.9)"
    >
      −
    </button>
    <span class="w-12 text-center font-mono">{{ Math.round(scale * 100) }}%</span>
    <button
      type="button"
      class="px-1.5 hover:text-indigo-600"
      aria-label="放大"
      @click="emit('zoom', 1.1)"
    >
      ＋
    </button>
    <button type="button" class="ml-1 px-1.5 hover:text-indigo-600" @click="emit('reset')">
      复位
    </button>
  </div>
</template>
