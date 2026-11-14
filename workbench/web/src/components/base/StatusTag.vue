<script setup lang="ts">
import { computed } from "vue";
import { STATUS_CLASSES, STATUS_LABELS } from "@/lib/status";
import type { ArtifactStatus } from "@/types/workbench";

const props = defineProps<{
  status: ArtifactStatus;
  pending?: boolean;
  small?: boolean;
}>();

const label = computed(() => (props.pending ? "待落盘" : STATUS_LABELS[props.status]));
const tone = computed(() =>
  props.pending
    ? "border border-dashed border-ink-soft/50 text-ink-soft"
    : STATUS_CLASSES[props.status],
);
</script>

<template>
  <span
    class="inline-flex items-center whitespace-nowrap px-1.5 py-0.5 font-mono text-[10px] leading-none tracking-wide"
    :class="[tone, small ? 'text-[9px]' : 'text-[10px]']"
  >
    {{ label }}
  </span>
</template>
