<script setup lang="ts">
import type { TagDto } from "@/types/skill";

defineProps<{ tags: string[]; options: TagDto[] }>();
</script>

<template>
  <ul v-if="tags.length" class="flex flex-wrap gap-x-3 gap-y-2 text-xs" aria-label="技能标签">
    <li
      v-for="tag in tags"
      :key="tag"
      class="max-w-full wrap-anywhere rounded-r-md border-s-2 border-moss/65 bg-cream/80 px-2 py-0.5 font-semibold text-copy"
    >
      {{ options.find((option) => option.id === tag)?.label ?? tag }}
    </li>
  </ul>
</template>
