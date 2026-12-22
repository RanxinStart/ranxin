<script setup lang="ts">
import { Copy, Minimize2, Minus, PanelLeft, PanelRight, Square, X } from "@lucide/vue";
import { FunctionGenView } from "@stardev/fn-component-gen";
import { useEventListener } from "@vueuse/core";
import { computed, nextTick, ref, watch } from "vue";
import AppIcon from "@/components/desktop/AppIcon.vue";
import { findWindowApp, studioProjectId } from "@/components/desktop/desktopApps";
import type { Frame, Mode } from "@/composables/useWorkspace";
import { useWindowMotion } from "@/composables/windowMotion";
import { provideWindowView } from "@/composables/windowView";
import {
  compactWindowPatch,
  freeWindowPatch,
  isSnapSide,
  maximizeWindowPatch,
  type ResizeDirection,
  resizeWindowBox,
  restoreDragBox,
  snapWindowPatch,
  visibleWindowBox,
} from "@/lib/windowLayout";
import WindowContent from "./WindowContent.vue";
import WindowResizeHandles from "./WindowResizeHandles.vue";

const props = defineProps<{
  item: Frame;
  screen: { w: number; h: number };
  index: number;
  active: boolean;
  closing: boolean;
  focus: boolean;
  phone: boolean;
  project: string;
  label?: string;
}>();
const emit = defineEmits<{
  activate: [];
  close: [];
  closed: [];
  minimize: [];
  open: [path: string];
  update: [path: string];
  change: [patch: Partial<Frame>];
}>();
const host = ref<HTMLElement>();
provideWindowView(props.item.id);
const motion = useWindowMotion(props.item.id);
let entered = false;
function enter(el: Element, done: () => void) {
  motion.fly(el, true, entered, props.phone, done);
  entered = true;
}
function leave(el: Element, done: () => void) {
  gesture.value = undefined;
  motion.fly(el, false, false, props.phone, done);
}
function afterLeave() {
  if (props.closing) emit("closed");
}
watch(
  () => props.active,
  async (active) => {
    if (!active) return;
    await nextTick();
    if (
      !host.value?.contains(document.activeElement) &&
      !document.querySelector("dialog[open],[role=dialog]")
    )
      host.value?.focus({ preventScroll: true });
  },
  { immediate: true },
);
const app = computed(() => findWindowApp(props.item.path, props.label));
const studio = computed(() => studioProjectId(props.item.id));
const visible = computed(
  () => !props.closing && !props.item.minimized && (!(props.phone || props.focus) || props.active),
);
const mounted = ref(false);
watch(
  visible,
  (value) => {
    if (value) mounted.value = true;
  },
  { immediate: true },
);
const mode = computed(() => (props.phone || props.focus ? "full" : props.item.mode));
const box = computed(() => {
  const { w, h } = props.screen,
    win = props.item;
  if (mode.value === "full") return { x: 0, y: 0, w, h };
  return visibleWindowBox(win, props.screen, isSnapSide(mode.value));
});
const style = computed(() => ({
  left: box.value.x + "px",
  top: box.value.y + "px",
  width: box.value.w + "px",
  height: box.value.h + "px",
  zIndex: props.index + 1,
}));
function snap(next: Mode) {
  if (props.phone || props.focus) return;
  emit(
    "change",
    isSnapSide(next)
      ? snapWindowPatch(props.item, next, props.screen)
      : maximizeWindowPatch(props.item),
  );
}
function compact() {
  const size = app.value?.compactSize;
  if (!size || props.phone || props.focus) return;
  emit("change", compactWindowPatch(props.item, size, props.screen));
}
const gesture = ref<{
  x: number;
  y: number;
  start: typeof box.value;
  anchor: { x: number; y: number };
  resize?: ResizeDirection;
  moved?: boolean;
  restored?: boolean;
  pointer: number;
}>();
watch([mode, () => props.item.x, () => props.item.y], async () => {
  const el = host.value;
  if (!el || gesture.value || !visible.value || props.phone || props.focus) return;
  const from = el.getBoundingClientRect();
  await nextTick();
  if (host.value === el && visible.value && !gesture.value) motion.reposition(el, from);
});
function begin(event: PointerEvent, resize?: ResizeDirection) {
  if (
    gesture.value ||
    event.button !== 0 ||
    props.phone ||
    props.focus ||
    !(event.currentTarget instanceof HTMLElement)
  )
    return;
  motion.cancel();
  const rect = host.value?.getBoundingClientRect();
  if (!rect) return;
  event.currentTarget.setPointerCapture(event.pointerId);
  gesture.value = {
    pointer: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    start: box.value,
    anchor: {
      x: box.value.x + event.clientX - rect.left,
      y: box.value.y + event.clientY - rect.top,
    },
    resize,
  };
}
function move(event: PointerEvent) {
  const g = gesture.value;
  if (!g || g.pointer !== event.pointerId) return;
  const dx = event.clientX - g.x,
    dy = event.clientY - g.y;
  if (!g.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
  if (g.resize) {
    const next = resizeWindowBox(g.start, g.resize, { x: dx, y: dy }, props.screen);
    if (
      !g.moved &&
      next.x === g.start.x &&
      next.y === g.start.y &&
      next.w === g.start.w &&
      next.h === g.start.h
    )
      return;
    g.moved = true;
    emit("change", freeWindowPatch(next));
  } else {
    if (!g.moved && props.item.mode !== "free") {
      g.start = restoreDragBox(props.item, g.start, g.anchor, props.screen);
      g.restored = true;
    }
    g.moved = true;
    const position = { x: g.start.x + dx, y: g.start.y + dy };
    emit("change", g.restored ? freeWindowPatch({ ...g.start, ...position }) : position);
  }
}
function end(event: PointerEvent) {
  if (gesture.value?.pointer === event.pointerId) gesture.value = undefined;
}
// 后台窗口置前时 DOM 可能重新挂到最上层；仍持续处理同一指针。
useEventListener(window, "pointermove", move);
useEventListener(window, "pointerup", end);
useEventListener(window, "pointercancel", end);
useEventListener(window, "blur", () => {
  gesture.value = undefined;
});
function resizeKey(event: KeyboardEvent) {
  if (!event.key.startsWith("Arrow")) return;
  event.preventDefault();
  const x = event.key === "ArrowLeft" ? -24 : event.key === "ArrowRight" ? 24 : 0;
  const y = event.key === "ArrowUp" ? -24 : event.key === "ArrowDown" ? 24 : 0;
  const start = box.value;
  const next = resizeWindowBox(start, "se", { x, y }, props.screen);
  if (next.w !== start.w || next.h !== start.h) emit("change", freeWindowPatch(next));
}
</script>
<template>
  <Transition
    appear
    :css="false"
    @enter="enter"
    @leave="leave"
    @after-leave="afterLeave"
    @enter-cancelled="motion.cancel"
    @leave-cancelled="motion.cancel"
  >
    <section
      :inert="!visible"
      ref="host"
      tabindex="-1"
      v-if="app && mounted"
      v-show="visible"
      :aria-label="app.label + '窗口'"
      :data-window="item.id"
      :data-active="active"
      :style="style"
      class="absolute isolate flex min-w-0 flex-col overflow-hidden bg-paper"
      :class="[
        mode === 'free' ? 'rounded-2xl border' : 'border border-line',
        active
          ? 'border-accent/30 shadow-[0_16px_56px_-10px_rgba(22,32,72,.28)]'
          : 'border-line shadow-lg',
      ]"
      @pointerdown.capture="emit('activate')"
      @focusin="emit('activate')"
    >
      <div
        v-if="!focus"
        class="app-window-title flex h-10 shrink-0 items-center gap-1 border-b border-line px-2.5"
        :data-active="active"
      >
        <button
          type="button"
          title="拖动窗口，双击最大化"
          class="flex h-full min-w-0 flex-1 touch-none select-none items-center gap-2 pl-1 text-[13px]"
          :class="phone ? '' : 'cursor-move'"
          data-drag
          @dblclick="snap('full')"
          @pointerdown="begin($event)"
        >
          <AppIcon :app="app" class="[--rx-app-icon-size:24px]" />
          <strong class="min-w-0 truncate font-semibold">{{ app.label }}</strong>
          <span
            v-if="studio"
            class="shrink-0 rounded-md bg-accent-soft px-1.5 text-[11px] text-accent"
            >二级 App</span
          >
          <span v-if="project" class="truncate text-xs text-ink-soft">{{ project }}</span>
        </button>
        <template v-if="!phone">
          <button
            v-if="app.compactSize"
            type="button"
            class="shell-control"
            aria-label="切换为小窗"
            :title="`小窗 · ${app.compactSize.w} × ${app.compactSize.h}`"
            @click="compact"
          >
            <Minimize2 :size="14" />
          </button>
          <button
            type="button"
            class="shell-control"
            title="靠左贴齐"
            :aria-pressed="mode === 'left'"
            @click="snap('left')"
          >
            <PanelLeft :size="14" />
          </button>
          <button
            type="button"
            class="shell-control"
            title="靠右贴齐"
            :aria-pressed="mode === 'right'"
            @click="snap('right')"
          >
            <PanelRight :size="14" />
          </button>
          <span class="mx-1 h-4 w-px bg-line"></span></template
        >
        <button type="button" class="shell-control" title="最小化" @click="emit('minimize')">
          <Minus :size="16" />
        </button>
        <button
          v-if="!phone"
          type="button"
          class="shell-control"
          :title="mode === 'full' ? '还原窗口' : '最大化'"
          @click="snap('full')"
        >
          <Copy v-if="mode === 'full'" :size="13" /><Square v-else :size="13" />
        </button>
        <button
          type="button"
          class="shell-control hover:bg-red-500 hover:text-white disabled:opacity-40"
          title="关闭窗口"
          @click="emit('close')"
        >
          <X :size="16" />
        </button>
      </div>
      <div class="relative isolate min-h-0 min-w-0 flex-1 overflow-hidden">
        <WindowContent
          :id="item.id"
          :path="item.path"
          :active="active"
          :visible="visible"
          @open="emit('open', $event)"
          @update="emit('update', $event)"
        />
        <div class="pointer-events-none absolute inset-0 z-70">
          <FunctionGenView :view-id="item.id" />
        </div>
      </div>
      <WindowResizeHandles v-if="mode !== 'full'" @begin="begin" @keyboard="resizeKey" />
    </section>
  </Transition>
</template>
