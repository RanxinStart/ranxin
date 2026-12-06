<script setup lang="ts">
const props = defineProps<{
  title: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  active: boolean;
}>();

const emit = defineEmits<{
  (e: "focus"): void;
  (e: "close"): void;
  (e: "move", dx: number, dy: number): void;
}>();

let start: { x: number; y: number } | null = null;

function onPointerDown(e: PointerEvent): void {
  if ((e.target as HTMLElement).closest("button")) return;
  emit("focus");
  start = { x: e.clientX, y: e.clientY };
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
}

function onPointerMove(e: PointerEvent): void {
  if (!start) return;
  emit("move", e.clientX - start.x, e.clientY - start.y);
  start = { x: e.clientX, y: e.clientY };
}

function onPointerUp(e: PointerEvent): void {
  start = null;
  if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
  }
}
</script>

<template>
  <section
    class="absolute flex flex-col overflow-hidden rounded-card border bg-paper-soft shadow-glass"
    :class="active ? 'border-gold' : 'border-gold-line/60'"
    :style="{
      left: `${props.x}px`,
      top: `${props.y}px`,
      width: `${props.width}px`,
      height: `${props.height}px`,
      zIndex: props.z,
    }"
    @pointerdown="emit('focus')"
  >
    <header
      class="flex shrink-0 cursor-move items-center gap-2 border-b border-gold-line/50 bg-paper-deep/60 px-3 py-2 select-none"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
    >
      <span class="h-2 w-2 rounded-full" :class="active ? 'bg-gold' : 'bg-ink-mute'" />
      <span class="truncate font-serif text-xs font-semibold text-ink">{{ title }}</span>
      <button
        type="button"
        class="ml-auto text-sm leading-none text-ink-mute hover:text-sakura-deep"
        title="关闭窗口"
        @click.stop="emit('close')"
      >
        ×
      </button>
    </header>
    <div class="min-h-0 flex-1 overflow-hidden p-3">
      <slot />
    </div>
  </section>
</template>
