<script setup lang="ts">
import { computed } from "vue";
import ButtonDragAdjust from "@/components/ui/ButtonDragAdjust.vue";
import { comparisonOffsets } from "@/lib/yande";

const props = defineProps<{ value: number; index: number; count: number }>();
const emit = defineEmits<{ change: [offset: number] }>();
const digits = [
  "M3 4a2 2 0 0 1 4 0v4a2 2 0 0 1-4 0z",
  "m3.5 4 2-2v8M3.5 10h4",
  "M3 4a2 2 0 1 1 3.5 1.3L3 10h4",
  "M3 2h4L5 5.2a2.4 2.4 0 1 1-2.1 3.7",
];
const options = computed(() =>
  comparisonOffsets.map((offset) => ({
    value: offset,
    label: offset === 0 ? "不对比" : offset < 0 ? `前${-offset}张` : `后${offset}张`,
    disabled: props.index + offset < 0 || props.index + offset >= props.count,
  })),
);
</script>

<template>
  <ButtonDragAdjust
    :value="value"
    :options="options"
    :reset-value="0"
    title="按住拖动选择前后三张，点击恢复单图"
    label="差分对比"
    @change="emit('change', $event)"
  >
    <span :class="{ 'text-accent': value !== 0 }">差分对比</span>
    <template #mark="{ option }">
      <svg
        aria-hidden="true"
        viewBox="0 0 10 12"
        fill="none"
        stroke="currentColor"
        stroke-width="1.65"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="h-3.5 w-3"
      >
        <path :d="digits[Math.abs(option.value)]" />
      </svg>
    </template>
    <template #thumb="{ option }">
      <svg
        aria-hidden="true"
        viewBox="0 0 16 12"
        fill="none"
        stroke="currentColor"
        stroke-width="1.85"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="h-4 w-5"
      >
        <path v-if="option.value" :d="option.value > 0 ? 'M1 6h4M3 4v4' : 'M1 6h4'" />
        <path
          :d="digits[Math.abs(option.value)]"
          :transform="option.value ? 'translate(5)' : 'translate(3)'"
        />
      </svg>
    </template>
  </ButtonDragAdjust>
</template>
