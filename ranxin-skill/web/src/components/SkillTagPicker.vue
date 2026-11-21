<script setup lang="ts">
import type { TagDto } from "@/types/skill";

defineProps<{ options: TagDto[]; legend: string }>();
const selected = defineModel<string[]>({ required: true });
</script>

<template>
  <fieldset class="grid gap-2">
    <legend class="mb-2 text-sm font-medium">{{ legend }}</legend>
    <div class="flex flex-wrap gap-2">
      <label
        v-for="tag in options"
        :key="tag.id"
        class="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2 py-1 text-xs"
      >
        <input v-model="selected" type="checkbox" :value="tag.id">
        {{ tag.label }}
      </label>
    </div>
  </fieldset>
</template>
