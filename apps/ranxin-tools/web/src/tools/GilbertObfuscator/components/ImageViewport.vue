<script setup lang="ts">
import { ArrowLeftRight, Columns2, Maximize, Minimize, Minus, Plus, Scan } from "@lucide/vue";
import { useElementSize, useFullscreen } from "@vueuse/core";
import { computed, ref, watch, watchPostEffect } from "vue";
import { useImageViewport } from "@/tools/GilbertObfuscator/composables/useImageViewport";
import ImagePreviewContextMenu from "./ImagePreviewContextMenu.vue";

const props = withDefaults(
  defineProps<{
    image: ImageData | null;
    reference?: ImageData | null;
    referenceLabel?: string;
    comparisonActive?: boolean;
    copyDisabled?: boolean;
    emptyMessage?: string;
  }>(),
  { comparisonActive: undefined },
);
const root = ref<HTMLElement | null>(null);
const stage = ref<HTMLElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
const sourceCanvas = ref<HTMLCanvasElement | null>(null);
defineExpose({ canvas });

// 只在像素或画布实例变更时写入。所有缩放、平移和对比裁切都作用于展示层。
function paint(target: HTMLCanvasElement | null, pixels?: ImageData | null) {
  if (!target || !pixels) return;
  if (target.width !== pixels.width) target.width = pixels.width;
  if (target.height !== pixels.height) target.height = pixels.height;
  target.getContext("2d")?.putImageData(pixels, 0, 0);
}
watchPostEffect(() => paint(canvas.value, props.image));
watchPostEffect(() => paint(sourceCanvas.value, props.reference));

const {
  scale,
  manual,
  minScale,
  maxScale,
  pannable,
  drag,
  reset,
  zoom,
  startPan,
  pan,
  stopPan,
  nudge,
  canvasStyle,
} = useImageViewport(() => props.image, useElementSize(stage));
const percentage = computed(
  () => `${Number((scale.value * 100).toFixed(scale.value < 0.1 ? 1 : 0))}%`,
);
const { isSupported, isFullscreen, toggle, exit } = useFullscreen(root, { autoExit: true });
watch(
  () => props.image,
  (value) => {
    if (!value && isFullscreen.value) void exit();
  },
);
const fullscreenError = ref(false);
const fullscreenTitle = computed(() => (isFullscreen.value ? "退出全屏" : "全屏预览"));
async function toggleFullscreen() {
  try {
    await toggle();
  } catch {
    fullscreenError.value = true;
  }
}

const comparable = computed(() => Boolean(props.reference && props.image !== props.reference));
const referenceName = computed(() => props.referenceLabel ?? "上一张");
const compareEnabled = computed(
  () => comparable.value && (props.comparisonActive ?? comparing.value),
);
const comparing = ref(false);
const split = ref(50);
const currentClip = computed(() =>
  compareEnabled.value ? `inset(0 0 0 ${split.value}%)` : undefined,
);
const originalClip = computed(() => `inset(0 ${100 - split.value}% 0 0)`);
watch([comparable, () => props.reference], () => {
  comparing.value = false;
  split.value = 50;
});
function setSplit(value: number) {
  split.value = Math.max(0, Math.min(100, value));
}
function startSplit(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0) return;
  const target = event.currentTarget as HTMLElement;
  target.setPointerCapture(event.pointerId);
  target.focus({ preventScroll: true });
}
function moveSplit(event: PointerEvent) {
  if (!(event.currentTarget as HTMLElement).hasPointerCapture(event.pointerId)) return;
  const bounds = stage.value?.getBoundingClientRect();
  if (bounds?.width) setSplit(((event.clientX - bounds.left) * 100) / bounds.width);
}
</script>

<template>
  <div ref="root" class="g-stage relative isolate min-w-0 overflow-hidden rounded-md">
    <div class="absolute inset-0 flex flex-col gap-2 p-2">
      <div
        ref="stage"
        role="application"
        aria-label="图像预览，可拖动或使用方向键平移，双击或按回车适应窗口"
        :tabindex="image ? 0 : -1"
        class="relative min-h-0 flex-1 overflow-hidden select-none"
        :class="{ 'cursor-grab touch-none': pannable, 'cursor-grabbing!': drag }"
        @pointerdown="startPan"
        @pointermove="pan"
        @lostpointercapture="stopPan"
        @keydown.left.stop.prevent="nudge(32, 0)"
        @keydown.right.stop.prevent="nudge(-32, 0)"
        @keydown.up.stop.prevent="nudge(0, 32)"
        @keydown.down.stop.prevent="nudge(0, -32)"
        @keydown.enter.stop.prevent="reset()"
        @dblclick="reset()"
      >
        <div
          v-if="image"
          class="pointer-events-none absolute inset-0"
          :style="{ clipPath: currentClip }"
        >
          <canvas
            ref="canvas"
            aria-label="当前图像"
            class="block max-w-none"
            :style="canvasStyle(image)"
          />
        </div>
        <div
          v-else
          class="absolute inset-0 grid place-items-center p-3 text-center text-sm text-(--g-muted)"
        >
          <slot name="empty">{{ emptyMessage || "暂无图片" }}</slot>
        </div>
        <template v-if="compareEnabled && reference">
          <div class="pointer-events-none absolute inset-0" :style="{ clipPath: originalClip }">
            <canvas
              ref="sourceCanvas"
              :aria-label="referenceName"
              class="block max-w-none"
              :style="canvasStyle(reference)"
            />
          </div>
          <div
            class="pointer-events-none absolute inset-x-2 top-2 flex justify-between text-xs text-(--g-ink)"
          >
            <span class="rounded border border-(--g-line) bg-(--g-surface) px-2 py-1">{{
              referenceName
            }}</span>
            <span class="rounded border border-(--g-line) bg-(--g-surface) px-2 py-1">当前</span>
          </div>
          <div
            role="slider"
            tabindex="0"
            :aria-label="`${referenceName}与当前图分隔线`"
            :aria-valuenow="Math.round(split)"
            :aria-valuetext="`${referenceName}占 ${Math.round(split)}%`"
            class="group absolute inset-y-0 flex w-9 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center outline-none"
            :style="{ left: `${split}%` }"
            @pointerdown.stop="startSplit"
            @pointermove.stop="moveSplit"
            @dblclick.stop="setSplit(50)"
            @keydown.left.prevent.stop="setSplit(split - 2)"
            @keydown.right.prevent.stop="setSplit(split + 2)"
            @keydown.up.prevent.stop="setSplit(split + 2)"
            @keydown.down.prevent.stop="setSplit(split - 2)"
            @keydown.enter.prevent.stop="setSplit(50)"
            @keydown.home.prevent.stop="setSplit(0)"
            @keydown.end.prevent.stop="setSplit(100)"
          >
            <span class="absolute inset-y-0 w-0.5 bg-(--g-accent) ring-1 ring-(--g-surface)" />
            <span
              class="relative grid size-8 place-items-center rounded-full border border-(--g-line) bg-(--g-surface) text-(--g-accent) shadow-md group-focus-visible:ring-2 group-focus-visible:ring-(--g-accent)"
            >
              <ArrowLeftRight :size="16" />
            </span>
          </div>
        </template>
        <ImagePreviewContextMenu
          v-if="image"
          :stage="stage"
          :canvas="canvas"
          :image="image"
          :disabled="copyDisabled"
        />
      </div>
      <div class="g-view-controls flex shrink-0 flex-col gap-2">
        <div
          class="flex max-w-full shrink-0 flex-wrap items-center justify-center gap-0.5 self-center rounded-md border border-(--g-line) bg-(--g-surface) p-0.5 shadow-md"
        >
          <div class="flex items-center">
            <button
              class="g-btn g-icon g-quiet"
              type="button"
              aria-label="缩小"
              title="缩小"
              :disabled="!image || scale <= minScale"
              @click="zoom(-1)"
            >
              <Minus />
            </button>
            <button
              class="g-btn g-quiet min-w-14 tabular-nums"
              type="button"
              title="重置为 1:1 像素"
              :aria-label="`当前缩放 ${percentage}，重置为 1:1`"
              :disabled="!image"
              @click="reset(1)"
            >
              {{ percentage }}
            </button>
            <button
              class="g-btn g-icon g-quiet"
              type="button"
              aria-label="放大"
              title="放大"
              :disabled="!image || scale >= maxScale"
              @click="zoom(1)"
            >
              <Plus />
            </button>
          </div>
          <span class="mx-1 h-4 w-px bg-(--g-line)" />
          <button
            class="g-btn g-icon"
            :class="manual === null ? 'g-primary' : 'g-quiet'"
            type="button"
            aria-label="适应窗口"
            title="适应窗口"
            :aria-pressed="manual === null"
            :disabled="!image"
            @click="reset()"
          >
            <Scan />
          </button>
          <button
            class="g-btn tabular-nums"
            :class="manual === 1 ? 'g-primary' : 'g-quiet'"
            type="button"
            title="原始像素"
            :aria-pressed="manual === 1"
            :disabled="!image"
            @click="reset(1)"
          >
            1:1
          </button>
          <button
            v-if="comparisonActive === undefined && referenceLabel"
            class="g-btn"
            :class="comparing ? 'g-primary' : 'g-quiet'"
            type="button"
            :title="comparable ? `对比${referenceName}` : `暂无可对比的${referenceName}`"
            :disabled="!comparable"
            :aria-pressed="comparing"
            @click="comparing = !comparing"
          >
            <Columns2 />对比{{ referenceName }}
          </button>
          <button
            v-if="isSupported && !fullscreenError"
            class="g-btn g-icon g-quiet"
            type="button"
            :title="fullscreenTitle"
            :aria-label="fullscreenTitle"
            :disabled="!image"
            @click="toggleFullscreen"
          >
            <Minimize v-if="isFullscreen" />
            <Maximize v-else />
          </button>
        </div>
        <slot name="actions" />
        <p v-if="fullscreenError" role="status" class="text-center text-xs text-(--g-warn)">
          当前窗口不支持全屏，可用加减按钮缩放
        </p>
      </div>
    </div>
  </div>
</template>
