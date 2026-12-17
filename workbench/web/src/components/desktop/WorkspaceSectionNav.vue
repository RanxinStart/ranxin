<script setup lang="ts">
import type { Component } from "vue";

defineProps<{
  label: string;
  active: string;
  items: readonly { value: string; label: string; icon: Component }[];
}>();
const emit = defineEmits<{ change: [value: string] }>();
</script>

<template>
  <nav
    :aria-label="label"
    class="hidden w-30 shrink-0 overflow-y-auto border-r border-line bg-paper p-2 @min-[760px]/app:block"
  >
    <button
      v-for="item in items"
      :key="item.value"
      type="button"
      class="mb-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs whitespace-nowrap hover:text-accent"
      :class="
        active === item.value
          ? 'bg-accent-soft font-semibold text-accent'
          : 'text-ink-soft hover:bg-surface'
      "
      :aria-current="active === item.value ? 'page' : undefined"
      @click="emit('change', item.value)"
    >
      <component :is="item.icon" :size="15" />{{ item.label }}
    </button>
  </nav>
</template>
