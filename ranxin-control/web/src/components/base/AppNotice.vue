<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(defineProps<{ tone?: "danger" | "success" | "warning" | "info" }>(), {
  tone: "danger",
});

const toneClass = computed(
  () =>
    ({
      danger: "bg-rx-danger-muted text-rx-danger",
      success: "bg-rx-success-muted text-rx-success",
      warning: "bg-rx-warning-muted text-rx-warning",
      info: "bg-rx-primary-muted text-rx-primary",
    })[props.tone],
);
</script>

<template>
  <div class="my-4 rounded-lg px-4 py-3 text-[13px]" :class="toneClass">
    <slot />
  </div>
</template>
