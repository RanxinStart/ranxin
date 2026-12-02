<script setup lang="ts">
import { FolderOpen } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import StatusTag from "@/components/base/StatusTag.vue";
import { formatDay } from "@/lib/format";
import type { ProjectSummary } from "@/types/workbench";

const props = defineProps<{ project: ProjectSummary }>();

const coverUnavailable = ref(false);
watch(
  () => props.project.cover?.url,
  () => {
    coverUnavailable.value = false;
  },
);
const visibleVersions = computed(() => props.project.versions.slice(0, 4));
const moreVersions = computed(() => Math.max(0, props.project.versions.length - 4));
</script>

<template>
  <RouterLink
    :to="`/projects/${project.id}`"
    class="panel group flex min-w-0 flex-col overflow-hidden transition-colors hover:border-accent/45"
  >
    <div class="relative aspect-[16/10] overflow-hidden bg-paper-deep/70">
      <img
        v-if="project.cover && !coverUnavailable"
        :src="project.cover.url"
        :alt="project.cover.title"
        loading="lazy"
        @error="coverUnavailable = true"
        class="h-full w-full object-contain p-2 transition-transform duration-500 group-hover:scale-[1.015]"
      >
      <div
        v-else
        class="grid h-full place-items-center bg-linear-to-br from-accent-soft to-paper-deep"
        aria-hidden="true"
      >
        <FolderOpen :size="42" :stroke-width="1.1" class="text-accent/45" />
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
        <h3 class="text-base leading-snug font-semibold text-ink">{{ project.title }}</h3>
        <span class="shrink-0 font-mono text-[10px] text-ink-soft">
          <time :datetime="project.updatedAt" :title="project.updatedAt">{{
            formatDay(project.updatedAt)
          }}</time>
        </span>
      </div>
      <p class="truncate font-mono text-[10px] text-ink-soft" :title="project.id">
        {{ project.id }}
      </p>
      <div class="flex flex-wrap gap-1.5">
        <span
          v-for="version in visibleVersions"
          :key="version.key"
          class="rounded bg-paper-deep px-1.5 py-0.5 font-mono text-[10px] text-ink-soft"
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
