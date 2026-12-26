<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { Candidate, Frame } from "../screenshotRecovery";

const props = defineProps<{
  candidate: Candidate;
  image: Frame | null;
  index: number;
  selected: boolean;
  disabled: boolean;
}>();
const emit = defineEmits<{ select: [] }>();

const canvasRef = ref<HTMLCanvasElement | null>(null);
watch(
  () => props.image,
  async (img) => {
    await nextTick();
    const canvas = canvasRef.value;
    if (!canvas || !img) return;
    canvas.width = img.width;
    canvas.height = img.height;
    canvas.getContext("2d")?.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  },
  { immediate: true },
);

const sizeText = computed(() => {
  const s = props.candidate.plan.sizes[props.candidate.plan.sizes.length - 1];
  return s ? `${s.width}×${s.height}` : "";
});
const roundText = computed(() => {
  const r = props.candidate.plan.round;
  return `${r < 0 ? "反" : "正"}${Math.abs(r)}轮`;
});
const padShort = computed(() => {
  const p = props.candidate.plan.padding;
  if (!p) return "";
  const sum = p.left + p.top + p.right + p.bottom;
  return sum > 0 ? `补白 ${p.left}·${p.top}·${p.right}·${p.bottom}` : "无缺边";
});
</script>

<template>
  <button
    type="button"
    class="group block text-left rounded-lg border p-2 text-xs text-ink transition-all focus-visible:outline-2 focus-visible:outline-violet-500 disabled:opacity-60 disabled:cursor-not-allowed"
    :class="
      selected
        ? 'border-violet-500 bg-violet-50/80 ring-2 ring-violet-400/50 shadow-sm'
        : 'border-gold-line bg-white/70 hover:border-violet-300 hover:bg-white'
    "
    :disabled="disabled"
    :aria-pressed="selected"
    @click="emit('select')"
  >
    <div
      class="relative h-28 sm:h-32 w-full rounded-md bg-slate-200/60 overflow-hidden flex items-center justify-center"
    >
      <canvas
        v-show="image"
        ref="canvasRef"
        class="max-h-full max-w-full object-contain transition-transform duration-200 group-hover:scale-[1.02]"
      ></canvas>
      <span v-if="!image" class="text-[11px] text-ink-dim">出图中…</span>
      <span
        class="absolute left-1 top-1 rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-mono text-white"
      >
        #{{ index + 1 }}
      </span>
      <span
        v-if="candidate.likely"
        class="absolute right-1 top-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-medium text-white"
      >
        较可信
      </span>
    </div>
    <div class="mt-1.5 flex items-center justify-between gap-1 font-medium text-[11px]">
      <span class="font-mono truncate">{{ sizeText }}</span>
      <span class="text-ink-dim shrink-0">{{ roundText }}</span>
    </div>
    <div class="mt-0.5 text-[10px] text-ink-dim tabular-nums">
      色差降 {{ Math.round((1 - candidate.ratio) * 100) }}% · 覆盖
      {{ Math.round(candidate.coverage * 100) }}%
    </div>
    <div v-if="padShort" class="mt-0.5 text-[10px] text-ink-dim/90 truncate">{{ padShort }}</div>
  </button>
</template>
