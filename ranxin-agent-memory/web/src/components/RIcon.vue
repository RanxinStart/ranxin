<template>
  <component
    :is="icon"
    :style="{ fill: 'currentColor', width: `${size}px`, height: `${size}px` }"
    class="inline-block"
  />
</template>

<script setup lang="ts">
defineProps<{
  icon: any
  size?: number
}>()
</script>
