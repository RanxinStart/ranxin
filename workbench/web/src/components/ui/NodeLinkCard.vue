<script setup lang="ts">
withDefaults(
  defineProps<{
    x: number;
    y: number;
    width: number;
    height: number;
    as?: "article" | "button" | "div";
    active?: boolean;
    muted?: boolean;
    clip?: boolean;
  }>(),
  { as: "article", active: false, muted: false, clip: false },
);
</script>

<template>
  <component
    :is="as"
    data-nodelink-node
    class="absolute isolate select-none rounded-xl border bg-surface text-ink shadow-sm motion-safe:transition-[top,left,height,opacity,border-color,box-shadow] motion-safe:duration-200"
    :class="[
      active ? 'z-10 border-accent ring-1 ring-accent/30 shadow-md' : 'border-line',
      { 'opacity-40': muted, 'overflow-hidden': clip },
    ]"
    :style="{ left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` }"
  >
    <slot />
  </component>
</template>
