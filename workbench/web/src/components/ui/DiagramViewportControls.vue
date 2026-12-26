<script setup lang="ts">
import { Focus, Minus, Plus, Scan } from "@lucide/vue";
import AppButton from "@/components/base/AppButton.vue";

defineProps<{ zoom: number; showLocate: boolean }>();
const emit = defineEmits<{ scale: [amount: number]; center: []; fit: [] }>();
</script>
<template>
  <div
    role="toolbar"
    @pointerdown.stop
    aria-label="画布控制"
    class="absolute right-2 bottom-2 z-10 flex cursor-auto items-center gap-1 rounded-xl border border-line bg-surface p-1 shadow-sm @min-[500px]/app:right-4 @min-[500px]/app:bottom-4"
  >
    <AppButton variant="ghost" size="sm" icon-label="缩小画布" @click="emit('scale', 0.8)"
      ><Minus :size="15" /></AppButton
    >
    <span class="min-w-10 text-center font-mono text-xs" data-diagram-zoom
      >{{ Math.round(zoom * 100) }}%</span
    >
    <AppButton variant="ghost" size="sm" icon-label="放大画布" @click="emit('scale', 1.25)"
      ><Plus :size="15" /></AppButton
    >
    <AppButton
      v-if="showLocate"
      variant="ghost"
      size="sm"
      icon-label="定位节点"
      @click="emit('center')"
      ><Focus :size="15" /></AppButton
    >
    <AppButton variant="ghost" size="sm" icon-label="复位画布" @click="emit('fit')"
      ><Scan :size="15" /></AppButton
    >
    <slot />
  </div>
</template>
