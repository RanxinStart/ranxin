<script setup lang="ts">
import type { useRuleFilter } from "@/components/rules/useRuleFilter";

const props = defineProps<{ filter: ReturnType<typeof useRuleFilter> }>();
const emit = defineEmits<{ browse: [id: string]; reset: [] }>();
const { activeCategory, activeRoot, docs, rootCategories, subcategories } = props.filter;
</script>

<template>
  <fieldset aria-label="一级分类" class="flex flex-wrap gap-1.5">
    <button
      type="button"
      class="rule-filter"
      :aria-pressed="!activeCategory"
      @click="emit('reset')"
    >
      全部 {{ docs.length }}
    </button>
    <button
      v-for="category in rootCategories"
      :key="category.id"
      type="button"
      class="rule-filter"
      :aria-pressed="activeRoot === category.id"
      :title="category.description"
      @click="emit('browse', category.id)"
    >
      {{ category.title }}
    </button>
  </fieldset>
  <fieldset v-if="subcategories.length" aria-label="细分类" class="mt-2 flex flex-wrap gap-1.5">
    <button
      v-for="category in subcategories"
      :key="category.id"
      type="button"
      class="rule-filter"
      :aria-pressed="activeCategory === category.id"
      :title="category.description"
      @click="emit('browse', activeCategory === category.id ? (activeRoot ?? '') : category.id)"
    >
      {{ category.title }}
    </button>
  </fieldset>
</template>

<style scoped>
.rule-filter {
  flex-shrink: 0;
  border: 1px solid var(--color-line);
  border-radius: 0.6rem;
  padding: 0.22rem 0.5rem;
  color: var(--color-ink-soft);
  font-size: 0.6875rem;
}
.rule-filter:hover,
.rule-filter[aria-pressed="true"] {
  border-color: var(--color-accent);
  background: var(--color-accent-soft);
  color: var(--color-accent);
}
</style>
