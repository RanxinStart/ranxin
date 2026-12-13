<script setup lang="ts">
import type { Component } from "vue";

defineProps<{
  icon: Component;
  size?: number | string;
}>();
</script>

<template>
  <component
    :is="icon"
    class="r-icon"
    :style="{ width: size ? `${size}px` : undefined, height: size ? `${size}px` : undefined, fill: 'currentColor' }"
  />
</template>
