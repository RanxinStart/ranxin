<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(
  defineProps<{ tone?: "neutral" | "primary" | "success" | "warning" | "danger" }>(),
  { tone: "neutral" },
);

const toneClass = computed(
  () =>
    ({
      neutral: "border-rx-border text-rx-text",
      primary: "border-rx-primary/30 bg-rx-primary/10 text-rx-primary",
      success: "border-rx-success/30 bg-rx-success-muted text-rx-success",
      warning: "border-rx-warning/30 bg-rx-warning-muted text-rx-warning",
      danger: "border-rx-danger/30 bg-rx-danger/10 text-rx-danger",
    })[props.tone],
);
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px]"
    :class="toneClass"
  >
    <slot />
  </span>
</template>
