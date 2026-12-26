<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { detectBorder, type Frame, type Region } from "../screenshotRecovery";

const props = defineProps<{ source: ImageData; region: Region; active: boolean }>();
const emit = defineEmits<{ "update:region": [region: Region] }>();

const original: Frame = {
  width: props.source.width,
  height: props.source.height,
  data: props.source.data,
};
const canvasRef = ref<HTMLCanvasElement | null>(null),
  zoom = ref(false),
  draft = ref<Region | null>(null);
let gesture:
  | { kind: "draw"; sx: number; sy: number; pointerId: number }
  | { kind: "move"; ox: number; oy: number; pointerId: number }
  | undefined;

const fields = [
  { key: "x", label: "X" },
  { key: "y", label: "Y" },
  { key: "width", label: "宽" },
  { key: "height", label: "高" },
] as const;

const activeRect = computed(() => draft.value || props.region);
const summary = computed(() => {
  const r = props.region;
  return `有效区 ${r.x},${r.y} · ${r.width}×${r.height}`;
});

function drawScene() {
  const c = canvasRef.value;
  if (!c) return;
  c.width = original.width;
  c.height = original.height;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  ctx.putImageData(new ImageData(original.data, original.width, original.height), 0, 0);

  const paintDim = (r: Region) => {
    ctx.fillStyle = "rgba(15, 23, 42, 0.46)";
    ctx.fillRect(0, 0, c.width, r.y);
    ctx.fillRect(0, r.y + r.height, c.width, c.height - r.y - r.height);
    ctx.fillRect(0, r.y, r.x, r.height);
    ctx.fillRect(r.x + r.width, r.y, c.width - r.x - r.width, r.height);
  };
  paintDim(activeRect.value);
  if (draft.value) {
    const d = draft.value;
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = "rgba(139, 92, 246, 0.85)";
    ctx.lineWidth = Math.max(1.5, c.width / 450);
    ctx.strokeRect(d.x, d.y, d.width, d.height);
    ctx.restore();
  }
  const r = props.region,
    lw = Math.max(1.6, c.width / 380);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = lw * 2.2;
  ctx.strokeRect(r.x, r.y, r.width, r.height);
  ctx.strokeStyle = "#7c3aed";
  ctx.lineWidth = lw;
  ctx.strokeRect(r.x, r.y, r.width, r.height);

  const hs = Math.max(3, c.width / 160);
  ctx.fillStyle = "#7c3aed";
  for (const [hx, hy] of [
    [r.x, r.y],
    [r.x + r.width, r.y],
    [r.x, r.y + r.height],
    [r.x + r.width, r.y + r.height],
  ])
    ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
}

watch([canvasRef, () => props.region, draft], drawScene, { deep: true, flush: "post" });
onMounted(drawScene);

function position(event: PointerEvent) {
  const rect = canvasRef.value?.getBoundingClientRect();
  if (!rect?.width || !rect?.height) return null;
  return {
    x: Math.max(
      0,
      Math.min(
        original.width,
        Math.round(((event.clientX - rect.left) * original.width) / rect.width),
      ),
    ),
    y: Math.max(
      0,
      Math.min(
        original.height,
        Math.round(((event.clientY - rect.top) * original.height) / rect.height),
      ),
    ),
  };
}
function onDown(event: PointerEvent) {
  if (props.active || event.button !== 0) return;
  const p = position(event);
  if (!p) return;
  const r = props.region,
    inside = p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
  gesture = inside
    ? { kind: "move", ox: p.x - r.x, oy: p.y - r.y, pointerId: event.pointerId }
    : { kind: "draw", sx: p.x, sy: p.y, pointerId: event.pointerId };
  if (gesture.kind === "draw") draft.value = { x: p.x, y: p.y, width: 0, height: 0 };
  else draft.value = { ...r };
  canvasRef.value?.setPointerCapture(event.pointerId);
  event.preventDefault();
}
function onMove(event: PointerEvent) {
  if (!gesture || !draft.value) return;
  const p = position(event);
  if (!p) return;
  if (gesture.kind === "draw") {
    const { sx, sy } = gesture;
    draft.value = {
      x: Math.min(sx, p.x),
      y: Math.min(sy, p.y),
      width: Math.abs(p.x - sx),
      height: Math.abs(p.y - sy),
    };
  } else {
    const { width, height } = props.region;
    draft.value = {
      x: Math.max(0, Math.min(original.width - width, p.x - gesture.ox)),
      y: Math.max(0, Math.min(original.height - height, p.y - gesture.oy)),
      width,
      height,
    };
  }
}
function onUp(event: PointerEvent) {
  if (!gesture) return;
  onMove(event);
  if (draft.value && draft.value.width >= 2 && draft.value.height >= 2)
    emit("update:region", { ...draft.value });
  gesture = undefined;
  draft.value = null;
  canvasRef.value?.releasePointerCapture(event.pointerId);
}
function onCancel() {
  gesture = undefined;
  draft.value = null;
}
function onFieldChange(key: keyof Region, event: Event) {
  const raw = Number((event.target as HTMLInputElement).value);
  if (!Number.isFinite(raw)) return;
  const next = { ...props.region, [key]: Math.round(raw) };
  next.x = Math.max(0, Math.min(original.width - 2, next.x));
  next.y = Math.max(0, Math.min(original.height - 2, next.y));
  next.width = Math.max(2, Math.min(original.width - next.x, next.width));
  next.height = Math.max(2, Math.min(original.height - next.y, next.height));
  emit("update:region", next);
}
function autoCrop() {
  emit("update:region", detectBorder(original));
}
function resetCrop() {
  emit("update:region", { x: 0, y: 0, width: original.width, height: original.height });
}
</script>

<template>
  <div class="space-y-2.5">
    <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
      <span class="font-medium text-ink">{{ summary }}</span>
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          class="px-2 py-1 rounded border border-gold-line bg-white/70 text-ink hover:border-violet-400 disabled:opacity-50"
          :disabled="active"
          @click="autoCrop"
        >
          检测留边
        </button>
        <button
          type="button"
          class="px-2 py-1 rounded border border-gold-line bg-white/70 text-ink hover:border-violet-400 disabled:opacity-50"
          :disabled="active"
          @click="resetCrop"
        >
          全图
        </button>
        <button
          type="button"
          class="px-2 py-1 rounded border transition-colors"
          :class="
            zoom
              ? 'border-violet-500 bg-violet-50 text-violet-700'
              : 'border-gold-line bg-white/70 text-ink hover:border-violet-400'
          "
          @click="zoom = !zoom"
        >
          {{ zoom ? "适应宽度" : "1:1 放大" }}
        </button>
      </div>
    </div>

    <div
      class="relative border border-gold-line rounded-lg bg-slate-900/5 overflow-auto flex"
      :class="
        zoom
          ? 'h-[clamp(200px,30vh,360px)] justify-start items-start'
          : 'h-[clamp(180px,25vh,300px)] justify-center items-center'
      "
    >
      <canvas
        ref="canvasRef"
        class="touch-none select-none cursor-crosshair"
        :class="zoom ? 'max-w-none max-h-none' : 'max-w-full max-h-full object-contain'"
        :style="
          zoom
            ? {
                width: `${source.width}px`,
                height: `${source.height}px`,
                imageRendering: 'pixelated',
              }
            : undefined
        "
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onCancel"
      ></canvas>
    </div>

    <div class="grid grid-cols-4 gap-2">
      <label v-for="f in fields" :key="f.key" class="text-xs text-ink-dim">
        {{ f.label }}
        <input
          type="number"
          step="1"
          :value="region[f.key]"
          :disabled="active"
          class="mt-0.5 block w-full px-2 py-1 border border-gold-line rounded bg-white/80 text-ink disabled:opacity-50"
          @change="onFieldChange(f.key, $event)"
        >
      </label>
    </div>
    <p class="text-[11px] leading-relaxed text-ink-dim">
      压暗区默认按缺失补白。拖空白处重画范围，拖框内移动位置；不用卡像素边界，容差会自动微调。
    </p>
  </div>
</template>
