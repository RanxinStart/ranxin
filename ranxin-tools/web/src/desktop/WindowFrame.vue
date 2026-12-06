<script setup lang="ts">
import { useEventListener, useWindowSize } from "@vueuse/core";
import { computed, reactive, ref, watch } from "vue";
import AppHost from "./AppHost.vue";
import { apps } from "./apps";
import type { AppContext, AppWindow } from "./types";

const props = defineProps<{ window: AppWindow; context: AppContext }>();
const emit = defineEmits<{ focus: []; close: []; minimize: [] }>();
const { width: viewportWidth, height: viewportHeight } = useWindowSize();
const mobile = computed(() => viewportWidth.value < 640);
const maximized = ref(false);
const bounds = reactive({ x: 0, y: 0, width: 0, height: 0 });
const initialized = ref(false);
const interaction = ref<{
  mode: "move" | "resize";
  pointerId: number;
  x: number;
  y: number;
  left: number;
  top: number;
  width: number;
  height: number;
} | null>(null);
const minWidth = computed(() => Math.min(480, viewportWidth.value));
const minHeight = computed(() => Math.min(320, viewportHeight.value));
function fit() {
  const w = viewportWidth.value;
  const h = viewportHeight.value;
  if (!w || !h) return;
  if (!initialized.value) {
    bounds.width = Math.min(1100, Math.round(w * 0.9));
    bounds.height = Math.round(h * 0.82);
    bounds.x = Math.round((w - bounds.width) / 2);
    bounds.y = Math.round((h - bounds.height) / 2);
    initialized.value = true;
  }
  bounds.width = Math.max(minWidth.value, Math.min(bounds.width, w));
  bounds.height = Math.max(minHeight.value, Math.min(bounds.height, h));
  bounds.x = Math.max(0, Math.min(bounds.x, w - bounds.width));
  bounds.y = Math.max(0, Math.min(bounds.y, h - bounds.height));
}
watch([viewportWidth, viewportHeight], fit, { immediate: true });
const windowStyle = computed(() => {
  if (mobile.value || maximized.value) return { inset: "0", zIndex: props.window.order + 20 };
  return {
    left: `${bounds.x}px`,
    top: `${bounds.y}px`,
    width: `${bounds.width}px`,
    height: `${bounds.height}px`,
    zIndex: props.window.order + 20,
  };
});
function begin(event: PointerEvent, mode: "move" | "resize") {
  if (mobile.value || maximized.value || event.button !== 0) return;
  event.preventDefault();
  emit("focus");
  interaction.value = {
    mode,
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    left: bounds.x,
    top: bounds.y,
    width: bounds.width,
    height: bounds.height,
  };
}
useEventListener(window, "pointermove", (event: PointerEvent) => {
  const start = interaction.value;
  if (!start || start.pointerId !== event.pointerId) return;
  const dx = event.clientX - start.x;
  const dy = event.clientY - start.y;
  if (start.mode === "move") {
    bounds.x = Math.max(0, Math.min(start.left + dx, viewportWidth.value - bounds.width));
    bounds.y = Math.max(0, Math.min(start.top + dy, viewportHeight.value - bounds.height));
  } else {
    bounds.width = Math.max(
      minWidth.value,
      Math.min(start.width + dx, viewportWidth.value - bounds.x),
    );
    bounds.height = Math.max(
      minHeight.value,
      Math.min(start.height + dy, viewportHeight.value - bounds.y),
    );
  }
});
function end(event: PointerEvent) {
  if (interaction.value?.pointerId === event.pointerId) interaction.value = null;
}
useEventListener(window, "pointerup", end);
useEventListener(window, "pointercancel", end);
watch(
  () => props.window.minimized,
  () => {
    interaction.value = null;
  },
);
</script>
<template>
  <section
    class="fixed flex flex-col overflow-hidden bg-white text-slate-800 shadow-2xl"
    :class="mobile || maximized ? '' : 'rounded-3xl'"
    :style="windowStyle"
    :aria-label="apps[window.appId].name"
    @pointerdown="emit('focus')"
    @focusin="emit('focus')"
  >
    <header
      class="flex h-14 shrink-0 touch-none items-center justify-between border-b border-slate-200 bg-slate-50 px-4"
      :class="!mobile && !maximized ? 'cursor-move' : ''"
      @pointerdown="begin($event, 'move')"
    >
      <div class="flex gap-2">
        <button
          type="button"
          @pointerdown.stop
          class="h-7 w-7 rounded-full bg-rose-400 text-white"
          :aria-label="`关闭${apps[window.appId].name}`"
          @click="emit('close')"
        >
          ×
        </button>
        <button
          type="button"
          @pointerdown.stop
          class="h-7 w-7 rounded-full bg-amber-400 text-white"
          :aria-label="`最小化${apps[window.appId].name}`"
          @click="emit('minimize')"
        >
          −
        </button>
        <button
          v-if="!mobile"
          type="button"
          @pointerdown.stop
          class="h-7 w-7 rounded-full bg-emerald-500 text-white"
          :aria-label="`${maximized ? '还原' : '最大化'}${apps[window.appId].name}`"
          @click="maximized = !maximized"
        >
          {{ maximized ? "❐" : "□" }}
        </button>
      </div>
      <span class="text-sm font-semibold">{{ apps[window.appId].name }}</span><span class="w-24" />
    </header>
    <div
      v-if="window.appId === 'dnf-auction-calculator'"
      id="tool-header-actions"
      class="flex justify-end gap-2 px-4 pt-3"
    />
    <div class="min-h-0 flex-1 overflow-auto pb-20">
      <AppHost :window="window" :context="context" />
    </div>
    <div
      v-if="!mobile && !maximized"
      class="absolute bottom-0 right-0 h-7 w-7 cursor-nwse-resize touch-none"
      aria-hidden="true"
      @pointerdown.stop="begin($event, 'resize')"
    >
      <span class="absolute bottom-2 right-2 h-3 w-3 border-b-2 border-r-2 border-slate-400" />
    </div>
  </section>
</template>
