<script setup lang="ts">
import { RouterLink } from "vue-router";
import AppIcon from "@/components/desktop/AppIcon.vue";
import { studioProjectIcon } from "@/components/desktop/desktopApps";
import type { ProjectSummary } from "@/types/workbench";

defineProps<{ projects: readonly ProjectSummary[] }>();
</script>

<template>
  <nav
    v-if="projects.length"
    aria-label="创作 App 文件夹"
    data-studio-folder
    class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,5.25rem),1fr))] gap-x-2 gap-y-3 rounded-[22px] border border-line bg-surface/70 p-3 sm:p-5"
  >
    <RouterLink
      v-for="project in projects"
      :key="project.id"
      :to="`/projects/${project.id}`"
      :data-studio-app="project.id"
      :title="project.title"
      :aria-label="`打开 ${project.title}`"
      class="group flex min-h-24 min-w-0 flex-col items-center gap-2 rounded-xl px-1 py-2 hover:bg-accent-soft/60 focus-visible:-outline-offset-2"
    >
      <AppIcon
        :app="studioProjectIcon"
        class="[--rx-app-icon-size:52px] motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5 motion-safe:group-active:scale-95"
      />
      <span class="line-clamp-2 text-center text-xs leading-tight font-medium">{{
        project.title
      }}</span>
      <span v-if="project.pendingCount" class="sr-only">{{ project.pendingCount }} 项待落盘</span>
    </RouterLink>
  </nav>
</template>
