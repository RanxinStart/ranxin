<script setup lang="ts">
import { ChevronLeft, ChevronRight } from "@lucide/vue";
import { useElementSize, useEventListener, usePreferredReducedMotion } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import AppFolderItemMenu from "./AppFolderItemMenu.vue";
import AppIcon from "./AppIcon.vue";
import type { DesktopApp } from "./desktopApps";
import {
  type FolderWheelGesture,
  folderDragPage,
  folderPagination,
  folderWheelStep,
} from "./folderPagination";

// 只按调用方给出的顺序分页，条目身份和启动目标均使用 App 路径。
type FolderItem = DesktopApp & {
  hint?: string;
  data?: Record<`data-${string}`, string>;
  actionLabel?: string;
};
const props = defineProps<{
  items: readonly FolderItem[];
  label: string;
  actionDisabled?: boolean;
  buttonItems?: boolean;
}>();
const emit = defineEmits<{ selectAction: [path: string]; launch: [path: string] }>();
const folder = ref<HTMLElement>();
const strip = ref<HTMLElement>();
const { width } = useElementSize(strip);
const { height } = useElementSize(folder);
const pagination = computed(() => folderPagination(props.items.length, width.value, height.value));
const columns = computed(() => pagination.value.columns);
const rows = computed(() => pagination.value.rows);
const capacity = computed(() => pagination.value.capacity);
const pages = computed(() =>
  Array.from({ length: pagination.value.pageCount }, (_, i) =>
    props.items.slice(i * capacity.value, (i + 1) * capacity.value),
  ),
);
const page = ref(0);
const motion = usePreferredReducedMotion();
let wheelGesture: FolderWheelGesture | undefined;
function wheelPage(event: WheelEvent) {
  if (
    pages.value.length < 2 ||
    dragging.value ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey ||
    !event.deltaY ||
    Math.abs(event.deltaX) >= Math.abs(event.deltaY)
  )
    return;
  event.preventDefault();
  const { gesture, step } = folderWheelStep(
    wheelGesture,
    event.deltaY,
    event.deltaMode,
    event.timeStamp,
  );
  wheelGesture = gesture;
  if (step) move(Math.max(0, Math.min(pages.value.length - 1, page.value + step)));
}
useEventListener(strip, "wheel", wheelPage, { passive: false });
function move(index: number) {
  const el = strip.value;
  if (!el || index < 0 || index >= pages.value.length) return;
  el.scrollTo({
    left: index * el.clientWidth,
    behavior: motion.value === "reduce" ? "auto" : "smooth",
  });
}
function syncPage() {
  const el = strip.value;
  if (el?.clientWidth)
    page.value = Math.max(
      0,
      Math.min(pages.value.length - 1, Math.round(el.scrollLeft / el.clientWidth)),
    );
}
watch([() => props.items, capacity], () => {
  finishDrag(undefined, true);
  wheelGesture = undefined;
  page.value = 0;
  if (strip.value) strip.value.scrollLeft = 0;
});
// 鼠标按住页面内容拖动；触控与触控板继续使用原生滚动。
type Drag = { id: number; x: number; y: number; left: number; page: number };
let drag: Drag | undefined;
const dragging = ref(false);
let suppressClick = false;

function startDrag(event: PointerEvent) {
  const el = strip.value;
  if (!el || event.pointerType !== "mouse" || event.button !== 0) return;
  drag = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    left: el.scrollLeft,
    page: page.value,
  };
}

function dragMove(event: PointerEvent) {
  const el = strip.value;
  if (!el || !drag || event.pointerId !== drag.id) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!dragging.value) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
    if (Math.abs(dy) >= Math.abs(dx)) {
      drag = undefined;
      return;
    }
    dragging.value = true;
    suppressClick = true;
    el.style.scrollSnapType = "none";
    el.setPointerCapture(event.pointerId);
  }
  event.preventDefault();
  el.scrollLeft = drag.left - dx;
}

function finishDrag(event?: PointerEvent, cancelled = false) {
  const el = strip.value;
  if (!drag || (event && event.pointerId !== drag.id)) return;
  const start = drag;
  drag = undefined;
  if (!el || !dragging.value) return;
  dragging.value = false;
  el.style.removeProperty("scroll-snap-type");
  if (el.hasPointerCapture(start.id)) el.releasePointerCapture(start.id);
  move(
    cancelled || !event
      ? start.page
      : folderDragPage(start.page, event.clientX - start.x, el.clientWidth, pages.value.length),
  );
}

useEventListener(
  window,
  "pointerdown",
  () => {
    suppressClick = false;
  },
  { capture: true },
);
useEventListener(strip, "pointerdown", startDrag);
useEventListener(strip, "dragstart", (event) => event.preventDefault());
useEventListener(window, "pointermove", dragMove, { passive: false });
useEventListener(window, "pointerup", finishDrag);
useEventListener(window, "pointercancel", (event) => finishDrag(event, true));
useEventListener(window, "blur", () => finishDrag(undefined, true));
// 必须在文件夹外壳的链接捕获之前阻止拖动结束产生的点击。
useEventListener(
  window,
  "click",
  (event) => {
    if (
      !suppressClick ||
      event.detail === 0 ||
      !(event.target instanceof Node) ||
      !folder.value?.contains(event.target)
    )
      return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  },
  { capture: true },
);

function iconEntries() {
  return Array.from(strip.value?.querySelectorAll<HTMLElement>("[data-app-folder-item]") ?? []);
}
function focusEntry(edge: "first" | "last") {
  const icons = iconEntries();
  icons.at(edge === "first" ? 0 : -1)?.focus();
}
defineExpose({ focusEntry });
function keys(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
  const step: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowDown: columns.value,
    ArrowUp: -columns.value,
    PageUp: -capacity.value,
    PageDown: capacity.value,
  };
  const offset = step[event.key];
  if (offset === undefined || !(event.target instanceof HTMLElement)) return;
  const icons = iconEntries();
  const current = icons.indexOf(event.target);
  if (current < 0) return;
  event.preventDefault();
  icons[Math.min(Math.max(current + offset, 0), icons.length - 1)]?.focus();
}
</script>

<template>
  <nav
    ref="folder"
    v-if="items.length"
    :aria-label="label"
    data-app-folder-grid
    class="flex min-h-[160px] flex-1 flex-col"
  >
    <div
      ref="strip"
      class="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain select-none [scrollbar-width:none]"
      :class="dragging ? 'cursor-grabbing' : pages.length > 1 ? 'cursor-grab' : undefined"
      @scroll="syncPage"
    >
      <div
        v-for="(entries, index) in pages"
        :key="index"
        class="grid w-full shrink-0 snap-center items-center justify-center gap-x-3 gap-y-2.5 py-2.5"
        :style="{
          gridTemplateColumns: `repeat(${columns}, minmax(0, 108px))`,
          gridTemplateRows: `repeat(${rows}, minmax(100px, 1fr))`,
        }"
      >
        <AppFolderItemMenu
          v-for="app in entries"
          :key="app.path"
          :action-label="app.actionLabel"
          :disabled="actionDisabled"
          @select="$emit('selectAction', app.path)"
        >
          <component
            :is="buttonItems ? 'button' : RouterLink"
            v-bind="{ ...(buttonItems ? { type: 'button' } : { to: app.path }), ...app.data }"
            @click="buttonItems && emit('launch', app.path)"
            @keydown="keys"
            :data-app-folder-item="app.path"
            :title="app.label"
            :aria-label="`打开 ${app.label}`"
            :aria-description="app.hint"
            class="group flex w-full min-w-0 flex-col items-center gap-2 rounded-2xl px-2 py-1 hover:bg-surface/55 focus-visible:bg-surface/55 focus-visible:-outline-offset-2"
          >
            <AppIcon
              :app="app"
              :data-desktop-app="app.path"
              class="[--rx-app-icon-size:clamp(44px,14vw,56px)] motion-safe:transition-transform motion-safe:group-hover:-translate-y-1 motion-safe:group-active:scale-90"
            />
            <span
              class="line-clamp-2 h-7 max-w-full text-center text-xs leading-[14px] font-medium wrap-anywhere"
              >{{
                app.label
              }}</span
            >
          </component>
        </AppFolderItemMenu>
      </div>
    </div>
    <div v-if="pages.length > 1" class="mt-2 flex shrink-0 items-center justify-center gap-1">
      <button
        type="button"
        class="grid size-8 shrink-0 place-items-center rounded-full text-ink-soft enabled:hover:bg-surface/55 disabled:opacity-30"
        aria-label="上一页"
        :disabled="page === 0"
        @click="move(page - 1)"
      >
        <ChevronLeft :size="16" />
      </button>
      <div class="flex min-w-0 overflow-x-auto rounded-full bg-ink/8 px-1 [scrollbar-width:none]">
        <button
          v-for="n in pages.length"
          :key="n"
          type="button"
          :aria-current="page === n - 1 ? 'page' : undefined"
          :aria-label="`第 ${n} 页`"
          class="group grid h-6 w-5 shrink-0 place-items-center rounded-full focus-visible:-outline-offset-2"
          @click="move(n - 1)"
        >
          <span
            class="size-1.5 rounded-full bg-ink/30 group-hover:bg-ink/60 group-aria-[current=page]:bg-ink"
          />
        </button>
      </div>
      <button
        type="button"
        class="grid size-8 shrink-0 place-items-center rounded-full text-ink-soft enabled:hover:bg-surface/55 disabled:opacity-30"
        aria-label="下一页"
        :disabled="page >= pages.length - 1"
        @click="move(page + 1)"
      >
        <ChevronRight :size="16" />
      </button>
    </div>
  </nav>
</template>
