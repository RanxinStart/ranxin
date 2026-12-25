<script setup lang="ts">
import { Archive, Boxes, FileEdit } from "@lucide/vue";
import type { SkillTab } from "@/types/skill";

defineProps<{
  tab: SkillTab;
  editor: boolean;
  publisher: boolean;
  publishedCount: number;
  draftCount: number;
  archivedCount: number | null;
  busy: boolean;
}>();
const emit = defineEmits<{ select: [tab: SkillTab] }>();

const items = [
  { id: "catalog", label: "已发布", icon: Boxes },
  { id: "drafts", label: "草稿", icon: FileEdit },
  { id: "archived", label: "归档", icon: Archive },
] as const;
</script>

<template>
  <nav
    class="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-line bg-surface-2 p-1"
    aria-label="技能库栏目"
  >
    <template v-for="item in items" :key="item.id">
      <button
        v-if="item.id === 'catalog' || (item.id === 'drafts' ? editor : publisher)"
        type="button"
        class="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors duration-150"
        :class="
          tab === item.id
            ? 'bg-surface text-accent shadow-sm ring-1 ring-accent/20'
            : 'text-muted hover:text-ink'
        "
        :aria-pressed="tab === item.id"
        :disabled="busy"
        @click="emit('select', item.id)"
      >
        <component :is="item.icon" :size="14" :class="{ 'text-accent': tab === item.id }" />
        {{ item.label }}
        <span
          class="rounded px-1.5 font-mono text-[11px] tabular-nums"
          :class="tab === item.id ? 'bg-accent-soft text-accent' : 'bg-surface/70 text-muted'"
        >
          {{
            item.id === "catalog"
              ? publishedCount
              : item.id === "drafts"
                ? draftCount
                : (archivedCount ?? "—")
          }}
        </span>
      </button>
    </template>
  </nav>
</template>
