<script setup lang="ts">
import { LayoutGrid, List, RefreshCw, Search, SlidersHorizontal, X } from "@lucide/vue";
import { useEventListener } from "@vueuse/core";
import { computed, useTemplateRef } from "vue";
import SkillLibraryTabs from "@/components/skill/SkillLibraryTabs.vue";
import SkillTagPicker from "@/components/skill/SkillTagPicker.vue";
import type { CatalogLayout, SkillTab, TagDto } from "@/types/skill";

const props = defineProps<{
  tab: SkillTab;
  editor: boolean;
  publisher: boolean;
  publishedCount: number;
  draftCount: number;
  archivedCount: number | null;
  busy: boolean;
  tagOptions: TagDto[];
  tagCounts: Record<string, number>;
}>();
const emit = defineEmits<{ selectTab: [tab: SkillTab]; refresh: [] }>();

const query = defineModel<string>("query", { required: true });
const tags = defineModel<string[]>("tags", { required: true });
const sortBy = defineModel<"name" | "recent">("sortBy", { required: true });
const layout = defineModel<CatalogLayout>("layout", { required: true });
const searchInput = useTemplateRef<HTMLInputElement>("searchInput");

useEventListener(window, "keydown", (event: KeyboardEvent) => {
  if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
  if (props.tab !== "catalog" || document.getElementById("skill-versions")) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
  event.preventDefault();
  searchInput.value?.focus();
});

const activeFilterCount = computed(() => (query.value.trim() ? 1 : 0) + tags.value.length);

function clearFilters() {
  query.value = "";
  tags.value = [];
}
</script>

<template>
  <section class="surface-panel p-3 sm:px-4" aria-label="目录工具栏">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <SkillLibraryTabs
        :tab="tab"
        :editor="editor"
        :publisher="publisher"
        :published-count="publishedCount"
        :draft-count="draftCount"
        :archived-count="archivedCount"
        :busy="busy"
        @select="emit('selectTab', $event)"
      />

      <div
        v-if="tab === 'catalog'"
        class="flex w-full min-w-0 flex-wrap items-center gap-2 xl:w-auto xl:flex-1 xl:flex-nowrap xl:justify-end"
      >
        <label class="relative w-full min-w-0 flex-1 sm:w-auto sm:min-w-44 xl:max-w-md">
          <span class="sr-only">搜索技能名称或简介</span>
          <Search
            :size="14"
            class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-accent/70"
          />
          <input
            ref="searchInput"
            v-model="query"
            class="w-full rounded-lg border border-line bg-surface-2/70 py-2 pr-9 pl-9 text-[13px] text-ink transition-colors placeholder:text-muted/70 hover:border-accent/25 focus:border-accent focus:bg-surface"
            placeholder="搜索技能名称或简介，实时匹配…"
          >
          <button
            v-if="query"
            type="button"
            class="absolute top-1/2 right-2 grid size-5 -translate-y-1/2 place-items-center rounded text-muted hover:bg-soft hover:text-ink"
            aria-label="清空搜索词"
            @click="query = ''"
          >
            <X :size="12" />
          </button>
          <kbd
            v-else
            class="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-line bg-surface px-1 font-mono text-[10px] text-muted sm:block"
          >
            /
          </kbd>
        </label>

        <select
          v-model="sortBy"
          class="rounded-lg border border-line bg-surface-2/70 px-2.5 py-2 text-xs font-medium text-ink"
          aria-label="排序方式"
        >
          <option value="name">按名称排序</option>
          <option value="recent">按最近发布排序</option>
        </select>

        <fieldset class="flex rounded-lg border border-line bg-surface-2/70 p-0.5">
          <legend class="sr-only">视图切换</legend>
          <button
            type="button"
            class="grid size-7 place-items-center rounded-md transition-colors"
            :class="
              layout === 'grid'
                ? 'bg-surface text-accent shadow-sm ring-1 ring-line'
                : 'text-muted hover:text-ink'
            "
            :aria-pressed="layout === 'grid'"
            title="卡片视图"
            aria-label="卡片视图"
            @click="layout = 'grid'"
          >
            <LayoutGrid :size="14" />
          </button>
          <button
            type="button"
            class="grid size-7 place-items-center rounded-md transition-colors"
            :class="
              layout === 'list'
                ? 'bg-surface text-accent shadow-sm ring-1 ring-line'
                : 'text-muted hover:text-ink'
            "
            :aria-pressed="layout === 'list'"
            title="同维度列表视图"
            aria-label="同维度列表视图"
            @click="layout = 'list'"
          >
            <List :size="14" />
          </button>
        </fieldset>
      </div>

      <button
        type="button"
        class="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-muted transition-colors hover:border-accent/30 hover:bg-accent-soft hover:text-accent"
        :class="tab === 'catalog' ? 'ml-auto xl:ml-0' : 'ml-auto'"
        :disabled="busy"
        title="重新从服务端拉取当前空间数据"
        @click="emit('refresh')"
      >
        <RefreshCw :size="13" :class="{ 'animate-spin': busy }" />
        刷新
      </button>
    </div>

    <div
      v-if="tab === 'catalog'"
      class="mt-2.5 flex items-center gap-2.5 border-t border-line/80 pt-2"
    >
      <span class="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-muted">
        <SlidersHorizontal :size="12" class="text-accent" />
        标签
      </span>
      <div
        class="min-w-0 flex-1 overflow-x-auto py-0.5 [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin]"
      >
        <SkillTagPicker
          v-model="tags"
          :options="tagOptions"
          :counts="tagCounts"
          legend="按标签筛选（全部匹配）"
          compact
          nowrap
        />
      </div>
      <button
        v-if="activeFilterCount"
        type="button"
        class="shrink-0 text-[11px] font-medium text-muted hover:text-bad"
        @click="clearFilters"
      >
        清空全部筛选（{{ activeFilterCount }}）
      </button>
    </div>
  </section>
</template>
