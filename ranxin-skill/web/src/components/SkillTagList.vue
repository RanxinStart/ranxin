<script setup lang="ts">
import type { TagDto } from "@/types/skill";

defineProps<{ tags: string[]; options: TagDto[] }>();
</script>

<template>
  <ul v-if="tags.length" class="flex flex-wrap gap-1.5 text-xs" aria-label="技能标签">
    <li
      v-for="tag in tags"
      :key="tag"
      class="rounded-full border border-line/45 bg-cream px-2 py-1 text-moss"
    >
      {{ options.find((option) => option.id === tag)?.label ?? tag }}
    </li>
  </ul>
</template>
