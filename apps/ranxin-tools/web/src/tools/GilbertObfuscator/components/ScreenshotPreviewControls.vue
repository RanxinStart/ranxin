<script setup lang="ts">
import { Columns2 } from "@lucide/vue";
import { computed } from "vue";
import type { useScreenshotSearch } from "@/tools/GilbertObfuscator/composables/useScreenshotSearch";

const props = defineProps<{ store: ReturnType<typeof useScreenshotSearch> }>();
const {
  busy,
  previewBusy,
  candidates,
  selected,
  repaired,
  canCompare,
  comparisonMode,
  comparisonBusy,
  comparisonError,
  directionHint,
} = props.store;

const missing = computed(() => {
  const pad = candidates.value[selected.value]?.plan.padding;
  return pad && pad.left + pad.right + pad.top + pad.bottom > 0 ? pad : null;
});

const fillModes = [
  { label: "白色补点", repair: false },
  { label: "插值填补", repair: true },
] as const;
</script>

<template>
  <div
    class="flex shrink-0 flex-wrap items-start justify-start gap-x-3 gap-y-1 rounded-md border border-(--g-line) bg-(--g-surface) px-2 py-1"
  >
    <fieldset class="flex min-w-0 flex-wrap items-center gap-0.5" aria-label="预览对比">
      <Columns2 class="mr-1 size-3.5 text-(--g-muted)" aria-hidden="true" />
      <button
        type="button"
        class="g-btn g-quiet !min-h-7 !px-2 text-xs"
        aria-label="对比精修基准"
        :aria-pressed="comparisonMode && canCompare"
        :disabled="busy || !canCompare"
        :title="canCompare ? '对比发起本轮精修时选中的候选' : '完成一次精修后即可对比'"
        @click="store.toggleComparison()"
      >
        对比
      </button>
    </fieldset>
    <fieldset
      class="flex min-w-0 flex-wrap items-center gap-0.5"
      aria-label="缺边填充"
      :title="
        missing
          ? `缺边像素：左 ${missing.left}，上 ${missing.top}，右 ${missing.right}，下 ${missing.bottom}`
          : '当前候选没有缺边'
      "
    >
      <span class="mr-1 text-xs text-(--g-muted)">缺边填充</span>
      <button
        v-for="entry in fillModes"
        :key="entry.label"
        type="button"
        class="g-btn g-quiet !min-h-7 !px-2 text-xs"
        :aria-pressed="!!missing && repaired === entry.repair"
        :disabled="busy || previewBusy || !missing"
        @click="store.setRepairMode(entry.repair)"
      >
        {{ entry.label }}
      </button>
    </fieldset>
    <span v-if="comparisonBusy" role="status" class="self-center text-xs text-(--g-muted)">
      正在准备对比图…
    </span>
    <span v-else-if="comparisonError" role="status" class="self-center text-xs text-(--g-warn)">
      对比图生成失败，可重新选择
    </span>
    <p v-else-if="directionHint" role="status" class="basis-full text-xs text-(--g-muted)">
      {{ directionHint }}
    </p>
  </div>
</template>
