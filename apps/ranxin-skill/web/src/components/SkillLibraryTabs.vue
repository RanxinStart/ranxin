<script setup lang="ts">
type Tab = "catalog" | "drafts" | "archived";
defineProps<{ tab: Tab; publisher: boolean; busy: boolean }>();
const emit = defineEmits<{ select: [tab: Tab] }>();
const tabs = [
  { id: "catalog", label: "已发布" },
  { id: "drafts", label: "草稿" },
  { id: "archived", label: "归档" },
] as const;
</script>

<template>
  <nav
    class="flex flex-wrap gap-1 rounded-3xl border-2 border-line bg-cream p-1"
    aria-label="技能库栏目"
  >
    <template v-for="item in tabs" :key="item.id">
      <button
        v-if="item.id !== 'archived' || publisher"
        type="button"
        class="rounded-full px-4 py-2 text-sm font-bold"
        :class="{ 'bg-leaf text-moss': tab === item.id }"
        :aria-pressed="tab === item.id"
        :disabled="busy"
        @click="emit('select', item.id)"
      >
        {{ item.label }}
      </button>
    </template>
  </nav>
</template>
