<script setup lang="ts">
import { ArrowLeft, ArrowRight, Loader2, ScanSearch, X } from "@lucide/vue";
import { onKeyStroke } from "@vueuse/core";
import { ref, watch } from "vue";
import { useScreenshotSearch } from "@/tools/GilbertObfuscator/composables/useScreenshotSearch";
import type { Region } from "@/tools/GilbertObfuscator/screenshotRecovery";
import ImageViewport from "./ImageViewport.vue";
import ScreenshotCandidateCard from "./ScreenshotCandidateCard.vue";
import ScreenshotCandidateDetail from "./ScreenshotCandidateDetail.vue";
import ScreenshotRecoverySettings from "./ScreenshotRecoverySettings.vue";
import ScreenshotRegionPicker from "./ScreenshotRegionPicker.vue";

const props = defineProps<{ source: ImageData }>();
const emit = defineEmits<{ close: []; apply: [ImageData] }>();
const region = ref<Region>({ x: 0, y: 0, width: props.source.width, height: props.source.height });
const store = useScreenshotSearch(props.source, region, (img) => emit("apply", img));
const {
  busy,
  progress,
  stage,
  detail,
  error,
  candidates,
  thumbs,
  selected,
  dirty,
  preview,
  previewBusy,
} = store;
const settings = ref(true);
const panel = ref<HTMLElement | null>(null);
const viewport = ref<InstanceType<typeof ImageViewport> | null>(null);
function startSearch() {
  store.start(region.value);
  if (busy.value) settings.value = false;
}
function pick(index: number) {
  store.requestPreview(index, store.repaired.value);
  settings.value = false;
}
watch(
  () => props.source,
  () => emit("close"),
);
watch(candidates, (list) => {
  if (!list.length && !busy.value) settings.value = true;
});
watch(busy, (value) => {
  if (!value && !candidates.value.length) settings.value = true;
});
onKeyStroke(["ArrowLeft", "ArrowRight"], (event) => {
  if (
    !panel.value?.contains(event.target as Node) ||
    !candidates.value.length ||
    settings.value ||
    busy.value ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey
  )
    return;
  if (
    (event.target as HTMLElement)?.closest(
      "input,textarea,select,[contenteditable=true],[role=application],[role=slider]",
    )
  )
    return;
  event.preventDefault();
  store.stepCandidate(event.key === "ArrowLeft" ? -1 : 1);
});
</script>

<template>
  <section ref="panel" class="min-w-0" aria-label="截图搜寻">
    <header class="flex flex-wrap items-center gap-2 border-b border-[var(--g-line)] px-3 py-2">
      <button type="button" class="g-btn g-quiet" @click="emit('close')">
        <ArrowLeft />返回编辑
      </button>
      <h3 class="mr-auto flex items-center gap-2 text-sm font-semibold">
        <ScanSearch class="size-4 text-[var(--g-accent)]" />截图搜寻
      </h3>
      <span class="font-mono text-xs text-[var(--g-muted)]"
        >{{ region.width }} × {{ region.height }} px</span
      >
      <button
        v-if="candidates.length"
        type="button"
        class="g-btn"
        :aria-pressed="settings"
        @click="settings = !settings"
      >
        {{ settings ? "查看候选" : "参数设置" }}
      </button>
      <button v-if="busy" type="button" class="g-btn" @click="store.stop()"><X />停止搜寻</button>
    </header>
    <div
      v-if="busy || stage"
      class="space-y-1 border-b border-[var(--g-line)] bg-[var(--g-soft)] px-3 py-2"
    >
      <div class="flex items-center justify-between gap-3 text-xs">
        <span role="status" class="flex items-center gap-2"
          ><Loader2 v-if="busy" class="size-3.5 animate-spin" />{{ stage }}</span
        >
        <span v-if="busy" class="font-mono text-[var(--g-accent)]"
          >{{ Math.floor(progress) }}%</span
        >
      </div>
      <progress
        v-if="busy"
        class="block h-2 w-full accent-[var(--g-accent)]"
        :value="progress"
        max="100"
        aria-label="搜寻进度"
      />
      <p v-if="detail && busy" class="break-words text-xs text-[var(--g-muted)]">{{ detail }}</p>
    </div>
    <p v-if="error" role="alert" class="px-3 py-2 text-sm text-[var(--g-bad)]">{{ error }}</p>
    <div
      v-if="dirty && candidates.length"
      class="flex flex-wrap items-center justify-between gap-2 bg-[var(--g-tint)] px-3 py-2 text-xs text-[var(--g-warn)]"
    >
      <span>参数或框选已改动，当前仍为上一批候选。</span>
      <button type="button" class="g-btn" :disabled="busy" @click="startSearch">
        按新参数重新搜寻
      </button>
    </div>
    <div class="g-workspace">
      <div v-if="settings" class="flex min-w-0 flex-col p-3">
        <div class="mb-2 flex items-center justify-between text-xs text-[var(--g-muted)]">
          <span>有效图片区域</span><span>拖动框选 · 原始像素坐标</span>
        </div>
        <ScreenshotRegionPicker v-model:region="region" :source="source" :active="busy" />
      </div>
      <div v-else class="flex min-w-0 flex-col gap-2 p-3">
        <div class="flex items-center justify-between gap-2 text-xs text-[var(--g-muted)]">
          <span>{{
            selected >= 0 ? `候选 ${selected + 1} / ${candidates.length}` : "等待搜寻结果"
          }}</span>
          <div class="flex gap-1">
            <button
              type="button"
              class="g-btn g-icon"
              aria-label="上一候选"
              :disabled="busy || !candidates.length"
              @click="store.stepCandidate(-1)"
            >
              <ArrowLeft />
            </button>
            <button
              type="button"
              class="g-btn g-icon"
              aria-label="下一候选"
              :disabled="busy || !candidates.length"
              @click="store.stepCandidate(1)"
            >
              <ArrowRight />
            </button>
          </div>
        </div>
        <div class="relative">
          <ImageViewport
            v-if="preview"
            ref="viewport"
            :image="preview"
            :original="source"
            class="g-main-stage border border-[var(--g-line)]"
          />
          <div
            v-else
            class="g-main-stage g-stage grid place-items-center rounded-md border border-[var(--g-line)] text-sm text-[var(--g-muted)]"
          >
            {{ busy || previewBusy ? "正在生成候选预览…" : "尚无候选，请调整参数重新搜寻" }}
          </div>
          <div
            v-if="previewBusy"
            class="pointer-events-none absolute inset-0 grid place-items-center bg-[var(--g-bg)]/60"
          >
            <Loader2 class="size-8 animate-spin text-[var(--g-accent)]" />
          </div>
        </div>
      </div>
      <aside class="g-sidebar bg-[var(--g-surface)]">
        <ScreenshotRecoverySettings
          v-if="settings || !candidates.length"
          :store="store"
          @start="startSearch"
          @back="settings = false"
        />
        <ScreenshotCandidateDetail
          v-else
          :store="store"
          @configure="settings = true"
          @download="store.downloadPreview(viewport?.canvas ?? null)"
        />
      </aside>
    </div>
    <section
      v-if="candidates.length"
      class="border-t border-[var(--g-line)] bg-[var(--g-surface)] p-3"
    >
      <div class="mb-2 flex items-center justify-between gap-1 text-xs text-[var(--g-muted)]">
        <span>候选胶片 · {{ candidates.length }} 项</span><span>点击切换，← → 翻阅</span>
      </div>
      <div class="flex gap-2 overflow-x-auto pb-2">
        <ScreenshotCandidateCard
          v-for="(c, index) in candidates"
          :key="index"
          :candidate="c"
          :image="thumbs[index] ?? null"
          :index="index"
          :selected="selected === index"
          :disabled="busy"
          @select="pick(index)"
        />
      </div>
    </section>
  </section>
</template>
