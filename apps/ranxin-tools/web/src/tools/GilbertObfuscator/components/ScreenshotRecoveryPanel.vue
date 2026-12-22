<script setup lang="ts">
import { Loader2, ScanSearch, X } from "@lucide/vue";
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import type { ScreenshotRequest, ScreenshotResponse } from "../screenshot.worker";
import {
  type Candidate,
  cropFrame,
  detectBorder,
  type Frame,
  type RecoveryOptions,
  type Region,
  SCREENSHOT_RATIO,
} from "../screenshotRecovery";

const props = defineProps<{ source: ImageData }>();
const emit = defineEmits<{ close: []; apply: [ImageData] }>();
const original: Frame = {
  width: props.source.width,
  height: props.source.height,
  data: props.source.data,
};
const region = ref<Region>({ x: 0, y: 0, width: original.width, height: original.height });
const mode = ref<"spectrum" | "crop">("spectrum");
const modes = [
  { id: "spectrum", label: "自动识别缩放" },
  { id: "crop", label: "裁切／缺边" },
] as const;
const manual = ref(false),
  targetWidth = ref(original.width),
  targetHeight = ref(original.height);
const maxPadding = ref(6),
  fixedPadding = ref(false),
  padding = ref({ left: 0, top: 0, right: 0, bottom: 0 });
const rounds = ref(1),
  busy = ref(false),
  previewBusy = ref(false),
  progress = ref(0),
  stage = ref(""),
  detail = ref(""),
  error = ref("");
const candidates = ref<Candidate[]>([]),
  preview = shallowRef<ImageData | null>(null),
  selected = ref(-1),
  repaired = ref(false);
const cropCanvas = ref<HTMLCanvasElement | null>(null),
  previewCanvas = ref<HTMLCanvasElement | null>(null),
  zoom = ref(false),
  selecting = ref(false);
let selectionStart: { x: number; y: number } | undefined;
const draftRegion = ref<Region | null>(null);
let worker: Worker | undefined;
const active = computed(() => busy.value || previewBusy.value);
const fields = [
  { key: "x", label: "左上 X" },
  { key: "y", label: "左上 Y" },
  { key: "width", label: "有效宽" },
  { key: "height", label: "有效高" },
] as const;
const edges = [
  { key: "left", label: "左" },
  { key: "top", label: "上" },
  { key: "right", label: "右" },
  { key: "bottom", label: "下" },
] as const;
function draw(c: HTMLCanvasElement | null, image: ImageData) {
  if (!c) return;
  c.width = image.width;
  c.height = image.height;
  c.getContext("2d")?.putImageData(image, 0, 0);
}
function redrawCrop() {
  try {
    const frame = selecting.value ? original : cropFrame(original, region.value);
    draw(cropCanvas.value, new ImageData(frame.data, frame.width, frame.height));
    if (selecting.value) {
      const rect = draftRegion.value || region.value;
      const ctx = cropCanvas.value?.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "rgba(15,23,42,.40)";
        ctx.fillRect(0, 0, frame.width, rect.y);
        ctx.fillRect(0, rect.y + rect.height, frame.width, frame.height - rect.y - rect.height);
        ctx.fillRect(0, rect.y, rect.x, rect.height);
        ctx.fillRect(rect.x + rect.width, rect.y, frame.width - rect.x - rect.width, rect.height);
        ctx.strokeStyle = "#fef3c7";
        ctx.lineWidth = Math.max(2, frame.width / 300);
        ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
      }
    }
  } catch {}
}
watch([cropCanvas, region, selecting, draftRegion], redrawCrop, { deep: true, flush: "post" });
function position(event: PointerEvent) {
  const rect = cropCanvas.value?.getBoundingClientRect();
  if (!rect?.width || !rect.height) return null;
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
function selectStart(event: PointerEvent) {
  if (!selecting.value || active.value) return;
  const point = position(event);
  if (!point) return;
  selectionStart = point;
  cropCanvas.value?.setPointerCapture(event.pointerId);
  event.preventDefault();
}
function selectMove(event: PointerEvent) {
  if (!selectionStart) return;
  const point = position(event);
  if (!point) return;
  draftRegion.value = {
    x: Math.min(point.x, selectionStart.x),
    y: Math.min(point.y, selectionStart.y),
    width: Math.abs(point.x - selectionStart.x),
    height: Math.abs(point.y - selectionStart.y),
  };
}
function selectEnd(event: PointerEvent) {
  if (!selectionStart) return;
  selectMove(event);
  if (draftRegion.value && draftRegion.value.width > 1 && draftRegion.value.height > 1)
    region.value = draftRegion.value;
  selectionStart = undefined;
  draftRegion.value = null;
  selecting.value = false;
}
function cancelSelection() {
  selectionStart = undefined;
  draftRegion.value = null;
}

function stop(clear = false) {
  worker?.terminate();
  worker = undefined;
  busy.value = false;
  previewBusy.value = false;
  detail.value = "";
  if (clear) {
    candidates.value = [];
    preview.value = null;
    selected.value = -1;
    progress.value = 0;
    stage.value = "";
  } else stage.value = "已停止，原图未改变";
}
onBeforeUnmount(() => stop(true));
watch(
  () => props.source,
  () => emit("close"),
);
watch(
  [mode, region, manual, targetWidth, targetHeight, fixedPadding, padding, maxPadding, rounds],
  () => {
    if (!active.value) {
      stop(true);
      error.value = "";
    }
  },
  { deep: true },
);
function autoCrop() {
  selecting.value = false;
  region.value = detectBorder(original);
  targetWidth.value = region.value.width;
  targetHeight.value = region.value.height;
}
function resetCrop() {
  selecting.value = false;
  region.value = { x: 0, y: 0, width: original.width, height: original.height };
}
function start() {
  if (active.value) return;
  selecting.value = false;
  stop(true);
  error.value = "";
  const options: RecoveryOptions = {
    mode: mode.value,
    region: { ...region.value },
    rounds: rounds.value,
  };
  if (manual.value && !(mode.value === "crop" && fixedPadding.value))
    options.target = { width: targetWidth.value, height: targetHeight.value };
  if (mode.value === "crop") {
    options.maxPadding = maxPadding.value;
    if (fixedPadding.value) options.padding = { ...padding.value };
  }
  try {
    cropFrame(original, options.region);
    const bytes = original.data.slice();
    const instance = new Worker(new URL("../screenshot.worker.ts", import.meta.url), {
      type: "module",
    });
    worker = instance;
    busy.value = true;
    stage.value = "正在分析截图";
    instance.onmessage = async (event: MessageEvent<ScreenshotResponse>) => {
      if (worker !== instance) return;
      const msg = event.data;
      if (msg.type === "progress") {
        stage.value = msg.stage;
        progress.value = msg.value;
        detail.value = msg.detail || "";
      } else if (msg.type === "results") {
        candidates.value = msg.candidates;
        busy.value = false;
        progress.value = 100;
        stage.value = msg.candidates[0]?.likely
          ? "找到较可信候选，请预览确认"
          : "未达到自动判定线，可查看候选或调整范围";
      } else if (msg.type === "preview") {
        if (msg.index !== selected.value) return;
        preview.value = new ImageData(msg.image.data, msg.image.width, msg.image.height);
        previewBusy.value = false;
        await nextTick();
        draw(previewCanvas.value, preview.value);
      } else {
        error.value = msg.message;
        stop();
      }
    };
    instance.onerror = () => {
      error.value = "截图搜寻线程异常";
      stop();
    };
    const request: ScreenshotRequest = {
      type: "search",
      image: { ...original, data: bytes },
      options,
    };
    instance.postMessage(request, [bytes.buffer]);
  } catch (e) {
    error.value = e instanceof Error ? e.message : "参数无效";
    stop();
  }
}
function requestPreview(index: number, repair = false) {
  if (!worker || busy.value || previewBusy.value) return;
  selected.value = index;
  repaired.value = repair;
  preview.value = null;
  previewBusy.value = true;
  const request: ScreenshotRequest = { type: "preview", index, repair };
  worker.postMessage(request);
}
function downloadPreview() {
  if (!preview.value || !previewCanvas.value) return;
  const width = preview.value.width,
    height = preview.value.height;
  const variant = repaired.value ? "修补候选" : "恢复候选";
  previewCanvas.value.toBlob((blob) => {
    if (!blob) {
      error.value = "本地 PNG 编码失败";
      return;
    }
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = `gilbert-${width}x${height}-${variant}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
}
function apply() {
  if (preview.value) emit("apply", preview.value);
}
function chain(c: Candidate) {
  return c.plan.sizes.map((s) => `${s.width}×${s.height}`).join(" → ");
}
function showRatio(c: Candidate) {
  return `${Math.round((1 - c.ratio) * 100)}%`;
}
</script>

<template>
  <section class="glass-card !hover:translate-y-0 p-4 space-y-4">
    <header class="flex items-start justify-between gap-3">
      <div>
        <h3 class="text-ink font-bold flex items-center gap-2">
          <ScanSearch class="w-4 h-4" />
          截图搜寻
        </h3>
        <p class="text-xs text-ink-dim mt-1">
          本地推算像素网格，最多逆推两次缩放后验证曲线。原图保持不变，候选需手动确认。
        </p>
      </div>
      <button
        type="button"
        class="text-ink-dim hover:text-ink px-2"
        aria-label="关闭截图搜寻"
        @click="emit('close')"
      >
        <X class="w-5 h-5" />
      </button>
    </header>

    <fieldset
      class="inline-grid grid-cols-2 gap-1 rounded-lg border border-gold-line bg-slate-900/5 p-1"
    >
      <legend class="sr-only">搜寻模式</legend>
      <button
        v-for="option in modes"
        :key="option.id"
        type="button"
        class="px-3 py-1.5 text-sm font-medium rounded-md transition-colors disabled:opacity-50"
        :class="
          mode === option.id ? 'bg-white text-violet-700 shadow-sm' : 'text-ink-dim hover:text-ink'
        "
        :aria-pressed="mode === option.id"
        :disabled="active"
        @click="mode = option.id"
      >
        {{ option.label }}
      </button>
    </fieldset>

    <div class="grid lg:grid-cols-2 gap-4">
      <div class="space-y-2">
        <div class="flex justify-between gap-2 flex-wrap text-xs text-ink-dim">
          <span>截图有效范围 · {{ original.width }}×{{ original.height }}</span>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              class="text-violet-600 font-medium"
              :disabled="active"
              @click="autoCrop"
            >
              检测留边
            </button>
            <button
              type="button"
              class="text-violet-600 font-medium"
              :disabled="active"
              @click="selecting = !selecting"
            >
              {{ selecting ? "取消框选" : "框选有效区" }}
            </button>
            <button
              type="button"
              class="text-violet-600 font-medium"
              :disabled="active"
              @click="resetCrop"
            >
              使用全图
            </button>
            <button type="button" class="text-violet-600 font-medium" @click="zoom = !zoom">
              {{ zoom ? "适应窗口" : "像素放大" }}
            </button>
          </div>
        </div>
        <div
          class="bg-slate-900/10 border border-gold-line rounded overflow-auto max-h-56 h-56 flex justify-center"
        >
          <canvas
            ref="cropCanvas"
            class="object-contain self-center touch-none"
            @pointerdown="selectStart"
            @pointermove="selectMove"
            @pointerup="selectEnd"
            @pointercancel="cancelSelection"
            :class="zoom ? 'max-w-none max-h-none' : 'max-w-full max-h-full'"
            :style="zoom ? { imageRendering: 'pixelated' } : undefined"
          ></canvas>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <label v-for="field in fields" :key="field.key" class="text-xs text-ink-dim"
            >{{ field.label
            }}<input
              v-model.number="region[field.key]"
              type="number"
              :min="field.key === 'x' || field.key === 'y' ? 0 : 2"
              step="1"
              :disabled="active"
              class="block w-full px-2 py-1.5 border border-gold-line rounded bg-white/60 text-ink"
            ></label
          >
        </div>
      </div>
      <div class="space-y-3 text-sm text-ink">
        <label class="flex items-center gap-2"
          ><input v-model="manual" type="checkbox" :disabled="active || fixedPadding">
          指定推测的原始宽高（选填）</label
        >
        <div v-if="manual && !fixedPadding" class="grid grid-cols-2 gap-2">
          <label class="text-xs text-ink-dim"
            >原始宽<input
              v-model.number="targetWidth"
              type="number"
              min="2"
              max="6000"
              :disabled="active"
              class="block w-full px-2 py-1.5 border border-gold-line rounded bg-white/60 text-ink"
            ></label
          >
          <label class="text-xs text-ink-dim"
            >原始高<input
              v-model.number="targetHeight"
              type="number"
              min="2"
              max="6000"
              :disabled="active"
              class="block w-full px-2 py-1.5 border border-gold-line rounded bg-white/60 text-ink"
            ></label
          >
        </div>
        <template v-if="mode === 'crop'">
          <label class="flex items-center gap-2"
            ><input v-model="fixedPadding" type="checkbox" :disabled="active">
            手动填写四边缺失像素</label
          >
          <div v-if="fixedPadding" class="grid grid-cols-4 gap-2">
            <label v-for="edge in edges" :key="edge.key" class="text-xs text-ink-dim"
              >{{ edge.label
              }}<input
                v-model.number="padding[edge.key]"
                type="number"
                min="0"
                max="256"
                :disabled="active"
                class="block w-full px-2 py-1.5 border border-gold-line rounded bg-white/60 text-ink"
              ></label
            >
          </div>
          <label v-else-if="!manual" class="text-xs text-ink-dim"
            >每轴最多缺失像素
            <input
              v-model.number="maxPadding"
              type="number"
              min="0"
              max="16"
              :disabled="active"
              class="w-20 px-2 py-1.5 border border-gold-line rounded bg-white/60 text-ink"
            ></label
          >
          <p class="text-xs text-ink-dim">缺失像素以透明区标记，不参与评分、不自动填色。</p>
        </template>
        <label class="flex gap-2 items-center text-xs text-ink-dim"
          >正负搜索轮数<input
            v-model.number="rounds"
            type="number"
            min="1"
            max="50"
            :disabled="active"
            class="w-20 px-2 py-1.5 border border-gold-line rounded bg-white/60 text-ink"
          ></label
        >
        <p class="text-xs text-ink-dim">
          默认正负一轮。缩放候选含推算像素，无法保证无损。水印、严重缩小、缩放与裁切同时发生可能无法判断。
        </p>
        <div class="flex gap-2 flex-wrap">
          <button
            type="button"
            class="inline-flex gap-2 items-center justify-center px-4 py-2 rounded-lg text-sm font-bold bg-violet-600 text-white disabled:opacity-50"
            :disabled="active"
            @click="start"
          >
            <Loader2 v-if="busy" class="w-4 h-4 animate-spin" />
            <ScanSearch v-else class="w-4 h-4" /> {{ busy ? "搜寻中" : "开始截图搜寻" }}
          </button>
          <button
            v-if="active"
            type="button"
            class="px-4 py-2 rounded-lg border border-gold-line text-ink"
            @click="stop()"
          >
            停止
          </button>
        </div>
        <div v-if="stage" class="grid gap-1.5 text-xs text-ink-dim">
          <div class="flex items-center justify-between gap-3">
            <span role="status">{{ stage }}</span>
            <span v-if="busy" class="tabular-nums shrink-0" aria-hidden="true"
              >{{ Math.floor(progress) }}%</span
            >
          </div>
          <progress
            v-if="busy"
            aria-label="截图搜寻进度"
            class="block w-full h-1.5"
            :value="progress"
            max="100"
          />
          <p v-if="detail" class="tabular-nums break-words">{{ detail }}</p>
        </div>
        <p v-if="error" class="text-xs text-red-600" role="alert">{{ error }}</p>
      </div>
    </div>
    <div v-if="candidates.length" class="space-y-3 border-t border-gold-line pt-3">
      <p class="text-sm font-medium text-ink">
        候选 {{ candidates.length }} 项 · 判定线：接缝下降 ≥
        {{ Math.round((1 - SCREENSHOT_RATIO) * 100) }}%，另需有效覆盖及领先差
      </p>
      <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
        <button
          v-for="(c, index) in candidates"
          :key="index"
          type="button"
          class="block text-left rounded border px-3 py-2 text-xs text-ink transition-colors"
          :class="
            selected === index ? 'border-violet-600 bg-violet-50' : 'border-gold-line bg-white/50'
          "
          :disabled="previewBusy || busy || !worker"
          @click="requestPreview(index)"
        >
          <div class="flex items-center justify-between gap-1">
            <span class="font-mono font-bold">{{ chain(c) }}</span
            ><span v-if="c.likely" class="text-green-700">较可信</span
            ><span v-else class="text-ink-dim">待核对</span>
          </div>
          <div class="mt-1">
            {{ c.plan.round < 0 ? "反向" : "正向" }} {{ Math.abs(c.plan.round) }} 轮 · 色差下降
            {{ showRatio(c) }} · 覆盖 {{ Math.round(c.coverage * 100) }}%
          </div>
          <div v-if="c.plan.padding" class="text-ink-dim">
            补边 左{{ c.plan.padding.left }} 上{{ c.plan.padding.top }} 右{{
              c.plan.padding.right
            }} 下{{ c.plan.padding.bottom }}
          </div>
        </button>
      </div>
      <p v-if="previewBusy" role="status" class="text-xs text-ink-dim">正在生成所选候选预览…</p>
      <div v-if="preview" class="space-y-3">
        <div
          v-if="candidates[selected]?.plan.padding"
          class="flex flex-wrap gap-2 items-center text-xs text-ink-dim"
        >
          <button
            type="button"
            :disabled="previewBusy"
            class="text-violet-600 font-medium"
            @click="requestPreview(selected, !repaired)"
          >
            {{ repaired ? "恢复透明缺失标记" : "尝试插值填补" }}
          </button>
          <span v-if="repaired">填补为推断像素，未恢复原始信息；无可靠邻居仍透明。</span
          ><span v-else>透明区域包含缺失像素，未自动补色。</span>
        </div>
        <div
          class="rounded border border-gold-line bg-slate-900/10 overflow-auto max-h-[55vh] flex justify-center"
        >
          <canvas ref="previewCanvas" class="max-w-full object-contain"></canvas>
        </div>
        <div class="flex flex-wrap justify-end items-center gap-2">
          <button
            type="button"
            class="px-4 py-2 rounded-lg border border-gold-line text-xs bg-white/60 hover:bg-white"
            @click="downloadPreview"
          >
            下载候选 PNG
          </button>
          <button
            type="button"
            class="px-4 py-2 rounded-lg border border-gold-line text-xs bg-white/60 hover:bg-white"
            @click="
              preview = null;
              selected = -1;
            "
          >
            关闭预览
          </button><button
            type="button"
            class="px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-bold"
            @click="apply"
          >
            确认并应用候选
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
