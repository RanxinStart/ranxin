<script setup lang="ts">
import {
  type MossCanvasChoice,
  mossRatios,
  mossResolutions,
  resolveMossCanvas,
} from "@shared/mossCanvas";
import { computed } from "vue";
import AppSelect from "@/components/base/AppSelect.vue";

defineProps<{ disabled: boolean }>();
const choice = defineModel<MossCanvasChoice>({ required: true });
const resolution = computed({
  get: () => choice.value.resolution,
  set: (value) => {
    choice.value = { ...choice.value, resolution: value };
  },
});
const ratio = computed({
  get: () => choice.value.ratio,
  set: (value) => {
    choice.value = { ...choice.value, ratio: value };
  },
});
const sizes = mossResolutions.map((t) => ({ value: t.id, label: t.name }));
const shapes = mossRatios.map((r) => ({ value: r, label: r }));
const pixels = computed(() => resolveMossCanvas(choice.value));
const frame = computed(() => ({
  width:
    Math.round((26 * pixels.value.width) / Math.max(pixels.value.width, pixels.value.height)) +
    "px",
  height:
    Math.round((26 * pixels.value.height) / Math.max(pixels.value.width, pixels.value.height)) +
    "px",
}));
</script>

<template>
  <div data-moss-canvas class="mt-1 flex min-w-0 flex-col gap-2">
    <div class="flex flex-wrap gap-1.5">
      <AppSelect v-model="resolution" label="生成清晰度" :options="sizes" :disabled="disabled" />
      <AppSelect v-model="ratio" label="画幅比例" :options="shapes" :disabled="disabled" />
    </div>
    <div
      class="flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-ink-soft"
      aria-live="polite"
      title="实际生成画框；不裁切、不放大"
    >
      <span class="grid size-7 shrink-0 place-items-center" aria-hidden="true">
        <span class="rounded-[2px] border border-accent bg-accent-soft" :style="frame" />
      </span>
      <span class="tabular-nums">{{ pixels.width }} × {{ pixels.height }} px</span>
    </div>
  </div>
</template>
