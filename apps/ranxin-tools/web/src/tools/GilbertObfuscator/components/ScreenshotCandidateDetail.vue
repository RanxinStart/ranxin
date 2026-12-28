<script setup lang="ts">
import {
  ArrowLeftRight,
  ChartNoAxesCombined,
  LockKeyhole,
  Maximize,
  ScanLine,
  SlidersHorizontal,
  Undo2,
} from "@lucide/vue";
import { computed } from "vue";
import type { useScreenshotSearch } from "@/tools/GilbertObfuscator/composables/useScreenshotSearch";
import {
  candidateRankingScore,
  ratioRadius,
  ratioSteps,
} from "@/tools/GilbertObfuscator/screenshotRecovery";
import ScreenshotRefinePresets from "./ScreenshotRefinePresets.vue";

const props = defineProps<{ store: ReturnType<typeof useScreenshotSearch> }>();
const emit = defineEmits<{ configure: [] }>();
const {
  selected,
  visiblePosition,
  candidates,
  busy,
  refineMode,
  adjustEdges,
  refineRange,
  refineSpan,
  canGoBack,
  canCompareDirection,
  canChooseDirection,
  directionHint,
  directionError,
} = props.store;
const modes = [
  { id: "ratio", label: "等比递增", icon: LockKeyhole },
  { id: "edges", label: "仅调四边", icon: Maximize },
  { id: "comparison", label: "按对比方向", icon: ArrowLeftRight },
] as const;
const current = computed(() => candidates.value[selected.value]);
const requestedSteps = computed(() => {
  const { start, end, step } = refineRange.value;
  return step > 0
    ? Math.max(
        0,
        Math.floor((Math.round(end * 100) - Math.round(start * 100)) / Math.round(step * 100)) + 1,
      )
    : 0;
});
const rangeFields = [
  { key: "start", label: "起点", min: 0.01 },
  { key: "end", label: "终点", min: 0.01 },
  { key: "step", label: "步长", min: 0.01 },
] as const;
const baseSize = computed(() => {
  const { sizes } = current.value.plan;
  return sizes[sizes.length - 1];
});
const sequence = computed(() => ratioSteps(baseSize.value, refineRange.value));
const firstStep = computed(() => sequence.value.steps[0]);
const lastStep = computed(() => sequence.value.steps[sequence.value.steps.length - 1]);
const aspect = computed(() => {
  const { width, height } = baseSize.value;
  let a = width,
    b = height;
  while (b) [a, b] = [b, a % b];
  return `${width / a}∶${height / a}`;
});
const round = computed(() => current.value.plan.round);
const rankingScore = computed(() => {
  const score = candidateRankingScore(current.value);
  return Number.isFinite(score) ? score.toFixed(4) : "—";
});
const difference = computed(() => {
  const { ratio } = current.value;
  if (!Number.isFinite(ratio)) return "—";
  const delta = (ratio - 1) * 100;
  return `${delta > 0 ? "+" : ""}${delta.toFixed(1)}%`;
});
const scoreRows = computed(() => {
  const { score, baseline } = current.value;
  const scale = Math.max(score, baseline, 0.0001);
  return [
    {
      label: "输入色差",
      value: baseline.toFixed(2),
      width: (100 * baseline) / scale,
      color: "var(--g-muted)",
    },
    {
      label: "还原色差",
      value: score.toFixed(2),
      width: (100 * score) / scale,
      color: "var(--g-accent)",
    },
  ];
});
function setSpan() {
  refineSpan.value = Math.min(24, Math.max(0, Math.round(refineSpan.value || 0)));
}
</script>
<template>
  <header
    class="flex min-h-13 flex-wrap items-center justify-between gap-2 border-b border-[var(--g-line)] px-3 py-2"
  >
    <h3 class="flex items-center gap-2 text-sm font-semibold">
      <ChartNoAxesCombined class="size-4 text-[var(--g-accent)]" />候选分析
    </h3>
    <button type="button" class="g-btn" :disabled="busy" @click="emit('configure')">
      <SlidersHorizontal />调整参数
    </button>
  </header>
  <div v-if="current" class="flex flex-1 flex-col text-[13px]">
    <div class="g-candidate-sections">
      <section class="space-y-3 p-3 tabular-nums">
        <div class="flex items-center justify-between gap-2">
          <strong class="font-medium">
            {{ current.globalRank ? `总榜 #${current.globalRank}` : `候选 ${visiblePosition + 1}` }}
            · {{ round < 0 ? "反向" : "正向" }} {{ Math.abs(round) }} 轮
            <span v-if="current.dimensionFactor" class="text-[var(--g-accent)]">
              · {{ current.dimensionFactor }}×</span
            >
          </strong>
          <span :class="current.likely ? 'text-[var(--g-good)]' : 'text-[var(--g-muted)]'">
            {{ current.likely ? "较可信" : "待核对" }}
          </span>
        </div>
        <div
          class="flex items-baseline justify-between gap-2 rounded-md bg-[var(--g-soft)] px-3 py-2"
        >
          <span class="text-xs text-[var(--g-muted)]">综合评分 · 越低越好</span>
          <strong class="font-mono text-[var(--g-accent)]">{{ rankingScore }}</strong>
        </div>
        <dl class="flex divide-x divide-[var(--g-line)] rounded-md bg-[var(--g-soft)] py-2">
          <div class="flex-1 px-3">
            <dt class="text-xs text-[var(--g-muted)]">色差变化</dt>
            <dd
              class="mt-0.5 font-mono text-lg"
              :class="current.ratio < 1 ? 'text-[var(--g-good)]' : ''"
            >
              {{ difference }}
            </dd>
          </div>
          <div class="flex-1 px-3">
            <dt class="text-xs text-[var(--g-muted)]">覆盖率</dt>
            <dd class="mt-0.5 font-mono text-lg">{{ (current.coverage * 100).toFixed(1) }}%</dd>
          </div>
        </dl>
        <p class="text-[11px] text-[var(--g-muted)]">
          排名使用相对色差、覆盖率；等比精修另计采样回投代价，原始色差不是排名分数。
        </p>
        <div class="space-y-2">
          <div v-for="row in scoreRows" :key="row.label" class="flex items-center gap-2 text-xs">
            <span class="text-[var(--g-muted)]">{{ row.label }}</span>
            <span class="h-1.5 flex-1 overflow-hidden rounded-sm bg-[var(--g-soft)]">
              <span
                class="block h-full rounded-sm"
                :style="{ width: `${row.width}%`, background: row.color }"
              ></span>
            </span>
            <span class="min-w-12 text-right font-mono">{{ row.value }}</span>
          </div>
        </div>
      </section>
      <section class="space-y-2.5 p-3">
        <div class="flex flex-wrap items-center justify-between gap-1">
          <span class="font-medium">定向精修</span>
          <button
            type="button"
            class="g-btn"
            :disabled="busy || !canGoBack"
            @click="store.goBackBatch"
          >
            <Undo2 />返回上批
          </button>
        </div>
        <fieldset aria-label="精修方式" class="flex gap-1 rounded-md bg-[var(--g-soft)] p-1">
          <button
            v-for="mode in modes"
            :key="mode.id"
            type="button"
            class="flex flex-1 flex-wrap items-center justify-center gap-1 rounded-sm py-2 text-xs font-medium disabled:opacity-60"
            :class="
              refineMode === mode.id
                ? 'bg-[var(--g-surface)] text-[var(--g-accent)] shadow-sm'
                : 'text-[var(--g-muted)]'
            "
            :aria-pressed="refineMode === mode.id"
            :disabled="busy || (mode.id === 'comparison' && !canChooseDirection)"
            :title="mode.id === 'comparison' ? directionHint || directionError : undefined"
            @click="mode.id === 'comparison' ? store.chooseDirectionMode() : (refineMode = mode.id)"
          >
            <component :is="mode.icon" class="size-3.5" />{{ mode.label }}
          </button>
        </fieldset>
        <div v-if="refineMode === 'ratio'" class="space-y-2 text-xs text-[var(--g-muted)]">
          <ScreenshotRefinePresets v-model="refineRange" :busy="busy" />
          <div class="flex flex-wrap justify-between gap-1 tabular-nums">
            <span>基准 1× · {{ baseSize.width }}×{{ baseSize.height }}</span>
            <span class="font-medium text-[var(--g-accent)]">宽高比 {{ aspect }}</span>
          </div>
          <div class="flex gap-2">
            <label v-for="field in rangeFields" :key="field.key" class="min-w-0 flex-1 space-y-1">
              <span class="block">{{ field.label }} ×</span>
              <input
                v-model.number="refineRange[field.key]"
                class="g-field w-full min-w-0"
                type="number"
                :min="field.min"
                step="0.01"
                :disabled="busy"
              >
            </label>
          </div>
          <p v-if="sequence.error" role="alert" class="text-[var(--g-warn)]">
            {{ sequence.error }}
          </p>
          <div
            v-else-if="firstStep && lastStep"
            class="space-y-1 rounded-md bg-[var(--g-soft)] p-2 leading-5 tabular-nums"
          >
            <div class="flex justify-between">
              <span>最小尺寸 · {{ firstStep.factor }}×</span
              ><strong>{{ firstStep.width }}×{{ firstStep.height }}</strong>
            </div>
            <div class="flex justify-between">
              <span>最大尺寸 · {{ lastStep.factor }}×</span
              ><strong>{{ lastStep.width }}×{{ lastStep.height }}</strong>
            </div>
            <span
              >计划 {{ requestedSteps }} 档 · 有效
              {{ sequence.steps.length }} 档，尺寸按微调前计算。</span
            >
            <span v-if="sequence.steps.length < requestedSteps" class="text-[var(--g-warn)]"
              >相同整数尺寸自动去重；超限或过小尺寸跳过。</span
            >
          </div>
          <label class="flex items-center gap-2 font-medium">
            <input
              v-model="adjustEdges"
              type="checkbox"
              :disabled="busy"
              class="accent-[var(--g-accent)]"
            >
            放大时自动微调四边
          </label>
          <p v-if="adjustEdges && lastStep" class="leading-5">
            1× 及以下只按比例缩放。放大时每边按倍率向上取整，最大 ±{{
              ratioRadius(lastStep.factor)
            }} px。
          </p>
        </div>
        <p v-else-if="refineMode === 'comparison'" class="text-xs leading-5 text-[var(--g-muted)]">
          假定两图方向一致，按已知几何差双向搜索；不代表自动识别真实原始宽高。
          <span v-if="directionError" class="block text-(--g-warn)">{{ directionError }}</span>
        </p>
        <p v-else class="text-xs leading-5 text-[var(--g-muted)]">
          画面有错位或缺边时，固定当前倍率，逐像素微调位置和宽高。
        </p>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <label
            v-if="refineMode !== 'ratio'"
            class="flex items-center gap-1.5 text-xs text-[var(--g-muted)]"
          >
            {{ refineMode === "comparison" ? "沿轴" : "四边" }} ±
            <input
              v-model.number="refineSpan"
              class="g-field !w-16"
              type="number"
              min="0"
              max="24"
              :disabled="busy"
              @change="setSpan"
            >
            px
          </label>
          <button
            type="button"
            class="g-btn"
            :class="{ 'flex-1': refineMode === 'ratio' }"
            :disabled="
              busy ||
              (refineMode !== 'ratio' && !refineSpan) ||
              (refineMode === 'comparison' && !canCompareDirection) ||
              (refineMode === 'ratio' && !!sequence.error)
            "
            @click="store.refineSelected"
          >
            <ScanLine />开始精修
          </button>
        </div>
      </section>
    </div>
  </div>
  <p v-else class="p-4 text-sm text-(--g-muted)">
    暂无可分析的候选，完成搜寻后显示评分和精修操作。
  </p>
</template>
