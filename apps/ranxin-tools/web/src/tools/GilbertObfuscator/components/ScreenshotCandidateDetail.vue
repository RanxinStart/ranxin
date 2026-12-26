<script setup lang="ts">
import { Loader2 } from "@lucide/vue";
import { computed, nextTick, ref, watch } from "vue";
import type { useScreenshotSearch } from "../composables/useScreenshotSearch";

const props = defineProps<{ store: ReturnType<typeof useScreenshotSearch> }>();
const {
  preview,
  previewBusy,
  repaired,
  selected,
  candidates,
  busy,
  refineBusy,
  refineSpan,
  canGoBack,
} = props.store;

const previewCanvas = ref<HTMLCanvasElement | null>(null);
const scrollBox = ref<HTMLDivElement | null>(null);
const actualSize = ref(false);

watch(
  preview,
  async (img) => {
    await nextTick();
    const c = previewCanvas.value;
    if (!c || !img) return;
    c.width = img.width;
    c.height = img.height;
    c.getContext("2d")?.putImageData(img, 0, 0);
  },
  { immediate: true },
);

let pan: { x: number; y: number; left: number; top: number } | null = null;
function onPanStart(event: PointerEvent) {
  const box = scrollBox.value;
  if (!box || !actualSize.value) return;
  pan = { x: event.clientX, y: event.clientY, left: box.scrollLeft, top: box.scrollTop };
  box.setPointerCapture(event.pointerId);
}
function onPanMove(event: PointerEvent) {
  const box = scrollBox.value;
  if (!pan || !box) return;
  box.scrollLeft = pan.left - (event.clientX - pan.x);
  box.scrollTop = pan.top - (event.clientY - pan.y);
}
function onPanEnd() {
  pan = null;
}

const current = computed(() => candidates.value[selected.value]);
const pad = computed(() => current.value?.plan.padding);
const hasMissing = computed(() => {
  const p = pad.value;
  return !!p && p.left + p.top + p.right + p.bottom > 0;
});
const sizeLabel = computed(() => {
  const s = current.value?.plan.sizes;
  const last = s?.[s.length - 1];
  return last ? `${last.width}×${last.height}` : "";
});
const roundLabel = computed(() => {
  const r = current.value?.plan.round || 0;
  return `${r < 0 ? "反向" : "正向"} ${Math.abs(r)} 轮`;
});
const canNav = computed(() => candidates.value.length > 1 && !busy.value);
const canvasStyle = computed(() => {
  if (!preview.value) return {};
  return actualSize.value
    ? { width: `${preview.value.width}px`, height: `${preview.value.height}px`, maxWidth: "none" }
    : { maxHeight: "var(--detail-img-max-h, 50vh)" };
});

function download() {
  props.store.downloadPreview(previewCanvas.value);
}
</script>

<template>
  <section class="rounded-xl border border-gold-line bg-white/90 p-3 space-y-2.5 shadow-sm">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2 text-sm font-bold text-ink min-w-0">
        <span class="rounded bg-violet-600 px-2 py-0.5 text-xs text-white font-mono shrink-0">
          #{{ selected + 1 }}
        </span>
        <span class="font-mono truncate">{{ sizeLabel }}</span>
        <span class="text-xs font-normal text-ink-dim shrink-0">{{ roundLabel }}</span>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <span v-if="current?.likely" class="mr-1 text-[11px] font-medium text-emerald-700"
          >较可信</span
        >
        <span v-else class="mr-1 text-[11px] text-ink-dim">待核对</span>
        <button
          type="button"
          class="w-6 h-6 rounded border border-gold-line bg-white text-sm leading-none disabled:opacity-40"
          :disabled="!canNav"
          aria-label="上一个候选"
          @click="store.stepCandidate(-1)"
        >
          ‹
        </button>
        <button
          type="button"
          class="w-6 h-6 rounded border border-gold-line bg-white text-sm leading-none disabled:opacity-40"
          :disabled="!canNav"
          aria-label="下一个候选"
          @click="store.stepCandidate(1)"
        >
          ›
        </button>
      </div>
    </div>

    <div
      ref="scrollBox"
      class="relative rounded-lg bg-slate-200/60 border border-gold-line/60 flex justify-center overflow-auto select-none"
      :class="[
        actualSize ? 'items-start' : 'items-center',
        actualSize && preview ? 'cursor-grab active:cursor-grabbing' : '',
      ]"
      :style="{ maxHeight: 'var(--detail-img-max-h, 50vh)' }"
      @pointerdown="onPanStart"
      @pointermove="onPanMove"
      @pointerup="onPanEnd"
      @pointercancel="onPanEnd"
    >
      <canvas
        v-show="preview"
        ref="previewCanvas"
        class="object-contain block transition-opacity"
        :class="[previewBusy ? 'opacity-60' : 'opacity-100', actualSize ? '' : 'max-w-full']"
        :style="canvasStyle"
      ></canvas>
      <span v-if="!preview" class="text-xs text-ink-dim py-12">正在生成大图…</span>
      <span
        v-if="previewBusy && preview"
        class="absolute bottom-2 right-2 rounded bg-slate-900/75 px-2 py-0.5 text-[11px] text-white"
      >
        更新中…
      </span>
    </div>

    <div
      class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-dim tabular-nums"
    >
      <span>
        色差降 {{ Math.round((1 - (current?.ratio || 0)) * 100) }}% · 覆盖
        {{ Math.round((current?.coverage || 0) * 100) }}%
      </span>
      <div class="flex items-center gap-1.5">
        <button
          v-if="preview"
          type="button"
          class="px-1.5 py-0.5 rounded border text-[11px]"
          :class="
            actualSize
              ? 'border-violet-400 bg-violet-50 text-violet-700'
              : 'border-gold-line text-ink-dim hover:text-ink'
          "
          :title="actualSize ? '拖动图片平移查看像素细节' : '按原始像素尺寸显示，可拖动查看细节'"
          @click="actualSize = !actualSize"
        >
          {{ actualSize ? "拖动查看中 · 点我适应" : "1:1 像素" }}
        </button>
        <span v-if="pad && hasMissing"
          >补白 左{{ pad.left }}
          上{{ pad.top }}
          右{{ pad.right }}
          下{{ pad.bottom }}</span
        >
      </div>
    </div>

    <div
      v-if="hasMissing"
      class="inline-flex w-full rounded-lg border border-gold-line bg-slate-100 p-0.5 text-xs"
    >
      <button
        type="button"
        class="flex-1 rounded-md py-1 transition-colors"
        :class="!repaired ? 'bg-white shadow-sm text-violet-700 font-medium' : 'text-ink-dim'"
        :disabled="previewBusy"
        @click="store.setRepairMode(false)"
      >
        白色补点
      </button>
      <button
        type="button"
        class="flex-1 rounded-md py-1 transition-colors"
        :class="repaired ? 'bg-white shadow-sm text-violet-700 font-medium' : 'text-ink-dim'"
        :disabled="previewBusy"
        @click="store.setRepairMode(true)"
      >
        插值填补
      </button>
    </div>

    <div class="rounded-lg border border-violet-200 bg-violet-50/70 p-2.5 space-y-2 text-xs">
      <div class="flex items-center justify-between gap-2">
        <span class="font-medium text-ink">针对此方向精修</span>
        <button
          v-if="canGoBack"
          type="button"
          class="text-[11px] text-violet-700 hover:underline disabled:opacity-40"
          :disabled="busy"
          @click="store.goBackBatch"
        >
          ← 返回上一批
        </button>
      </div>
      <div
        class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-ink-dim"
      >
        <label class="flex items-center gap-1.5">
          四边各加减 ±
          <input
            v-model.number="refineSpan"
            type="number"
            min="0"
            max="24"
            :disabled="busy"
            class="w-14 px-1 py-0.5 border border-gold-line rounded bg-white text-ink text-center"
          >
          px
        </label>
        <span class="shrink-0 text-ink">锁定轮次：{{ roundLabel }}</span>
      </div>
      <button
        type="button"
        class="w-full py-1.5 rounded-lg bg-violet-600 text-white font-medium hover:bg-violet-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
        :disabled="busy"
        @click="store.refineSelected"
      >
        <Loader2 v-if="refineBusy" class="w-3.5 h-3.5 animate-spin" />
        {{ refineBusy ? "四边遍历精修中…" : "按此方向精修（四边遍历加像素）" }}
      </button>
      <p class="text-[10px] leading-snug text-ink-dim">
        只跑上方确认的轮次；回到原始乱图四边逐像素遍历找实际大小，只补缺像素、不涂白已有像素。
      </p>
    </div>

    <div class="flex items-center gap-2">
      <button
        type="button"
        class="flex-1 py-1.5 rounded-lg border border-gold-line text-xs bg-white hover:bg-slate-50 text-ink disabled:opacity-50"
        :disabled="!preview"
        @click="download"
      >
        下载 PNG
      </button>
      <button
        type="button"
        class="flex-[1.4] py-1.5 rounded-lg bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 disabled:opacity-50"
        :disabled="!preview || busy"
        @click="store.apply"
      >
        应用到大图
      </button>
    </div>
  </section>
</template>
