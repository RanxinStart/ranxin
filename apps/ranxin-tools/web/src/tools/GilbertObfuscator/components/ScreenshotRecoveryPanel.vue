<script setup lang="ts">
import { ArrowLeft, Loader2, ScanSearch, X } from "@lucide/vue";
import { onKeyStroke } from "@vueuse/core";
import { ref, watch } from "vue";
import { useScreenshotSearch } from "@/tools/GilbertObfuscator/composables/useScreenshotSearch";
import type { Region } from "@/tools/GilbertObfuscator/screenshotRecovery";

import ScreenshotResultsWorkspace from "./ScreenshotResultsWorkspace.vue";

const props = defineProps<{ source: ImageData }>();
const emit = defineEmits<{ close: []; apply: [ImageData] }>();
const region = ref<Region>({ x: 0, y: 0, width: props.source.width, height: props.source.height });
const store = useScreenshotSearch(props.source, region, (img) => emit("apply", img));
const { busy, progress, stage, detail, error, candidates, dirty } = store;
const settings = ref(true);
const panel = ref<HTMLElement | null>(null);
function startSearch() {
  store.start(region.value);
  if (busy.value) settings.value = false;
}

watch(
  () => props.source,
  () => emit("close"),
);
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
  <section ref="panel" class="g-recovery-page flex min-w-0 flex-col" aria-label="截图搜寻">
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
        type="button"
        class="g-btn !min-w-24"
        :disabled="busy"
        :aria-pressed="settings"
        @click="settings = !settings"
      >
        {{ settings ? "查看候选" : "参数设置" }}
      </button>
      <button type="button" class="g-btn" :disabled="!busy" @click="store.stop()">
        <X />停止搜寻
      </button>
    </header>
    <div class="shrink-0 space-y-1 border-b border-(--g-line) bg-(--g-soft) px-3 py-2">
      <div class="flex min-w-0 items-center justify-between gap-3 text-xs">
        <span role="status" class="flex min-w-0 items-center gap-2">
          <Loader2 v-if="busy" class="size-3.5 shrink-0 animate-spin" />
          <span class="truncate" :title="stage">{{ stage || "等候搜寻" }}</span>
        </span>
        <span class="shrink-0 font-mono text-(--g-accent)">{{ Math.floor(progress) }}%</span>
      </div>
      <progress
        class="block h-2 w-full accent-(--g-accent)"
        :value="progress"
        max="100"
        aria-label="搜寻进度"
      />
      <div class="flex items-center justify-between gap-3 text-xs">
        <span
          class="min-w-0 truncate"
          :class="error ? 'text-(--g-bad)' : 'text-(--g-muted)'"
          :title="error || (dirty ? '参数或框选已改动，当前仍为上一批候选。' : detail)"
          :role="error ? 'alert' : undefined"
          >{{
            error || (dirty ? "参数已改动，当前仍为上一批候选。" : detail || "可调整参数或浏览候选")
          }}</span
        >
        <button
          type="button"
          class="g-btn !min-h-6 shrink-0 !px-2 text-xs"
          :disabled="busy || !dirty"
          @click="startSearch"
        >
          按新参数搜寻
        </button>
      </div>
    </div>
    <ScreenshotResultsWorkspace
      :source="source"
      :region="region"
      :settings="settings"
      :store="store"
      @update:region="region = $event"
      @start="startSearch"
      @configure="settings = true"
      @back="settings = false"
    />
  </section>
</template>
