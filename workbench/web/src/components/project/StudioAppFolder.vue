<script setup lang="ts">
import { computed } from "vue";
import AppFolderGrid from "@/components/desktop/AppFolderGrid.vue";
import { studioIconFor } from "@/components/desktop/desktopApps";
import type { ProjectSummary } from "@/types/workbench";

const props = defineProps<{ projects: readonly ProjectSummary[] }>();
const items = computed(() =>
  props.projects.map(({ id, title, pendingCount }) => ({
    path: `/projects/${id}`,
    label: title,
    ...studioIconFor(id),
    hint: pendingCount ? `${pendingCount} 项待落盘` : undefined,
    data: { "data-studio-app": id },
  })),
);
</script>

<template>
  <AppFolderGrid data-studio-folder label="创作 App 文件夹" :items="items" />
</template>
