<script setup lang="ts">
import { useEventListener, useWindowSize } from "@vueuse/core";
import { computed, reactive, ref, watch } from "vue";
import AppHost from "./AppHost.vue";
import { apps } from "./apps";
import type { AppContext, AppWindow } from "./types";

const props = defineProps<{ window: AppWindow; context: AppContext }>();
const emit = defineEmits<{ focus: []; close: []; minimize: [] }>();
const { width: viewportWidth, height: viewportHeight } = useWindowSize();
const sidePanel = computed(() => apps[props.window.appId].windowKind === "side-panel");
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
    bounds.width =
      props.window.parentWindowId && w >= 900
        ? Math.min(900, w - 320)
        : Math.min(1100, Math.round(w * 0.9));
    bounds.height = Math.round(h * 0.82);
    bounds.x = props.window.parentWindowId && w >= 900 ? 16 : Math.round((w - bounds.width) / 2);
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
  if (sidePanel.value)
    return {
      right: mobile.value ? "8px" : "18px",
      top: mobile.value ? "12px" : "72px",
      width: `min(220px, ${Math.max(0, viewportWidth.value - 16)}px)`,
      height: "auto",
      maxHeight: `min(520px, ${Math.max(0, viewportHeight.value - 96)}px)`,
      zIndex: 29,
    };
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
  if (sidePanel.value || mobile.value || maximized.value || event.button !== 0) return;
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
    data-app-window
    class="fixed flex flex-col overflow-hidden text-slate-800 shadow-2xl"
    :class="[
      (mobile && !sidePanel) || maximized ? '' : 'rounded-3xl',
      sidePanel ? 'border border-white/70 bg-white/55 backdrop-blur-2xl' : 'bg-white',
    ]"
    :style="windowStyle"
    :aria-label="apps[window.appId].name"
    @pointerdown="emit('focus')"
    @focusin="emit('focus')"
    @dragenter="emit('focus')"
    @dragover="emit('focus')"
  >
    <header
      class="flex h-14 shrink-0 touch-none items-center justify-between border-b border-slate-200 bg-slate-50"
      :class="[
        sidePanel ? 'pl-3' : 'pl-4',
        !mobile && !maximized && !sidePanel ? 'cursor-move' : '',
      ]"
      @pointerdown="begin($event, 'move')"
    >
      <div class="flex min-w-0 flex-1 items-center gap-2 pl-1">
        <span
          aria-hidden="true"
          class="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-sm text-white"
          :style="{ background: apps[window.appId].color }"
          >{{
            apps[window.appId].icon
          }}</span
        >
        <span class="block min-w-0 truncate text-sm font-semibold">{{
          apps[window.appId].name
        }}</span>
      </div>
      <div class="flex h-full shrink-0 items-stretch">
        <button
          type="button"
          class="w-11 text-lg text-slate-600 transition-colors hover:bg-slate-200"
          :aria-label="`最小化${apps[window.appId].name}`"
          @pointerdown.stop
          @click="emit('minimize')"
        >
          −
        </button>
        <button
          v-if="!mobile && !sidePanel"
          type="button"
          class="w-11 text-base text-slate-600 transition-colors hover:bg-slate-200"
          :aria-label="`${maximized ? '还原' : '最大化'}${apps[window.appId].name}`"
          @pointerdown.stop
          @click="maximized = !maximized"
        >
          {{ maximized ? "❐" : "□" }}
        </button>
        <button
          type="button"
          class="w-11 text-xl text-slate-600 transition-colors hover:bg-red-600 hover:text-white"
          :aria-label="`关闭${apps[window.appId].name}`"
          @pointerdown.stop
          @click="emit('close')"
        >
          ×
        </button>
      </div>
    </header>
    <div
      v-if="window.appId === 'dnf-auction-calculator'"
      id="tool-header-actions"
      class="flex justify-end gap-2 px-4 pt-3"
    />
    <div class="min-h-0 flex-1" :class="sidePanel ? 'overflow-hidden' : 'overflow-auto'">
      <AppHost :window="window" :context="context" />
    </div>
    <div
      v-if="!mobile && !maximized && !sidePanel"
      class="absolute bottom-0 right-0 h-7 w-7 cursor-nwse-resize touch-none"
      aria-hidden="true"
      @pointerdown.stop="begin($event, 'resize')"
    >
      <span class="absolute bottom-2 right-2 h-3 w-3 border-b-2 border-r-2 border-slate-400" />
    </div>
  </section>
</template>
