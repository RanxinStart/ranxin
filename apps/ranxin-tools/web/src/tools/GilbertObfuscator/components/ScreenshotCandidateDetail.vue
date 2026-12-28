<script setup lang="ts">
import {
  ChartNoAxesCombined,
  Check,
  Download,
  Maximize,
  Scaling,
  ScanLine,
  SlidersHorizontal,
  Undo2,
} from "@lucide/vue";
import { computed } from "vue";
import type { useScreenshotSearch } from "@/tools/GilbertObfuscator/composables/useScreenshotSearch";

const props = defineProps<{ store: ReturnType<typeof useScreenshotSearch> }>();
const emit = defineEmits<{ configure: []; download: [] }>();
const {
  preview,
  previewBusy,
  repaired,
  selected,
  candidates,
  busy,
  refineMode,
  refineSpan,
  canGoBack,
  dirty,
} = props.store;
const modes = [
  { id: "scale", label: "倍率优先", icon: Scaling },
  { id: "edges", label: "仅调四边", icon: Maximize },
] as const;
const current = computed(() => candidates.value[selected.value]);
const round = computed(() => current.value.plan.round);
const pad = computed(() => current.value.plan.padding);
const hasMissing = computed(() => {
  const p = pad.value;
  return p && p.left + p.right + p.top + p.bottom > 0;
});
const unavailable = computed(() => busy.value || previewBusy.value || !preview.value);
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
    <div class="divide-y divide-[var(--g-line)]">
      <section class="space-y-3 p-3 tabular-nums">
        <p v-if="dirty" class="text-xs text-[var(--g-warn)]">参数已改动，当前仍为上一批候选。</p>
        <div class="flex items-center justify-between gap-2">
          <strong class="font-medium">
            #{{ selected + 1 }} · {{ round < 0 ? "反向" : "正向" }} {{ Math.abs(round) }} 轮
          </strong>
          <span :class="current.likely ? 'text-[var(--g-good)]' : 'text-[var(--g-muted)]'">
            {{ current.likely ? "较可信" : "待核对" }}
          </span>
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

      <section v-if="hasMissing && pad" class="space-y-2 p-3">
        <div class="flex flex-wrap items-center justify-between gap-1">
          <span class="font-medium">缺边填充</span>
          <span class="text-xs text-[var(--g-muted)]"
            >左 {{ pad.left }} · 上 {{ pad.top }} · 右 {{ pad.right }} · 下
            {{ pad.bottom }} px</span
          >
        </div>
        <div class="flex gap-1 rounded-md bg-[var(--g-soft)] p-1">
          <button
            v-for="mode in [false, true]"
            :key="String(mode)"
            type="button"
            class="flex flex-1 items-center justify-center gap-1 rounded-sm py-1.5 disabled:opacity-60"
            :class="
              repaired === mode
                ? 'bg-[var(--g-surface)] text-[var(--g-accent)]'
                : 'text-[var(--g-muted)]'
            "
            :aria-pressed="repaired === mode"
            :disabled="busy || previewBusy"
            @click="store.setRepairMode(mode)"
          >
            <Check v-if="repaired === mode" class="size-3.5" />{{ mode ? "插值填补" : "白色补点" }}
          </button>
        </div>
      </section>

      <section class="space-y-2.5 p-3">
        <div class="flex flex-wrap items-center justify-between gap-1">
          <span class="font-medium">定向精修</span>
          <button
            type="button"
            v-if="canGoBack"
            class="g-btn"
            :disabled="busy"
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
            class="flex flex-1 items-center justify-center gap-1 rounded-sm py-2 text-xs font-medium disabled:opacity-60"
            :class="
              refineMode === mode.id
                ? 'bg-[var(--g-surface)] text-[var(--g-accent)] shadow-sm'
                : 'text-[var(--g-muted)]'
            "
            :aria-pressed="refineMode === mode.id"
            :disabled="busy"
            @click="refineMode = mode.id"
          >
            <component :is="mode.icon" class="size-3.5" />{{ mode.label }}
          </button>
        </fieldset>
        <p class="text-xs leading-5 text-[var(--g-muted)]">
          <template v-if="refineMode === 'scale'"
            >轮廓正确但模糊时，复核截图缩放和原图尺寸。四边填 0 可只查倍率。</template
          >
          <template v-else>画面有错位或缺边时，固定当前倍率，逐像素微调位置和宽高。</template>
        </p>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <label class="flex items-center gap-1.5 text-xs text-[var(--g-muted)]">
            四边 ±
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
            :disabled="busy || (refineMode === 'edges' && !refineSpan)"
            @click="store.refineSelected"
          >
            <ScanLine />开始精修
          </button>
        </div>
      </section>
    </div>
    <div class="mt-auto flex flex-wrap gap-2 border-t border-[var(--g-line)] p-3">
      <button type="button" class="g-btn flex-1" :disabled="unavailable" @click="emit('download')">
        <Download />下载 PNG
      </button>
      <button
        type="button"
        class="g-btn g-primary flex-1"
        :disabled="unavailable"
        @click="store.apply"
      >
        <Check />应用到大图
      </button>
    </div>
  </div>
</template>
