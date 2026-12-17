<script setup lang="ts">
import type { ResizeDirection } from "@/lib/windowLayout";

defineEmits<{
  begin: [event: PointerEvent, direction: ResizeDirection];
  keyboard: [event: KeyboardEvent];
}>();
const resizeHandles = [
  { direction: "n", label: "上边", area: "inset-x-3 top-0 h-1.5 cursor-ns-resize" },
  { direction: "s", label: "下边", area: "inset-x-3 bottom-0 h-1.5 cursor-ns-resize" },
  { direction: "w", label: "左边", area: "inset-y-3 left-0 w-1.5 cursor-ew-resize" },
  { direction: "e", label: "右边", area: "inset-y-3 right-0 w-1.5 cursor-ew-resize" },
  { direction: "nw", label: "左上角", area: "top-0 left-0 size-3.5 cursor-nwse-resize" },
  { direction: "ne", label: "右上角", area: "top-0 right-0 size-3.5 cursor-nesw-resize" },
  { direction: "sw", label: "左下角", area: "bottom-0 left-0 size-3.5 cursor-nesw-resize" },
  { direction: "se", label: "右下角", area: "right-0 bottom-0 size-4 cursor-nwse-resize" },
] as const;
</script>
<template>
  <button
    v-for="handle in resizeHandles"
    :key="handle.direction"
    type="button"
    :aria-label="`从${handle.label}调整窗口大小`"
    :data-resize="handle.direction"
    :tabindex="handle.direction === 'se' ? 0 : -1"
    class="absolute z-10 grid touch-none place-items-center text-ink-soft/60 hover:text-accent"
    :class="handle.area"
    @pointerdown.prevent="$emit('begin', $event, handle.direction)"
    @keydown="handle.direction === 'se' && $emit('keyboard', $event)"
  />
</template>
