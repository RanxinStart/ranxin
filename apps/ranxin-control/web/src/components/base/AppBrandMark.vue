<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(defineProps<{ size?: "sm" | "md" | "lg" }>(), { size: "md" });

const sizeClass = computed(() => ({ sm: "size-9", md: "size-[42px]", lg: "size-12" })[props.size]);
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center justify-center rounded-xl bg-rx-primary-muted text-rx-primary"
    :class="sizeClass"
  >
    <slot />
  </span>
</template>
