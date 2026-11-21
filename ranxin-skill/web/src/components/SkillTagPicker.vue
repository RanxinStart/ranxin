<script setup lang="ts">
import type { TagDto } from "@/types/skill";

defineProps<{ options: TagDto[]; legend: string }>();
const selected = defineModel<string[]>({ required: true });

function toggleTag(id: string) {
  selected.value = selected.value.includes(id)
    ? selected.value.filter((tag) => tag !== id)
    : [...selected.value, id];
}
</script>

<template>
  <fieldset class="grid gap-2">
    <legend class="mb-3 text-sm font-bold">{{ legend }}</legend>
    <div class="flex flex-wrap gap-x-2 gap-y-3">
      <button
        v-for="tag in options"
        :key="tag.id"
        type="button"
        :aria-pressed="selected.includes(tag.id)"
        class="inline-flex min-h-9 items-center rounded-full border-2 border-line/50 bg-white px-3.5 py-1.5 text-sm font-semibold text-copy shadow-[0_2px_0_var(--color-line)] hover:bg-candy-lilac aria-pressed:border-moss aria-pressed:bg-leaf aria-pressed:text-moss aria-pressed:shadow-[0_2px_0_var(--color-moss)]"
        @click="toggleTag(tag.id)"
      >
        {{ tag.label }}
      </button>
    </div>
  </fieldset>
</template>
