<script setup lang="ts">
import { PackageSearch } from "@lucide/vue";
import SkillReleaseCards from "@/components/skill/SkillReleaseCards.vue";
import SkillReleaseRows from "@/components/skill/SkillReleaseRows.vue";
import type { CatalogLayout, ReleaseDto, TagDto } from "@/types/skill";

defineProps<{
  releases: ReleaseDto[];
  totalCount: number;
  activeFilterCount: number;
  loaded: boolean;
  busy: boolean;
  layout: CatalogLayout;
  selected: string;
  tagOptions: TagDto[];
  copiedKey: string;
}>();
const emit = defineEmits<{
  select: [name: string];
  copy: [release: ReleaseDto];
  clearFilters: [];
}>();
</script>

<template>
  <section aria-label="已发布技能目录">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted">
      <p>
        显示 <span class="font-mono font-semibold text-ink">{{ releases.length }}</span> /
        <span class="font-mono">{{ totalCount }}</span> 个默认发布版本
      </p>
      <p v-if="activeFilterCount">已启用实时筛选 · 匹配当前空间</p>
    </div>

    <div v-if="!loaded && busy" role="status" aria-label="正在加载技能" class="skill-card-grid">
      <div v-for="n in 6" :key="n" class="surface-panel h-60 animate-pulse bg-soft/40" />
    </div>

    <div v-else-if="loaded && !releases.length" class="surface-panel px-6 py-14 text-center">
      <span class="mx-auto grid size-12 place-items-center rounded-2xl bg-soft text-muted">
        <PackageSearch :size="24" />
      </span>
      <h2 class="mt-4 text-base font-semibold">
        {{ activeFilterCount ? "没有匹配当前筛选条件的技能" : "当前空间还没有已发布技能" }}
      </h2>
      <p class="mt-1.5 text-xs text-muted">
        {{
          activeFilterCount
            ? "尝试减少标签条件或更换搜索关键词。"
            : "可切换到草稿页上传并发布第一个技能包。"
        }}
      </p>
      <button
        v-if="activeFilterCount"
        type="button"
        class="mt-5 rounded-lg border border-accent/30 bg-accent-soft px-4 py-2 text-xs font-semibold text-accent hover:border-accent/60"
        @click="emit('clearFilters')"
      >
        清空筛选条件
      </button>
    </div>

    <SkillReleaseCards
      v-else-if="layout === 'grid'"
      :releases="releases"
      :tag-options="tagOptions"
      :selected="selected"
      :busy="busy"
      :copied-key="copiedKey"
      @select="emit('select', $event)"
      @copy="emit('copy', $event)"
    />
    <SkillReleaseRows
      v-else
      :releases="releases"
      :tag-options="tagOptions"
      :selected="selected"
      :busy="busy"
      :copied-key="copiedKey"
      @select="emit('select', $event)"
      @copy="emit('copy', $event)"
    />
  </section>
</template>
