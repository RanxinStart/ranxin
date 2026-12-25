<script setup lang="ts">
import { Check } from "@lucide/vue";
import type { TagDto } from "@/types/skill";

defineProps<{
  options: TagDto[];
  legend: string;
  counts?: Record<string, number>;
  compact?: boolean;
  nowrap?: boolean;
}>();
const selected = defineModel<string[]>({ required: true });

function toggleTag(id: string) {
  selected.value = selected.value.includes(id)
    ? selected.value.filter((tag) => tag !== id)
    : [...selected.value, id];
}
</script>

<template>
  <fieldset class="min-w-0">
    <legend class="sr-only">{{ legend || "选择标签" }}</legend>
    <div class="flex gap-1.5" :class="nowrap ? 'flex-nowrap' : 'flex-wrap'">
      <button
        v-for="tag in options"
        :key="tag.id"
        type="button"
        :aria-pressed="selected.includes(tag.id)"
        class="inline-flex items-center gap-1 rounded-lg border transition-all duration-150"
        :class="[
          nowrap ? 'shrink-0 whitespace-nowrap' : '',
          nowrap && compact ? 'px-2.5 py-0.5 text-xs' : '',
          !nowrap || !compact ? (compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-[13px]') : '',
          selected.includes(tag.id)
            ? 'border-accent/35 bg-gradient-to-r from-indigo-500/15 to-cyan-500/15 font-semibold text-accent shadow-xs'
            : 'border-line bg-surface-2/80 text-muted hover:border-accent/30 hover:bg-surface hover:text-ink',
        ]"
        @click="toggleTag(tag.id)"
      >
        <Check v-if="selected.includes(tag.id)" :size="12" :stroke-width="2.5" />
        <span>{{ tag.label }}</span>
        <span v-if="counts" class="font-mono text-[10px] tabular-nums opacity-75">
          {{ counts[tag.id] ?? 0 }}
        </span>
      </button>
    </div>
  </fieldset>
</template>
