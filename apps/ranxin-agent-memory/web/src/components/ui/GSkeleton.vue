<template>
  <div class="g-skeleton" :style="style" aria-hidden="true" />
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  height?: string | number
  width?: string
  radius?: string
}>(), {
  height: 96,
  width: '100%',
  radius: 'var(--r-lg)',
})

const style = computed(() => ({
  height: typeof props.height === 'number' ? `${props.height}px` : props.height,
  width: props.width,
  borderRadius: props.radius,
}))
</script>

<style scoped>
.g-skeleton {
  background: linear-gradient(
    100deg,
    rgba(237, 234, 244, 0.035) 20%,
    rgba(var(--sakura-rgb) / 0.08) 42%,
    rgba(237, 234, 244, 0.035) 64%
  );
  background-size: 220% 100%;
  animation: shimmer 1.8s linear infinite;
}

@keyframes shimmer {
  0% {
    background-position: 180% 0;
  }
  100% {
    background-position: -80% 0;
  }
}
</style>
