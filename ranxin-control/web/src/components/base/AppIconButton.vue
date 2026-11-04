<script setup lang="ts">
withDefaults(defineProps<{ label: string; size?: "sm" | "md" }>(), { size: "md" });
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    class="inline-flex cursor-pointer items-center justify-center rounded-lg text-rx-muted transition-colors hover:bg-rx-panel-elevated hover:text-rx-primary"
    :class="size === 'sm' ? 'size-8' : 'size-[34px]'"
  >
    <slot />
  </button>
</template>
