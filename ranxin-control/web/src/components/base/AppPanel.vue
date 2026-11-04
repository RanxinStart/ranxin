<script setup lang="ts">
withDefaults(defineProps<{ as?: string }>(), { as: "div" });
</script>

<template>
  <component :is="as" class="rounded-xl border border-rx-border bg-rx-panel">
    <slot />
  </component>
</template>
