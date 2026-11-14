<script setup lang="ts">
import { computed } from "vue";
import { RouterLink } from "vue-router";
import StatusTag from "@/components/base/StatusTag.vue";
import { formatDay } from "@/lib/format";
import type { ProjectSummary } from "@/types/workbench";

const props = defineProps<{ project: ProjectSummary }>();

const visibleVersions = computed(() => props.project.versions.slice(0, 4));
const moreVersions = computed(() => Math.max(0, props.project.versions.length - 4));
</script>

<template>
  <RouterLink
    :to="`/projects/${project.id}`"
    class="group flex flex-col border border-line bg-white/55 transition-colors hover:border-ink/40 hover:bg-white/80"
  >
    <div class="relative aspect-[4/3] overflow-hidden bg-paper-deep/70">
      <img
        v-if="project.cover"
        :src="project.cover.url"
        :alt="project.cover.title"
        loading="lazy"
        class="h-full w-full object-contain p-2 transition-transform duration-500 group-hover:scale-[1.015]"
      >
      <div v-else class="flex h-full flex-col items-center justify-center gap-2">
        <span class="font-serif text-4xl text-ink/25">{{ project.title.slice(0, 2) }}</span>
        <span class="font-mono text-[10px] tracking-[0.2em] text-ink/30">NO COVER</span>
      </div>
      <div class="absolute left-2 top-2">
        <StatusTag :status="project.status" small />
      </div>
      <span
        v-if="project.pendingCount > 0"
        class="absolute bottom-2 right-2 border border-dashed border-ink-soft/50 bg-paper/80 px-1.5 py-0.5 font-mono text-[9px] text-ink-soft"
      >
        {{ project.pendingCount }}
        待落盘
      </span>
    </div>
    <div class="flex flex-1 flex-col gap-2 p-4">
      <div class="flex items-baseline justify-between gap-3">
        <h3 class="font-serif text-lg leading-snug text-ink">{{ project.title }}</h3>
        <span class="shrink-0 font-mono text-[10px] text-ink-soft">
          {{ formatDay(project.updatedAt) }}
        </span>
      </div>
      <p class="font-mono text-[10px] tracking-wide text-ink-soft">{{ project.id }}</p>
      <div class="flex flex-wrap gap-1.5">
        <span
          v-for="version in visibleVersions"
          :key="version.key"
          class="border border-line px-1.5 py-0.5 font-mono text-[10px] text-ink-soft"
        >
          {{ version.label }}
        </span>
        <span v-if="moreVersions > 0" class="px-1 py-0.5 font-mono text-[10px] text-ink-soft">
          +{{ moreVersions }}
        </span>
      </div>
      <p class="mt-auto pt-1 font-mono text-[10px] text-ink-soft">
        {{ project.artifactCount }} 件资源 · {{ project.versionCount }} 个版本 ·
        {{ project.snapshotCount }} 份快照
      </p>
    </div>
  </RouterLink>
</template>
