<script setup lang="ts">
import { Maximize2, Minimize2, ScanSearch, X } from "@lucide/vue";
import { onKeyStroke } from "@vueuse/core";
import { computed, onScopeDispose, ref, watch } from "vue";
import { useScreenshotSearch } from "../composables/useScreenshotSearch";
import type { Region } from "../screenshotRecovery";
import ScreenshotCandidateCard from "./ScreenshotCandidateCard.vue";
import ScreenshotCandidateDetail from "./ScreenshotCandidateDetail.vue";
import ScreenshotRecoverySettings from "./ScreenshotRecoverySettings.vue";

const props = defineProps<{ source: ImageData }>();
const emit = defineEmits<{ close: []; apply: [ImageData] }>();

const region = ref<Region>({ x: 0, y: 0, width: props.source.width, height: props.source.height });
const store = useScreenshotSearch(props.source, region, (img) => emit("apply", img));
const { busy, progress, stage, detail, error, candidates, thumbs, selected, dirty } = store;

const inlineSettingsOpen = ref(true);
const overlaySettingsOpen = ref(false);
const immersive = ref(false);
const savedBodyOverflow = document.body.style.overflow;

watch(immersive, (on) => {
  document.body.style.overflow = on ? "hidden" : savedBodyOverflow;
  if (on) overlaySettingsOpen.value = false;
});
onScopeDispose(() => {
  document.body.style.overflow = savedBodyOverflow;
});

const summaryText = computed(() => {
  const parts = [
    `${region.value.width}×${region.value.height}`,
    `缩放${store.useScale.value ? "开" : "关"}`,
    `缺边${store.useCrop.value ? "开" : "关"}`,
    `容差${store.margin.value}px`,
  ];
  if (store.manualTarget.value)
    parts.push(`目标 ${store.targetWidth.value}×${store.targetHeight.value}`);
  return parts.join(" · ");
});
const settingsOpen = computed(() =>
  immersive.value ? overlaySettingsOpen.value : inlineSettingsOpen.value,
);
const showSettings = computed(() => settingsOpen.value || !candidates.value.length);
const settingsOverlay = computed(
  () => immersive.value && candidates.value.length > 0 && settingsOpen.value,
);

function toggleSettings() {
  if (immersive.value) overlaySettingsOpen.value = !overlaySettingsOpen.value;
  else inlineSettingsOpen.value = !inlineSettingsOpen.value;
}
function startSearch() {
  inlineSettingsOpen.value = false;
  overlaySettingsOpen.value = false;
  store.start(region.value);
}
const pick = (i: number) => store.requestPreview(i, store.repaired.value);

watch(
  () => props.source,
  () => emit("close"),
);
onKeyStroke("Escape", () => {
  if (!immersive.value) return;
  if (overlaySettingsOpen.value) overlaySettingsOpen.value = false;
  else immersive.value = false;
});
onKeyStroke(["ArrowLeft", "ArrowRight"], (event) => {
  if (!candidates.value.length || event.metaKey || event.ctrlKey || event.altKey) return;
  const tag = (event.target as HTMLElement | null)?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  event.preventDefault();
  store.stepCandidate(event.key === "ArrowLeft" ? -1 : 1);
});

const chipBtn =
  "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gold-line bg-white/85 text-xs text-ink hover:border-violet-400 disabled:opacity-50";
const iconBtn =
  "p-1.5 rounded-lg text-ink-dim hover:text-ink hover:bg-slate-200/50 transition-colors";
</script>

<template>
  <Teleport to="body" :disabled="!immersive">
    <section
      :class="[
        'flex flex-col',
        immersive
          ? 'fixed inset-0 z-[100] h-screen w-screen overflow-hidden p-3 gap-2'
          : 'glass-card !hover:translate-y-0 relative p-3.5 space-y-3',
      ]"
      :style="
        immersive
          ? {
              background: 'var(--color-paper)',
              '--detail-img-max-h': 'max(200px, calc(100dvh - 405px))',
            }
          : undefined
      "
    >
      <header class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-3 min-w-0 flex-wrap">
          <h3 class="text-ink font-bold flex items-center gap-2 text-sm shrink-0">
            <ScanSearch class="w-4 h-4 text-violet-600" />
            截图搜寻
          </h3>
          <p v-if="!candidates.length && !immersive" class="text-xs text-ink-dim hidden xl:block">
            只还原像素排列，缺失默认补白；框多框少几像素都能自动微调。
          </p>
          <span v-if="candidates.length" class="text-xs text-ink-dim tabular-nums truncate">
            {{ summaryText }}
            · 候选 {{ candidates.length }} 项
          </span>
          <span
            v-if="immersive && (stage || busy)"
            class="text-xs text-ink-dim truncate max-w-[38vw]"
          >
            · {{ stage }}<template v-if="busy">（{{ Math.floor(progress) }}%）</template>
          </span>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button v-if="candidates.length" type="button" :class="chipBtn" @click="toggleSettings">
            {{ settingsOpen ? "收起参数" : "参数设置" }}
          </button>
          <button
            v-if="candidates.length && (!immersive || !settingsOpen)"
            type="button"
            :class="chipBtn"
            :disabled="busy"
            @click="startSearch"
          >
            {{ busy ? "任务中…" : immersive ? "重搜" : "重新搜寻" }}
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-medium transition-colors"
            :class="
              immersive
                ? 'border-violet-300 bg-violet-50 text-violet-700 hover:bg-violet-100'
                : 'border-violet-300 bg-white text-violet-700 hover:bg-violet-50'
            "
            :title="immersive ? '退出全屏工作台（Esc）' : '铺满整块屏幕对比候选（Esc 退出）'"
            @click="immersive = !immersive"
          >
            <Minimize2 v-if="immersive" class="w-3.5 h-3.5" />
            <Maximize2 v-else class="w-3.5 h-3.5" />
            {{ immersive ? "退出全屏 Esc" : "全屏工作台" }}
          </button>
          <button type="button" :class="iconBtn" aria-label="关闭截图搜寻" @click="emit('close')">
            <X class="w-4 h-4" />
          </button>
        </div>
      </header>

      <progress
        v-if="immersive && busy"
        aria-label="任务进度"
        class="block w-full h-1 accent-violet-600 shrink-0"
        :value="progress"
        max="100"
      />

      <div
        v-if="!immersive && (busy || (stage && !candidates.length))"
        class="rounded-lg border border-gold-line/70 bg-white/70 px-3 py-1.5 space-y-1 text-xs"
      >
        <div class="flex items-center justify-between gap-3">
          <span class="text-ink font-medium truncate" role="status">{{ stage }}</span>
          <span v-if="busy" class="tabular-nums text-ink-dim shrink-0"
            >{{ Math.floor(progress) }}%</span
          >
        </div>
        <progress
          v-if="busy"
          aria-label="搜寻进度"
          class="block w-full h-1 accent-violet-600"
          :value="progress"
          max="100"
        />
        <p v-if="busy && detail" class="text-[11px] text-ink-dim tabular-nums truncate">
          {{ detail }}
        </p>
      </div>
      <p v-if="error" class="text-xs text-red-600 px-1 shrink-0" role="alert">{{ error }}</p>

      <div
        v-if="dirty && candidates.length && (immersive || !settingsOpen)"
        class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-xs text-amber-900 shrink-0"
      >
        <span>参数或框选已改动，当前显示上一批候选，可继续对比或定向精修。</span>
        <button
          type="button"
          class="font-medium text-violet-700 hover:underline disabled:opacity-50"
          :disabled="busy"
          @click="startSearch"
        >
          按新参数重新搜寻
        </button>
      </div>

      <div
        v-if="showSettings"
        :class="
          settingsOverlay
            ? 'absolute left-3 top-14 z-20 max-h-[calc(100%-4rem)] w-[min(1120px,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-gold-line bg-[#faf7f0] p-3 shadow-2xl'
            : immersive && !candidates.length
              ? 'flex-1 min-h-0 overflow-y-auto space-y-2'
              : ''
        "
      >
        <ScreenshotRecoverySettings
          v-model:region="region"
          :store="store"
          :source="source"
          @start="startSearch"
        />
      </div>

      <div
        v-if="candidates.length"
        class="workspace-grid"
        :class="immersive ? 'immersive flex-1' : ''"
      >
        <div
          class="wall-pane order-2 lg:order-1 min-w-0 space-y-1.5"
          :class="immersive ? 'lg:h-full lg:overflow-y-auto lg:pr-1.5' : ''"
        >
          <p class="text-[11px] text-ink-dim px-0.5">
            候选 {{ candidates.length }} 项 · 点卡片切换大图，← → 快速翻阅
          </p>
          <div class="card-grid">
            <ScreenshotCandidateCard
              v-for="(c, index) in candidates"
              :key="index"
              :candidate="c"
              :image="thumbs[index]"
              :index="index"
              :selected="selected === index"
              :disabled="busy"
              @select="pick(index)"
            />
          </div>
        </div>
        <div
          class="detail-pane order-1 lg:order-2 min-w-0"
          :class="immersive ? 'lg:h-full lg:overflow-y-auto' : 'lg:sticky lg:top-3'"
        >
          <ScreenshotCandidateDetail :store="store" />
        </div>
      </div>
    </section>
  </Teleport>
</template>

<style scoped>
.card-grid {
  display: grid;
  gap: 0.5rem;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, clamp(158px, 12vw, 205px)), 1fr));
}
.workspace-grid {
  display: grid;
  gap: 0.75rem;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
}
@media (min-width: 1024px) {
  .workspace-grid {
    grid-template-columns: minmax(0, 1fr) clamp(340px, 26vw, 620px);
  }
  .workspace-grid.immersive {
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }
}
@media (max-width: 1023.9px) {
  .workspace-grid.immersive {
    overflow-y: auto;
    min-height: 0;
  }
}
</style>
