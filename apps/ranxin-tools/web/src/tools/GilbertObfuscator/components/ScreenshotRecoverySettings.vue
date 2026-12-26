<script setup lang="ts">
import { Loader2, ScanSearch } from "@lucide/vue";
import { computed } from "vue";
import type { useScreenshotSearch } from "../composables/useScreenshotSearch";
import type { Region } from "../screenshotRecovery";
import ScreenshotRegionPicker from "./ScreenshotRegionPicker.vue";

const props = defineProps<{
  store: ReturnType<typeof useScreenshotSearch>;
  source: ImageData;
  region: Region;
}>();
const emit = defineEmits<{
  "update:region": [region: Region];
  start: [];
}>();
const {
  useScale,
  useCrop,
  manualTarget,
  targetWidth,
  targetHeight,
  fixedPadding,
  maxPadding,
  margin,
  rounds,
  padding,
  busy,
} = props.store;

const fieldCls = "w-full px-2 py-1 border border-gold-line rounded bg-white/85 text-ink text-xs";
const compactFieldCls =
  "w-16 shrink-0 px-1.5 py-1 border border-gold-line rounded bg-white/85 text-ink text-xs text-center";
const labelCls = "text-xs text-ink-dim";
const numAttrs = (min: number, max: number, compact = false) =>
  computed(() => ({
    type: "number" as const,
    min,
    max,
    step: 1,
    disabled: busy.value,
    class: compact ? compactFieldCls : fieldCls,
  }));
const sizeAttrs = numAttrs(2, 6000),
  padAttrs = numAttrs(0, 512),
  maxPadAttrs = numAttrs(0, 64, true),
  marginAttrs = numAttrs(0, 24, true),
  roundAttrs = numAttrs(1, 50, true);

const targetDims = [
  { label: "原始宽", model: targetWidth },
  { label: "原始高", model: targetHeight },
];
const edges = ["left", "top", "right", "bottom"] as const;
const edgeLabels: Record<(typeof edges)[number], string> = {
  left: "左",
  top: "上",
  right: "右",
  bottom: "下",
};
const trackCls = (on: boolean) =>
  `relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${on ? "bg-violet-600" : "bg-slate-300"}`;
const thumbCls = (on: boolean) =>
  `inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${on ? "translate-x-4" : "translate-x-0.5"}`;

function onEdgeInput(key: (typeof edges)[number], event: Event) {
  const v = Number((event.target as HTMLInputElement).value);
  if (Number.isFinite(v))
    padding.value = { ...padding.value, [key]: Math.max(0, Math.min(512, Math.round(v))) };
}
function onRegion(region: Region) {
  emit("update:region", region);
}
</script>

<template>
  <div class="grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-3 items-stretch">
    <div class="rounded-xl border border-gold-line bg-white/60 p-2.5">
      <ScreenshotRegionPicker
        :source="source"
        :region="region"
        :active="busy"
        @update:region="onRegion"
      />
    </div>

    <div class="flex flex-col justify-between gap-2.5 text-sm text-ink">
      <div class="grid sm:grid-cols-2 gap-2.5 items-start">
        <div class="rounded-xl border border-gold-line bg-white/65 p-3 space-y-2">
          <label class="flex items-center justify-between gap-2 cursor-pointer">
            <span class="font-medium text-xs sm:text-sm">缩放还原</span>
            <input v-model="useScale" type="checkbox" class="sr-only" :disabled="busy">
            <span :class="trackCls(useScale)"><span :class="thumbCls(useScale)"></span></span>
          </label>
          <p class="text-[11px] text-ink-dim">自动识别缩放并逆采样，可与缺边同时开。</p>
          <label class="flex items-center gap-2 text-xs text-ink-dim">
            <input v-model="manualTarget" type="checkbox" :disabled="busy">
            指定原始宽高（选填）
          </label>
          <div v-if="manualTarget" class="grid grid-cols-2 gap-2">
            <label v-for="d in targetDims" :key="d.label" :class="labelCls">
              {{ d.label }}
              <input v-model.number="d.model.value" v-bind="sizeAttrs">
            </label>
          </div>
        </div>

        <div class="rounded-xl border border-gold-line bg-white/65 p-3 space-y-2">
          <label class="flex items-center justify-between gap-2 cursor-pointer">
            <span class="font-medium text-xs sm:text-sm">缺边补偿（补白点）</span>
            <input v-model="useCrop" type="checkbox" class="sr-only" :disabled="busy">
            <span :class="trackCls(useCrop)"><span :class="thumbCls(useCrop)"></span></span>
          </label>
          <template v-if="useCrop">
            <label class="flex items-center gap-2 text-xs text-ink-dim">
              <input v-model="fixedPadding" type="checkbox" :disabled="busy">
              固定四边缺失像素（大缺边推荐）
            </label>
            <div v-if="fixedPadding" class="grid grid-cols-4 gap-1.5">
              <label v-for="e in edges" :key="e" :class="labelCls">
                {{ edgeLabels[e] }}
                <input :value="padding[e]" v-bind="padAttrs" @input="onEdgeInput(e, $event)">
              </label>
            </div>
            <label v-else class="flex items-center gap-2 text-xs text-ink-dim">
              <span class="shrink-0">每轴最多缺失</span>
              <input v-model.number="maxPadding" v-bind="maxPadAttrs">
              <span class="shrink-0">px</span>
            </label>
            <p class="text-[11px] text-ink-dim">自动建议 16px 内；缺失处默认补不透明白色。</p>
          </template>
          <p v-else class="text-[11px] text-ink-dim">已关闭缺边补偿，按框选范围直接还原。</p>
        </div>
      </div>

      <div class="rounded-xl border border-gold-line bg-white/70 px-3 py-2.5 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div class="flex flex-wrap items-center gap-4 text-xs text-ink-dim">
            <label class="flex items-center gap-2">
              <span class="shrink-0">边缘容差</span>
              <input v-model.number="margin" v-bind="marginAttrs">
              <span>px</span>
            </label>
            <label class="flex items-center gap-2">
              <span class="shrink-0">搜寻轮数</span>
              <input v-model.number="rounds" v-bind="roundAttrs">
            </label>
            <span class="text-[11px] text-ink-dim/90">容差允许框多/框少几像素</span>
          </div>
          <div class="flex items-center gap-2">
            <button
              v-if="busy"
              type="button"
              class="px-3 py-2 rounded-lg border border-gold-line bg-white text-xs text-ink hover:bg-slate-50"
              @click="store.stop(false)"
            >
              停止
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-bold bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50 transition-colors"
              :disabled="busy"
              @click="emit('start')"
            >
              <Loader2 v-if="busy" class="w-4 h-4 animate-spin" />
              <ScanSearch v-else class="w-4 h-4" />
              {{ busy ? "搜寻中…" : "开始截图搜寻" }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
