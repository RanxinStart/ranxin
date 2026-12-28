<script setup lang="ts">
import { ArrowLeft, ArrowRight, Check, Download, Loader2 } from "@lucide/vue";
import { computed, ref } from "vue";
import type { useScreenshotSearch } from "@/tools/GilbertObfuscator/composables/useScreenshotSearch";
import type { Region } from "@/tools/GilbertObfuscator/screenshotRecovery";
import ImageViewport from "./ImageViewport.vue";
import ScreenshotCandidateCard from "./ScreenshotCandidateCard.vue";
import ScreenshotCandidateDetail from "./ScreenshotCandidateDetail.vue";
import ScreenshotPreviewControls from "./ScreenshotPreviewControls.vue";
import ScreenshotRecoverySettings from "./ScreenshotRecoverySettings.vue";
import ScreenshotRegionPicker from "./ScreenshotRegionPicker.vue";

const props = defineProps<{
  store: ReturnType<typeof useScreenshotSearch>;
  source: ImageData;
  region: Region;
  settings: boolean;
}>();
const emit = defineEmits<{
  configure: [];
  start: [];
  back: [];
  "update:region": [Region];
}>();
const {
  busy,
  preview,
  previewBusy,
  candidates,
  visibleIndices,
  visiblePosition,
  expanded,
  hasLevels,
  canSwitch,
  thumbs,
  selected,
  repaired,
  comparisonMode,
  comparisonLabel,
  comparisonImage,
} = props.store;
const viewport = ref<InstanceType<typeof ImageViewport> | null>(null);
const unavailable = computed(
  () => props.settings || busy.value || previewBusy.value || !preview.value,
);
function pick(index: number) {
  props.store.requestPreview(index, repaired.value);
  emit("back");
}
</script>

<template>
  <div class="g-results">
    <section
      class="g-results-preview flex min-h-0 min-w-0 flex-col gap-2 p-3"
      aria-label="候选预览"
    >
      <header class="flex flex-wrap items-center justify-between gap-2">
        <h4 class="m-0 text-sm font-semibold">{{ settings ? "有效图片区域" : "候选预览" }}</h4>
        <div class="flex items-center gap-1 text-xs text-(--g-muted)">
          <span class="mr-1 tabular-nums">
            {{
              visiblePosition >= 0
                ? `候选 ${visiblePosition + 1} / ${visibleIndices.length}`
                : "等待搜寻结果"
            }}
          </span>
          <button
            type="button"
            class="g-btn g-icon"
            aria-label="上一候选"
            :disabled="settings || busy || visibleIndices.length < 2"
            @click="store.stepCandidate(-1)"
          >
            <ArrowLeft />
          </button>
          <button
            type="button"
            class="g-btn g-icon"
            aria-label="下一候选"
            :disabled="settings || busy || visibleIndices.length < 2"
            @click="store.stepCandidate(1)"
          >
            <ArrowRight />
          </button>
        </div>
      </header>
      <div class="g-search-canvas relative min-h-0">
        <ScreenshotRegionPicker
          v-if="settings"
          :region="region"
          :source="source"
          :active="busy"
          class="h-full"
          @update:region="emit('update:region', $event)"
        />
        <ImageViewport
          v-else
          ref="viewport"
          :image="preview"
          :reference="comparisonImage"
          :reference-label="comparisonLabel"
          :comparison-active="comparisonMode"
          :copy-disabled="busy || previewBusy"
          :empty-message="
            busy || previewBusy ? '正在生成候选预览…' : '尚无候选，请调整参数重新搜寻'
          "
          class="g-preview-stage h-full border border-(--g-line)"
        >
          <template #actions>
            <ScreenshotPreviewControls :store="store" />
          </template>
        </ImageViewport>
        <div
          v-if="!settings && previewBusy"
          class="pointer-events-none absolute inset-0 grid place-items-center bg-(--g-bg)/55"
          role="status"
        >
          <Loader2 class="size-7 animate-spin text-(--g-accent)" />
          <span class="sr-only">正在更新预览</span>
        </div>
      </div>
    </section>
    <section class="g-results-candidates min-w-0 bg-(--g-surface) p-3" aria-label="候选列表">
      <header class="mb-2 flex flex-wrap items-center gap-2 text-xs text-(--g-muted)">
        <h4 class="m-0 text-sm font-semibold text-(--g-ink)">候选 · {{ visibleIndices.length }}</h4>
        <fieldset aria-label="候选筛选" class="flex flex-wrap gap-1 rounded-md bg-(--g-soft) p-1">
          <button
            v-for="showMore in [false, true]"
            :key="String(showMore)"
            class="rounded-sm px-2 py-1 font-medium disabled:opacity-60"
            :class="expanded === showMore ? 'bg-(--g-surface) text-(--g-accent) shadow-sm' : ''"
            type="button"
            :aria-pressed="expanded === showMore"
            :disabled="busy || !canSwitch"
            @click="store.setExpanded(showMore)"
          >
            {{ showMore ? (hasLevels ? "每档最佳" : "全部候选") : "评分前 20" }}
          </button>
        </fieldset>
        <span>{{ expanded && hasLevels ? "按倍率排列" : "评分从低到高" }} · ← → 切换</span>
      </header>
      <div class="g-results-scroll flex gap-2 overflow-auto p-1">
        <p v-if="!candidates.length" class="m-auto text-center text-xs text-(--g-muted)">
          {{ busy ? "正在搜寻…" : "暂无候选" }}
        </p>
        <ScreenshotCandidateCard
          v-for="(index, position) in visibleIndices"
          :key="index"
          :candidate="candidates[index]"
          :image="thumbs[index] ?? null"
          :index="position"
          :selected="selected === index"
          :disabled="busy"
          @load="store.requestThumb(index)"
          @select="pick(index)"
        />
      </div>
    </section>
    <aside
      class="g-results-actions flex min-h-0 min-w-0 flex-col bg-(--g-surface)"
      aria-label="候选操作"
    >
      <div class="g-results-action-scroll min-h-0 flex-1 overflow-auto">
        <ScreenshotRecoverySettings
          v-if="settings"
          :store="store"
          @start="emit('start')"
          @back="emit('back')"
        />
        <ScreenshotCandidateDetail v-else :store="store" @configure="emit('configure')" />
      </div>
      <div class="flex shrink-0 flex-wrap gap-2 border-t border-(--g-line) p-3">
        <button
          type="button"
          class="g-btn flex-1"
          :disabled="unavailable"
          @click="store.downloadPreview(viewport?.canvas ?? null)"
        >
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
    </aside>
  </div>
</template>
