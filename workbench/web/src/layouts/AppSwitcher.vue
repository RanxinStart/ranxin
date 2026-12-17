<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "@/components/desktop/AppIcon.vue";
import type { DesktopApp } from "@/components/desktop/desktopApps";

const props = defineProps<{
  ids: readonly string[];
  selected: string;
  appFor: (path: string) => DesktopApp | undefined;
}>();
const emit = defineEmits<{ select: [id: string]; commit: [id: string]; cancel: [] }>();
const items = computed(() =>
  props.ids.flatMap((id) => {
    const app = props.appFor(id);
    return app ? [{ ...app, id }] : [];
  }),
);
const activeLabel = computed(() => props.appFor(props.selected)?.label);

let pointer: { x: number; y: number } | undefined;
function previewAt(event: PointerEvent) {
  if (event.pointerType !== "mouse" || event.buttons) return;
  const { clientX: x, clientY: y, movementX, movementY, target } = event;
  // 键盘换选只更新高亮；光标没有真的移动时，不应抢回选中项。
  const moved = pointer
    ? Math.hypot(x - pointer.x, y - pointer.y) >= 2
    : !!(movementX || movementY);
  if (!pointer || moved) pointer = { x, y };
  if (!moved || !(target instanceof Element)) return;
  const id = target.closest<HTMLElement>("[data-switch-item]")?.dataset.switchItem;
  if (id !== undefined && id !== props.selected) emit("select", id);
}
</script>
<template>
  <div class="fixed inset-0 z-[1200] grid place-items-center overflow-hidden px-2 py-4">
    <button
      type="button"
      tabindex="-1"
      aria-label="取消应用切换"
      class="absolute inset-0 bg-transparent"
      @mousedown.prevent
      @click="$emit('cancel')"
    />
    <fieldset
      data-app-switcher
      class="rx-glass-tray rx-switcher-glass relative max-h-[calc(100dvh-2rem)] min-w-0 max-w-[min(100%,76rem)] overflow-y-auto"
    >
      <legend class="sr-only">工作台应用切换器</legend>
      <div class="flex flex-wrap justify-center gap-(--rx-glass-gap)">
        <button
          v-for="app in items"
          :key="app.id"
          type="button"
          class="rx-glass-target relative focus-visible:-outline-offset-2"
          :data-glass-selected="app.id === selected ? '' : undefined"
          :aria-label="`切换到${app.label}`"
          :aria-pressed="app.id === selected"
          :data-switch-item="app.id"
          @mousedown.prevent
          @pointermove="previewAt"
          @click="$emit('commit', app.id)"
        >
          <AppIcon :app="app" class="rx-glass-icon" />
        </button>
      </div>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        class="mt-2 min-h-7 text-center text-base font-semibold md:mt-3 md:text-lg"
      >
        {{ activeLabel }}
      </div>
    </fieldset>
  </div>
</template>
