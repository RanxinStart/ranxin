<script setup lang="ts">
import { Copy, Minus, PanelLeft, PanelRight, Square, X } from "@lucide/vue";
import { FunctionGenView } from "@stardev/fn-component-gen";
import { computed, nextTick, ref, watch } from "vue";
import { findApp } from "@/components/desktop/desktopApps";
import type { Frame, Mode } from "@/composables/useWorkspace";
import { useWindowMotion } from "@/composables/windowMotion";
import { provideWindowView } from "@/composables/windowView";
import WindowContent from "./WindowContent.vue";

const props = defineProps<{
  item: Frame;
  screen: { w: number; h: number };
  index: number;
  active: boolean;
  closing: boolean;
  focus: boolean;
  phone: boolean;
  project: string;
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
const app = computed(() => findApp(props.item.path));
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
  if (mode.value === "left" || mode.value === "right")
    return {
      x: mode.value === "left" ? 0 : Math.floor(w / 2),
      y: 0,
      w: mode.value === "left" ? Math.floor(w / 2) : Math.ceil(w / 2),
      h,
    };
  const width = Math.max(win.w, 460),
    height = Math.max(win.h, 320);
  return {
    x: win.x,
    y: win.y,
    w: width,
    h: height,
  };
});
const style = computed(() => ({
  left: box.value.x + "px",
  top: box.value.y + "px",
  width: box.value.w + "px",
  height: box.value.h + "px",
  zIndex: props.index + 1,
}));
function snap(next: Mode) {
  if (!props.phone && !props.focus)
    emit("change", { mode: props.item.mode === next ? "free" : next });
}
const gesture = ref<{
  x: number;
  y: number;
  start: typeof box.value;
  resize: boolean;
  pointer: number;
}>();
watch([mode, () => props.item.x, () => props.item.y], async () => {
  const el = host.value;
  if (!el || gesture.value || !visible.value || props.phone || props.focus) return;
  const from = el.getBoundingClientRect();
  await nextTick();
  if (host.value === el && visible.value && !gesture.value) motion.reposition(el, from);
});
function begin(event: PointerEvent, resize = false) {
  if (
    gesture.value ||
    event.button !== 0 ||
    props.phone ||
    props.focus ||
    !(event.currentTarget instanceof HTMLElement)
  )
    return;
  motion.cancel();
  event.currentTarget.setPointerCapture(event.pointerId);
  gesture.value = {
    pointer: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    start: box.value,
    resize,
  };
}
function move(event: PointerEvent) {
  const g = gesture.value;
  if (!g || g.pointer !== event.pointerId) return;
  const dx = event.clientX - g.x,
    dy = event.clientY - g.y;
  const { w, h } = g.start;
  if (Math.abs(dx) + Math.abs(dy) < 3) return;
  if (g.resize)
    emit("change", {
      mode: "free",
      w: Math.max(460, w + dx),
      h: Math.max(320, h + dy),
    });
  else {
    const fw = props.item.mode === "free" ? w : Math.min(props.screen.w, props.item.w);
    const fh = props.item.mode === "free" ? h : Math.min(props.screen.h, props.item.h);
    if (props.item.mode !== "free") {
      g.start = { x: Math.round(g.x - fw / 2), y: 0, w: fw, h: fh };
    }
    emit("change", {
      mode: "free",
      x: g.start.x + dx,
      y: g.start.y + dy,
    });
  }
}
function end(event: PointerEvent) {
  if (gesture.value?.pointer === event.pointerId) gesture.value = undefined;
}
function resizeKey(event: KeyboardEvent) {
  if (!event.key.startsWith("Arrow")) return;
  event.preventDefault();
  const { w, h } = box.value;
  emit("change", {
    w: Math.max(460, w + (event.key === "ArrowLeft" ? -24 : event.key === "ArrowRight" ? 24 : 0)),
    h: Math.max(320, h + (event.key === "ArrowUp" ? -24 : event.key === "ArrowDown" ? 24 : 0)),
  });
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
        class="flex h-10 shrink-0 items-center gap-1 border-b border-line px-2.5"
        :class="active ? 'bg-surface' : 'bg-paper-deep'"
      >
        <button
          type="button"
          title="拖动窗口，双击最大化"
          class="flex h-full min-w-0 flex-1 touch-none select-none items-center gap-2 pl-1 text-[13px]"
          :class="phone ? '' : 'cursor-move'"
          data-drag
          @dblclick="snap('full')"
          @pointerdown="begin($event)"
          @pointermove="move"
          @pointerup="end"
          @lostpointercapture="gesture = undefined"
        >
          <span
            class="grid size-6 shrink-0 place-items-center rounded-lg bg-linear-to-br text-white"
            :class="app.colors"
            ><component :is="app.icon" :size="14" /></span
          >
          <strong class="shrink-0 font-semibold">{{ app.label }}</strong>
          <span v-if="project" class="truncate text-xs text-ink-soft">{{ project }}</span>
        </button>
        <template v-if="!phone">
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
      <button
        v-if="mode === 'free'"
        type="button"
        title="拖动或方向键调整大小"
        class="absolute right-0 bottom-0 z-10 grid size-5 touch-none place-items-center text-ink-soft/60 hover:text-accent"
        style="cursor:nwse-resize"
        @pointerdown.prevent="begin($event, true)"
        @pointermove="move"
        @pointerup="end"
        @lostpointercapture="gesture = undefined"
        @keydown="resizeKey"
      >
        <svg width="12" height="12" aria-hidden="true">
          <path d="M2 10L10 2M6 10L10 6" stroke="currentColor" />
        </svg>
      </button>
    </section>
  </Transition>
</template>
