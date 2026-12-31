<script setup lang="ts">
import { ChevronLeft, ChevronRight, LayoutGrid, Minimize, Monitor } from "@lucide/vue";
import { useElementSize, useScroll, useWindowSize } from "@vueuse/core";
import { computed, nextTick, ref, watch } from "vue";
import DockAppIcon from "./DockAppIcon.vue";
import type { DockItem } from "./desktopApps";

const props = defineProps<{
  items: DockItem[];
  togglePin: (item: DockItem) => void;
  focus: boolean;
  switchReady: boolean;
  windowTitle: (path: string) => string;
}>();
defineEmits<{
  activate: [id: string];
  press: [id: string];
  desktop: [];
  search: [];
  exitFocus: [];
}>();
const area = ref<HTMLElement>();
const strip = ref<HTMLElement>();
const track = ref<HTMLElement>();
const { width: viewport } = useWindowSize();
const { width: available } = useElementSize(area);
const { width: content } = useElementSize(track);
const overflow = computed(() => content.value > available.value);
const { arrivedState, measure } = useScroll(strip);
const active = computed(() => props.items.some((item) => item.target?.active));
const selectedApp = computed(() => props.items.find((item) => item.target?.active)?.app.path);
const menu = ref<string>();
const hover = ref<{ label: string; x: number; bottom: number }>();
watch(
  [selectedApp, available, content],
  async () => {
    hover.value = undefined;
    await nextTick();
    if (overflow.value) {
      strip.value?.querySelector('[aria-pressed="true"]')?.parentElement?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
    }
    measure();
  },
  { immediate: true },
);
function tooltip(event: Event, label: string) {
  if (menu.value) return;
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  hover.value = {
    label,
    x: Math.max(68, Math.min(viewport.value - 68, rect.left + rect.width / 2)),
    bottom: window.innerHeight - rect.top + 15,
  };
}
function page(direction: number) {
  const el = strip.value;
  if (el) el.scrollLeft += direction * Math.max(80, el.clientWidth - 40);
}
function scrollStrip(event: WheelEvent) {
  if (!overflow.value || !strip.value || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
  event.preventDefault();
  strip.value.scrollLeft += event.deltaY;
}
function showMenu(path: string, open: boolean) {
  if (open) {
    hover.value = undefined;
    menu.value = path;
  } else if (menu.value === path) menu.value = undefined;
}
function updatePin(item: DockItem) {
  menu.value = undefined;
  props.togglePin(item);
}
</script>

<template>
  <div
    class="pointer-events-none absolute inset-x-0 bottom-0 z-50 flex h-[76px] items-end justify-center px-3 pb-2.5 max-[819px]:h-16 max-[819px]:pb-1"
  >
    <nav
      data-app-dock
      aria-label="工作台任务栏"
      class="rx-glass-tray rx-dock-glass pointer-events-auto flex h-fit w-fit max-w-full select-none items-center"
    >
      <button
        type="button"
        title="显示桌面或恢复窗口"
        aria-label="显示桌面"
        :aria-pressed="!active"
        class="rx-glass-target text-(--rx-glass-soft)"
        @click="$emit('desktop')"
      >
        <Monitor :size="17" />
      </button>
      <button
        type="button"
        title="搜索应用 · Ctrl+K"
        aria-label="搜索应用"
        class="rx-glass-target text-(--rx-glass-soft)"
        @click="$emit('search')"
      >
        <LayoutGrid :size="17" />
      </button>
      <template v-if="items.length">
        <span class="h-5 w-px shrink-0 bg-current opacity-25" />
        <div ref="area" class="flex min-w-0 items-center">
          <button
            v-if="overflow"
            type="button"
            class="rx-glass-target text-(--rx-glass-soft) disabled:opacity-25"
            aria-label="向左滚动任务栏"
            :disabled="arrivedState.left"
            @click="page(-1)"
          >
            <ChevronLeft :size="14" />
          </button>
          <div
            ref="strip"
            class="min-w-0"
            :class="{ 'strip-scroll': overflow }"
            @wheel="scrollStrip"
            @scroll="hover = undefined"
          >
            <div ref="track" class="flex w-max items-center gap-(--rx-glass-gap)">
              <template v-for="(item, index) in items" :key="item.app.path">
                <span
                  v-if="index > 0 && item.pinned !== items[index - 1]?.pinned"
                  data-dock-divider
                  class="h-6 w-px shrink-0 self-center bg-current opacity-25"
                  aria-hidden="true"
                />
                <DockAppIcon
                  :app="item.app"
                  :windows="item.windows"
                  :target="item.target"
                  :pinned="item.pinned"
                  :open="menu === item.app.path"
                  :window-title="windowTitle"
                  @menu="showMenu(item.app.path, $event)"
                  @activate="$emit('activate', $event)"
                  @press="$emit('press', $event)"
                  @pin="updatePin(item)"
                  @tip="tooltip"
                  @hide-tip="hover = undefined"
                />
              </template>
            </div>
          </div>
          <button
            v-if="overflow"
            type="button"
            class="rx-glass-target text-(--rx-glass-soft) disabled:opacity-25"
            aria-label="向右滚动任务栏"
            :disabled="arrivedState.right"
            @click="page(1)"
          >
            <ChevronRight :size="14" />
          </button>
        </div>
      </template>
      <button
        v-if="focus"
        type="button"
        title="退出专注 · Esc"
        aria-label="退出专注"
        class="rx-glass-target text-(--rx-glass-soft)"
        @click="$emit('exitFocus')"
      >
        <Minimize :size="16" />
      </button>
      <span v-if="switchReady" class="sr-only">Alt+Tab 可切换工作台窗口</span>
    </nav>
  </div>
  <Transition name="tip">
    <span
      v-if="hover"
      data-dock-tooltip
      :style="{ left: `${hover.x}px`, bottom: `${hover.bottom}px` }"
      class="pointer-events-none fixed z-[112] -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur"
      aria-hidden="true"
      >{{
        hover.label
      }}</span
    >
  </Transition>
</template>
<style scoped>
.strip-scroll {
  overflow-x: auto;
  overflow-y: hidden;
  margin-block: -16px;
  padding-block: 16px;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
}
@media (prefers-reduced-motion: no-preference) {
  .tip-enter-active,
  .tip-leave-active {
    transition:
      opacity 0.18s ease,
      transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1);
  }
  .tip-enter-from,
  .tip-leave-to {
    opacity: 0;
    transform: translateY(4px);
  }
}
</style>
