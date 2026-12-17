<script setup lang="ts">
import { LoaderCircle } from "@lucide/vue";
import { ref } from "vue";

const props = withDefaults(
  defineProps<{
    variant?: "primary" | "secondary" | "ghost" | "danger" | "segment";
    size?: "sm" | "md";
    type?: "button" | "submit" | "reset";
    disabled?: boolean;
    busy?: boolean;
    iconLabel?: string;
  }>(),
  { variant: "secondary", size: "md", type: "button" },
);

const button = ref<HTMLButtonElement>();
defineExpose({ focus: (options?: FocusOptions) => button.value?.focus(options) });
</script>

<template>
  <button
    ref="button"
    class="app-button"
    :type="props.type"
    :data-variant="variant"
    :data-size="size"
    :data-icon-only="iconLabel ? '' : undefined"
    :disabled="disabled || busy"
    :aria-busy="busy || undefined"
    :aria-label="iconLabel"
    :title="iconLabel"
  >
    <LoaderCircle
      v-if="busy"
      :size="14"
      aria-hidden="true"
      class="shrink-0 motion-safe:animate-spin"
    />
    <slot v-if="!busy || !iconLabel" />
  </button>
</template>
