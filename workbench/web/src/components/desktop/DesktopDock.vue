<script setup lang="ts">
import { GripVertical, RotateCcw, X } from "@lucide/vue";
import { useWindowSize } from "@vueuse/core";
import { type ComputedRef, computed, inject, nextTick, type Ref, ref, watch } from "vue";
import { type DesktopTab, findApp } from "./desktopApps";
import { useDockPosition } from "./useDockPosition";

const focus = inject<Ref<boolean>>("v5Focus", ref(false));
const tabs = inject<ComputedRef<DesktopTab[]>>("v5Tabs");
const toggle = inject<(id: string) => void>("toggleV5Tab");
const close = inject<(id: string) => void>("closeV5Tab");
const dock = ref<HTMLElement>(),
  strip = ref<HTMLElement>();
const { dockStyle, dragging, clipped, restoreStyle, begin, move, end, key, reset } =
  useDockPosition(dock);
const { width } = useWindowSize();
const order = ref<string[]>([]);
const hover = ref<{ label: string; x: number; y: number }>();
const visibleTabs = computed(() => tabs?.value ?? []);
// Keep icons in launch order even when raising a window changes the stacking order.
watch(
  visibleTabs,
  (list) => {
    const ids = list.map((t) => t.id);
    order.value = [
      ...order.value.filter((id) => ids.includes(id)),
      ...ids.filter((id) => !order.value.includes(id)),
    ];
  },
  { immediate: true },
);
const opened = computed(() =>
  order.value.flatMap((id) => {
    const tab = visibleTabs.value.find((t) => t.id === id);
    const app = tab && findApp(tab.path);
    return tab && app ? [{ ...tab, app }] : [];
  }),
);
const scrollable = computed(
  () => opened.value.length * (width.value < 820 ? 48 : 56) + 58 > width.value - 24,
);
const activeId = computed(() => opened.value.find((t) => t.active)?.id);
watch(
  [activeId, focus, width, scrollable, dragging],
  async () => {
    hover.value = undefined;
    await nextTick();
    if (scrollable.value)
      strip.value
        ?.querySelector('[aria-pressed="true"]')
        ?.parentElement?.scrollIntoView({ inline: "nearest", block: "nearest" });
  },
  { immediate: true },
);
function tooltip(el: Event, label: string) {
  if (dragging.value) return;
  const rect = (el.currentTarget as HTMLElement).getBoundingClientRect();
  hover.value = {
    label,
    x: Math.max(58, Math.min(width.value - 58, rect.left + rect.width / 2)),
    y: rect.top > 64 ? rect.top - 55 : rect.bottom + 22,
  };
}
function scrollStrip(event: WheelEvent) {
  if (!scrollable.value || !strip.value || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
  event.preventDefault();
  strip.value.scrollLeft += event.deltaY;
}
function switchApp(tab: DesktopTab) {
  hover.value = undefined;
  toggle?.(tab.id);
}
function dismiss(id: string) {
  hover.value = undefined;
  close?.(id);
}
</script>
<template>
  <Teleport to="body">
    <Transition name="dock">
      <nav
        v-if="opened.length && !focus"
        ref="dock"
        aria-label="已打开的应用"
        class="dock fixed bottom-2.5 left-1/2 z-[110] flex h-fit w-fit max-w-[calc(100vw-24px)] items-center gap-1.5 rounded-[23px] border border-white/25 bg-slate-700/60 py-2 pl-1.5 pr-3 text-white shadow-[0_12px_40px_rgba(15,23,42,.32)] backdrop-blur-xl max-[820px]:rounded-[20px] max-[820px]:py-1.5 dark:bg-slate-800/80"
        :style="dockStyle"
        :class="{ '-translate-x-1/2': !dockStyle, 'select-none': dragging }"
        @dblclick.self="reset"
      >
        <button
          type="button"
          aria-label="移动应用栏"
          title="拖动移动 · 双击或按 Home 归位"
          class="grid h-10 w-6 shrink-0 cursor-grab touch-none place-items-center rounded-xl text-white/70 hover:bg-white/10 hover:text-white active:cursor-grabbing"
          @pointerdown="begin"
          @pointermove="move"
          @pointerup="end"
          @pointercancel="end"
          @lostpointercapture="end"
          @dblclick="reset"
          @keydown="key"
        >
          <GripVertical :size="17" />
        </button>
        <div
          ref="strip"
          class="flex min-w-0 items-center gap-2"
          :class="{ 'strip-scroll': scrollable }"
          @wheel="scrollStrip"
          @scroll="hover = undefined"
        >
          <div
            v-for="tab in opened"
            :key="tab.id"
            class="dock-slot group relative shrink-0"
            :class="{ 'is-active': tab.active }"
            @pointerenter="tooltip($event, tab.label)"
            @pointerleave="hover = undefined"
            @focusin="tooltip($event, tab.label)"
            @focusout="hover = undefined"
          >
            <button
              type="button"
              :data-dock-app="tab.id"
              class="dock-item relative grid size-12 place-items-center overflow-hidden rounded-2xl bg-linear-to-br shadow-md ring-1 ring-inset ring-white/25 max-[820px]:size-10 max-[820px]:rounded-xl"
              :class="tab.app.colors"
              :aria-label="'切换到' + tab.label"
              :aria-pressed="tab.active"
              @click="switchApp(tab)"
              @auxclick.middle.prevent="dismiss(tab.id)"
              @keydown.delete.prevent="dismiss(tab.id)"
            >
              <span
                aria-hidden="true"
                class="absolute -top-1/3 -left-1/3 h-full w-[145%] -rotate-25 rounded-[42%] bg-white/12"
              />
              <component :is="tab.app.icon" class="relative size-[52%]" :stroke-width="1.75" />
            </button>
            <span
              aria-hidden="true"
              class="pointer-events-none absolute -bottom-1.5 left-1/2 h-1 -translate-x-1/2 rounded-full bg-white"
              :class="tab.active ? 'w-3' : tab.minimized ? 'w-1 opacity-60' : 'w-1'"
            />
            <button
              v-if="close"
              type="button"
              class="absolute -right-1 -top-2 z-10 grid size-5 place-items-center rounded-full bg-slate-900 text-white opacity-0 shadow-sm pointer-events-none group-focus-within:pointer-events-auto group-focus-within:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100"
              :aria-label="'关闭' + tab.label"
              @click="dismiss(tab.id)"
            >
              <X :size="12" />
            </button>
          </div>
        </div>
      </nav>
    </Transition>
    <Transition name="tip">
      <span
        v-if="hover && !focus && !dragging"
        :style="{ left: hover.x + 'px', top: hover.y + 'px' }"
        class="pointer-events-none fixed z-[112] -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur"
        aria-hidden="true"
        >{{
          hover.label
        }}</span
      >
    </Transition>
    <button
      v-if="clipped && !dragging && !focus && opened.length"
      type="button"
      class="fixed z-[111] inline-flex h-9 w-[104px] items-center justify-center gap-1 rounded-xl border border-line bg-surface text-xs text-ink shadow-lg hover:text-accent"
      :style="restoreStyle"
      @click="reset"
    >
      <RotateCcw :size="14" />应用栏归位
    </button>
  </Teleport>
  <div v-if="opened.length && !focus" class="h-14" />
</template>
<style scoped>
.strip-scroll {
  overflow-x: auto;
  overflow-y: hidden;
  margin-block: -16px;
  padding-block: 16px;
  scrollbar-width: none;
}
.dock-item {
  transform-origin: bottom center;
}
.dock-slot.is-active .dock-item {
  outline: 1.5px solid #ffffffcb;
  outline-offset: 1px;
}
@media (prefers-reduced-motion: no-preference) {
  .dock-enter-active {
    transition:
      opacity 0.18s ease,
      transform 0.35s cubic-bezier(0.16, 1, 0.3, 1.06);
  }
  .dock-leave-active {
    transition:
      opacity 0.15s ease,
      transform 0.18s cubic-bezier(0.4, 0, 1, 1);
  }
  .dock-enter-from,
  .dock-leave-to {
    opacity: 0;
    transform: translateY(12px);
  }
  .dock-item {
    transition:
      transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1),
      box-shadow 0.28s ease;
  }
  .dock-slot:has(:focus-visible) .dock-item {
    transform: translateY(-5px) scale(1.16);
  }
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
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .dock-slot:hover {
    z-index: 2;
  }
  .dock-slot:hover .dock-item {
    transform: translateY(-5px) scale(1.16);
    box-shadow: 0 10px 20px #0f172a47;
  }
  .dock-slot .dock-item:active {
    transform: translateY(-2px) scale(1.04);
  }
}
</style>
