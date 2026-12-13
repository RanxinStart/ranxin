<script setup lang="ts">
withDefaults(defineProps<{ as?: string }>(), { as: "p" });
</script>

<template>
  <component :is="as" class="px-6 py-14 text-center text-[13px] text-rx-muted">
    <slot />
  </component>
</template>
