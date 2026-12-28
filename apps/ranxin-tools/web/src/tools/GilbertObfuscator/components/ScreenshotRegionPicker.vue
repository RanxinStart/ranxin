<script setup lang="ts">
import { Crop, Expand, Scan, ZoomIn } from "@lucide/vue";
import { useElementSize } from "@vueuse/core";
import { computed, onMounted, ref } from "vue";
import { dragRegion } from "@/tools/GilbertObfuscator/composables/useScreenshotSearch";
import { detectBorder, type Region } from "@/tools/GilbertObfuscator/screenshotRecovery";

const props = defineProps<{ source: ImageData; region: Region; active: boolean }>();
const emit = defineEmits<{ "update:region": [region: Region] }>();
const viewport = ref<HTMLDivElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
const { width, height } = useElementSize(viewport);
const zoom = ref(false);
const draft = ref<Region | null>(null);
let gesture: { x: number; y: number; pointerId: number } | undefined;
const fields = [
  { key: "x", label: "X" },
  { key: "y", label: "Y" },
  { key: "width", label: "宽" },
  { key: "height", label: "高" },
] as const;
const selection = computed(() => draft.value || props.region);
const canvasStyle = computed(() => {
  const s = props.source;
  const factor = zoom.value ? 1 : Math.min(width.value / s.width, height.value / s.height);
  return { width: `${s.width * factor}px`, height: `${s.height * factor}px` };
});
const selectionStyle = computed(() => {
  const { x, y, width, height } = selection.value;
  return {
    left: `${(100 * x) / props.source.width}%`,
    top: `${(100 * y) / props.source.height}%`,
    width: `${(100 * width) / props.source.width}%`,
    height: `${(100 * height) / props.source.height}%`,
  };
});

onMounted(() => canvas.value?.getContext("2d")?.putImageData(props.source, 0, 0));
function position(event: PointerEvent) {
  const rect = canvas.value?.getBoundingClientRect();
  if (!rect?.width || !rect?.height) return null;
  const { width: w, height: h } = props.source;
  return {
    x: Math.max(0, Math.min(w, Math.round(((event.clientX - rect.left) * w) / rect.width))),
    y: Math.max(0, Math.min(h, Math.round(((event.clientY - rect.top) * h) / rect.height))),
  };
}
function onDown(event: PointerEvent) {
  if (props.active || gesture || event.button !== 0) return;
  const p = position(event);
  if (!p) return;
  gesture = { ...p, pointerId: event.pointerId };
  canvas.value?.setPointerCapture(event.pointerId);
  event.preventDefault();
}
function onMove(event: PointerEvent) {
  if (props.active || gesture?.pointerId !== event.pointerId) return;
  const p = position(event);
  if (p) draft.value = dragRegion(props.source, props.region, gesture, p);
}
function onUp(event: PointerEvent) {
  if (gesture?.pointerId !== event.pointerId) return;
  onMove(event);
  if (!props.active && draft.value && draft.value.width >= 2 && draft.value.height >= 2)
    emit("update:region", { ...draft.value });
  onCancel(event);
  canvas.value?.releasePointerCapture(event.pointerId);
}
function onCancel(event: PointerEvent) {
  if (gesture?.pointerId !== event.pointerId) return;
  gesture = undefined;
  draft.value = null;
}
function onFieldChange(key: keyof Region, event: Event) {
  const field = event.target as HTMLInputElement;
  const raw = field.valueAsNumber;
  const next = { ...props.region };
  if (Number.isFinite(raw)) next[key] = Math.round(raw);
  next.x = Math.max(0, Math.min(props.source.width - 2, next.x));
  next.y = Math.max(0, Math.min(props.source.height - 2, next.y));
  next.width = Math.max(2, Math.min(props.source.width - next.x, next.width));
  next.height = Math.max(2, Math.min(props.source.height - next.y, next.height));
  field.value = String(next[key]);
  emit("update:region", next);
}
function autoCrop() {
  const { width, height, data } = props.source;
  emit("update:region", detectBorder({ width, height, data }));
}
function resetCrop() {
  emit("update:region", { x: 0, y: 0, width: props.source.width, height: props.source.height });
}
</script>

<template>
  <div
    class="g-region-picker flex min-h-0 min-w-0 flex-1 flex-col gap-2 rounded-md border border-(--g-line) p-2"
  >
    <div class="g-stage relative min-h-0 flex-1 overflow-hidden rounded-md">
      <div ref="viewport" class="absolute inset-0 flex overflow-auto">
        <div class="relative m-auto shrink-0 overflow-hidden" :style="canvasStyle">
          <canvas
            ref="canvas"
            :width="source.width"
            :height="source.height"
            class="block size-full touch-none select-none"
            :class="active ? 'cursor-wait' : 'cursor-crosshair'"
            aria-label="混淆图有效区域，可拖动框选或在下方输入坐标"
            @pointerdown="onDown"
            @pointermove="onMove"
            @pointerup="onUp"
            @pointercancel="onCancel"
            @lostpointercapture="onCancel"
          ></canvas>
          <div
            class="pointer-events-none absolute border-2 border-[var(--g-accent)] ring-1 ring-inset ring-white/90 shadow-[0_0_0_100vmax_rgb(8_23_39_/_0.52)]"
            :style="selectionStyle"
          ></div>
        </div>
      </div>
    </div>
    <div class="g-region-controls shrink-0">
      <div
        class="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--g-line)] px-3 py-3"
      >
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" class="g-btn" :disabled="active" @click="autoCrop">
            <Crop />检测留边
          </button>
          <button type="button" class="g-btn" :disabled="active" @click="resetCrop">
            <Expand />全图
          </button>
          <button type="button" class="g-btn" :aria-pressed="zoom" @click="zoom = !zoom">
            <Scan v-if="zoom" /><ZoomIn v-else />{{ zoom ? "适应" : "1:1" }}
          </button>
        </div>
        <div class="flex flex-wrap gap-2">
          <label
            v-for="field in fields"
            :key="field.key"
            class="flex items-center gap-1.5 text-xs text-[var(--g-muted)]"
          >
            {{ field.label }}
            <input
              type="number"
              step="1"
              :value="selection[field.key]"
              :disabled="active"
              class="g-field !w-14 !px-1 text-center tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
              @change="onFieldChange(field.key, $event)"
            >
          </label>
        </div>
      </div>
      <p class="px-3 pb-3 text-xs leading-5 text-[var(--g-muted)]">
        已裁好的图片保留全图。拖动框选混淆图，拖框内移动，拖框外重画。
      </p>
    </div>
  </div>
</template>
