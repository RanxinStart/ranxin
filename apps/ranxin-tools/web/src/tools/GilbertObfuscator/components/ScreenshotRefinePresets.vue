<script setup lang="ts">
import { computed } from "vue";
import { DEFAULT_RATIO_RANGE } from "@/tools/GilbertObfuscator/screenshotRecovery";

defineProps<{ busy: boolean }>();
const rangeModel = defineModel<typeof DEFAULT_RATIO_RANGE>({ required: true });
const presets = [
  { label: "默认", range: DEFAULT_RATIO_RANGE },
  { label: "细致补齐", range: { start: 0.5, end: 2, step: 0.01 } },
] as const;
const activePreset = computed(
  () =>
    presets.find(
      ({ range }) =>
        range.start === rangeModel.value.start &&
        range.end === rangeModel.value.end &&
        range.step === rangeModel.value.step,
    )?.label ?? "自定义",
);
</script>

<template>
  <fieldset class="flex flex-wrap items-center gap-1" aria-label="精修预设">
    <button
      v-for="preset in presets"
      :key="preset.label"
      type="button"
      class="g-btn flex-1 !min-h-8 !px-2"
      :aria-pressed="activePreset === preset.label"
      :disabled="busy"
      @click="rangeModel = { ...preset.range }"
    >
      {{ preset.label }}
    </button>
    <span v-if="activePreset === '自定义'" class="text-(--g-accent)">自定义</span>
  </fieldset>
</template>
