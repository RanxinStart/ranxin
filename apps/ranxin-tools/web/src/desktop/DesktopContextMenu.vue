<script setup lang="ts">
import { AppWindow, ChevronRight, Monitor } from "@lucide/vue";
import { onClickOutside, useEventListener, useWindowSize } from "@vueuse/core";
import { nextTick, ref, watch } from "vue";

const props = defineProps<{ x: number; y: number; appName?: string }>();
const emit = defineEmits<{ close: []; open: []; showDesktop: [] }>();
const { width, height } = useWindowSize();
const menu = ref<HTMLElement | null>(null);
const first = ref<HTMLButtonElement | null>(null);
onClickOutside(menu, () => emit("close"));
useEventListener(window, "keydown", (event: KeyboardEvent) => {
  if (event.key === "Escape") {
    event.preventDefault();
    emit("close");
  }
});
watch(
  () => [props.x, props.y],
  () => {
    void nextTick().then(() => first.value?.focus());
  },
  { immediate: true },
);
</script>
<template>
  <div
    ref="menu"
    role="menu"
    :aria-label="appName ? `${appName}快捷操作` : '桌面快捷操作'"
    class="fixed z-[200] w-56 rounded-2xl border border-black/10 bg-white/90 p-1.5 text-slate-700 shadow-2xl ring-1 ring-black/5 backdrop-blur-2xl"
    :style="{
      left: `${Math.max(4, Math.min(x, width - 240))}px`,
      top: `${Math.max(4, Math.min(y, height - 140))}px`,
      boxShadow: '0 18px 48px rgba(15,23,42,.28), 0 2px 8px rgba(15,23,42,.12)',
    }"
  >
    <p class="truncate px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
      {{ appName ?? "桌面" }} · 快捷操作
    </p>
    <button
      v-if="appName"
      ref="first"
      type="button"
      role="menuitem"
      class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-[#0a84ff] hover:text-white focus:bg-[#0a84ff] focus:text-white focus:outline-none"
      @click="emit('open')"
    >
      <AppWindow :size="15" />
      <span class="flex-1">打开 {{ appName }}</span>
      <ChevronRight :size="14" class="opacity-60" />
    </button>
    <button
      v-else
      ref="first"
      type="button"
      role="menuitem"
      class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-[#0a84ff] hover:text-white focus:bg-[#0a84ff] focus:text-white focus:outline-none"
      @click="emit('showDesktop')"
    >
      <Monitor :size="15" />
      <span class="flex-1">显示桌面</span>
      <ChevronRight :size="14" class="opacity-60" />
    </button>
  </div>
</template>
