<script setup lang="ts">
import { useEventListener } from "@vueuse/core";
import { computed, ref } from "vue";

interface AdjustmentOption {
  value: number;
  label: string;
  shortLabel?: string;
  disabled?: boolean;
}

const props = defineProps<{
  value: number;
  options: readonly AdjustmentOption[];
  label: string;
  title?: string;
  resetValue?: number;
  disabled?: boolean;
}>();
const emit = defineEmits<{ change: [value: number] }>();
const trackPadding = 14;
const dragThreshold = 6;
const enabled = computed(() => props.options.filter((option) => !option.disabled));
const disabled = computed(() => props.disabled || enabled.value.length < 2);
const gesture = ref<{
  pointer: number;
  x: number;
  anchor: number;
  initial: number;
  width: number;
  left: number;
  step: number;
  started: number;
  moved: boolean;
}>();
const draft = ref(0);
const currentIndex = computed(() =>
  props.options.findIndex((option) => option.value === props.value),
);
const activeIndex = computed(() => (gesture.value?.moved ? draft.value : currentIndex.value));
const active = computed(() => props.options[activeIndex.value]);
const trackStyle = computed(() => {
  const drag = gesture.value;
  if (!drag) return;
  return {
    width: drag.width + "px",
    left: drag.left + "px",
    transformOrigin: drag.anchor - drag.left + "px 50%",
  };
});
const thumbStyle = computed(() => {
  const drag = gesture.value;
  if (!drag) return;
  return { left: trackPadding + activeIndex.value * drag.step + "px" };
});

function start(event: PointerEvent) {
  if (disabled.value || !event.isPrimary || event.button !== 0 || gesture.value) return;
  const element = event.currentTarget as HTMLElement;
  const button = element.getBoundingClientRect();
  const toolbar = element.parentElement?.getBoundingClientRect() ?? button;
  // 拖动期间在原位叠加，避免相邻按钮移动、窄工具栏换行。
  const width = Math.min(Math.max(112, 28 + (props.options.length - 1) * 21), toolbar.width - 8);
  if (width <= trackPadding * 2) return;
  const step = (width - trackPadding * 2) / (props.options.length - 1);
  const initial = Math.max(0, currentIndex.value);
  const anchor = button.width / 2;
  const desiredLeft = button.left + anchor - trackPadding - initial * step;
  const left = Math.min(toolbar.right - width - 4, Math.max(toolbar.left + 4, desiredLeft));
  gesture.value = {
    pointer: event.pointerId,
    x: event.clientX,
    anchor,
    initial,
    width,
    left: left - button.left,
    step,
    started: performance.now(),
    moved: false,
  };
  draft.value = initial;
  element.focus({ preventScroll: true });
  element.setPointerCapture(event.pointerId);
}
function move(event: PointerEvent) {
  const drag = gesture.value;
  if (!drag || drag.pointer !== event.pointerId) return;
  const distance = event.clientX - drag.x;
  if (Math.abs(distance) >= dragThreshold) drag.moved = true;
  if (!drag.moved) return;
  const rounded = Math.sign(distance) * Math.floor(Math.abs(distance) / drag.step + 0.5);
  const target = Math.min(props.options.length - 1, Math.max(0, drag.initial + rounded));
  // 不可用档仍标出位置；滑到它时保留最近的可用档。
  let closest = drag.initial;
  let nearest = Infinity;
  for (const [index, option] of props.options.entries()) {
    if (option.disabled) continue;
    const distanceToTarget = Math.abs(index - target);
    if (
      distanceToTarget < nearest ||
      (distanceToTarget === nearest &&
        Math.abs(index - drag.initial) < Math.abs(closest - drag.initial))
    ) {
      closest = index;
      nearest = distanceToTarget;
    }
  }
  draft.value = closest;
}
function commit(value: number | undefined) {
  if (
    !disabled.value &&
    value !== undefined &&
    enabled.value.some((option) => option.value === value)
  )
    emit("change", value);
}
function finish(event: PointerEvent) {
  const drag = gesture.value;
  if (!drag || drag.pointer !== event.pointerId) return;
  move(event);
  const next = drag.moved
    ? props.options[draft.value]?.value
    : performance.now() - drag.started < 250
      ? props.resetValue
      : undefined;
  gesture.value = undefined;
  commit(next);
}
function cancel(event: PointerEvent) {
  if (gesture.value?.pointer === event.pointerId) gesture.value = undefined;
}
// 画布与工具栏相邻时同样接收同一指针的后续事件，不依赖命中原按钮。
useEventListener(window, "pointermove", move, { capture: true });
useEventListener(window, "pointerup", finish, { capture: true });
useEventListener(window, "pointercancel", cancel, { capture: true });
useEventListener(window, "blur", () => {
  gesture.value = undefined;
});
function lostCapture(event: PointerEvent) {
  if (event.buttons === 0) cancel(event);
}
function key(event: KeyboardEvent) {
  if (event.key === "Escape" && gesture.value) {
    const { pointer } = gesture.value;
    const element = event.currentTarget as HTMLElement;
    event.preventDefault();
    event.stopPropagation();
    gesture.value = undefined;
    if (element.hasPointerCapture(pointer)) element.releasePointerCapture(pointer);
    return;
  }
  if (disabled.value) return;
  const index = enabled.value.findIndex((option) => option.value === props.value);
  const next =
    event.key === "ArrowLeft" || event.key === "ArrowDown"
      ? enabled.value[Math.max(0, index - 1)]?.value
      : event.key === "ArrowRight" || event.key === "ArrowUp"
        ? enabled.value[Math.min(enabled.value.length - 1, index + 1)]?.value
        : event.key === "Home"
          ? enabled.value.at(0)?.value
          : event.key === "End"
            ? enabled.value.at(-1)?.value
            : event.key === "Enter" || event.key === " "
              ? props.resetValue
              : undefined;
  if (next === undefined) return;
  event.preventDefault();
  event.stopPropagation();
  if (!gesture.value) commit(next);
}
</script>

<template>
  <div
    role="slider"
    :tabindex="disabled ? -1 : 0"
    :aria-label="label"
    :aria-disabled="disabled || undefined"
    :aria-valuemin="enabled[0]?.value"
    :aria-valuemax="enabled.at(-1)?.value"
    :aria-valuenow="active?.value"
    :aria-valuetext="active?.label"
    :title="title || label"
    class="app-button relative shrink-0 cursor-pointer touch-none select-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
    data-size="sm"
    data-variant="secondary"
    data-button-drag-adjust
    @pointerdown.stop.prevent="start"
    @lostpointercapture="lostCapture"
    @keydown="key"
  >
    <slot :option="active">{{ label }}</slot>
    <Transition name="adjust-expand">
      <span
        v-if="gesture?.moved"
        :style="trackStyle"
        class="pointer-events-none absolute inset-y-0 z-20 rounded-lg border border-line bg-surface shadow-md"
        data-button-drag-adjust-track
        aria-hidden="true"
      >
        <span class="absolute inset-x-[13px] top-1/2 h-px">
          <span
            v-for="(option, index) in options"
            :key="option.value"
            class="absolute top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center text-xs text-ink"
            :class="{ 'opacity-30': option.disabled }"
            :style="{ left: (index / (options.length - 1)) * 100 + '%' }"
            data-button-drag-adjust-mark
          >
            <slot name="mark" :option="option">{{ option.shortLabel ?? option.label }}</slot>
          </span>
        </span>
        <span
          v-if="active"
          :style="thumbStyle"
          class="absolute top-1/2 grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-accent text-xs font-bold text-surface ring-2 shadow-md ring-surface"
          data-button-drag-adjust-thumb
        >
          <slot name="thumb" :option="active">{{ active.shortLabel ?? active.label }}</slot>
        </span>
      </span>
    </Transition>
  </div>
</template>

<style scoped>
.adjust-expand-enter-active,
.adjust-expand-leave-active {
  transition:
    transform 135ms ease,
    opacity 110ms ease;
}
.adjust-expand-enter-from,
.adjust-expand-leave-to {
  transform: scaleX(0.44);
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .adjust-expand-enter-active,
  .adjust-expand-leave-active {
    transition: none;
  }
}
</style>
