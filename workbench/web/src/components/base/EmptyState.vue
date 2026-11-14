<script setup lang="ts">
defineProps<{
  title: string;
  description?: string;
}>();
</script>

<template>
  <div class="border border-dashed border-line bg-white/40 px-6 py-10 text-center">
    <p class="font-serif text-base text-ink">{{ title }}</p>
    <p v-if="description" class="mx-auto mt-2 max-w-md text-xs leading-6 text-ink-soft">
      {{ description }}
    </p>
    <div v-if="$slots.default" class="mt-4">
      <slot />
    </div>
  </div>
</template>
