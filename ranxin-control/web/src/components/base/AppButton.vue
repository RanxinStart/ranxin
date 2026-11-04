<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(
  defineProps<{
    variant?: "primary" | "secondary" | "ghost" | "danger";
    size?: "sm" | "md";
    as?: string;
    type?: "button" | "submit" | "reset";
    disabled?: boolean;
  }>(),
  { variant: "secondary", size: "md", as: "button", type: "button", disabled: false },
);

const variantClass = computed(
  () =>
    ({
      primary: "border-transparent bg-rx-primary text-rx-on-primary hover:bg-rx-primary-hover",
      secondary: "border-rx-border bg-rx-panel text-rx-text hover:bg-rx-panel-elevated",
      ghost:
        "border-transparent bg-transparent text-rx-muted hover:bg-rx-panel-elevated hover:text-rx-text",
      danger: "border-transparent bg-rx-danger text-rx-on-danger hover:opacity-90",
    })[props.variant],
);

const sizeClass = computed(() =>
  props.size === "sm" ? "min-h-8 px-3 py-1.5 text-xs" : "min-h-10 px-4 py-2 text-[13px]",
);
</script>

<template>
  <component
    :is="as"
    :type="as === 'button' ? type : undefined"
    :disabled="as === 'button' ? disabled : undefined"
    class="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
    :class="[variantClass, sizeClass]"
  >
    <slot />
  </component>
</template>
