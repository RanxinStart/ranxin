<script setup lang="ts">
import type { TagDto } from "@/types/skill";

defineProps<{ tags: string[]; options: TagDto[]; limit?: number }>();
</script>

<template>
  <ul v-if="tags.length" class="flex flex-wrap gap-1.5" aria-label="技能标签">
    <li
      v-for="tag in limit ? tags.slice(0, limit) : tags"
      :key="tag"
      class="inline-flex max-w-full items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted ring-1 ring-line/80"
    >
      <span class="size-1 rounded-full bg-accent/60" aria-hidden="true" />
      <span class="truncate">{{ options.find((option) => option.id === tag)?.label ?? tag }}</span>
    </li>
    <li
      v-if="limit && tags.length > limit"
      class="rounded-md bg-soft px-1.5 py-0.5 font-mono text-[11px] text-muted"
    >
      +{{ tags.length - limit }}
    </li>
  </ul>
</template>
