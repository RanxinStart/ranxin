<script setup lang="ts">
defineProps<{
  x: number;
  y: number;
  width: number;
  height: number;
  columns: number;
}>();
</script>

<template>
  <div
    data-nodelink-group
    :data-columns="columns"
    aria-hidden="true"
    class="pointer-events-none absolute -z-10 rounded-2xl border border-line bg-surface/55 shadow-sm motion-safe:transition-[top,height,width,left] motion-safe:duration-200"
    :style="{ left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` }"
  />
</template>
