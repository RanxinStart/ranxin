<script setup lang="ts">
import { computed } from "vue";
import AppFolderGrid from "@/components/desktop/AppFolderGrid.vue";
import { studioIconFor, studioProjectId } from "@/components/desktop/desktopApps";
import type { ProjectSummary } from "@/types/workbench";

const props = defineProps<{ projects: readonly ProjectSummary[]; archiveBusy?: boolean }>();
const emit = defineEmits<{ archive: [id: string] }>();
function archive(path: string) {
  const id = studioProjectId(path);
  if (id) emit("archive", id);
}
const items = computed(() =>
  props.projects.map(({ id, title, pendingCount }) => ({
    path: `/projects/${id}`,
    label: title,
    ...studioIconFor(id),
    hint: pendingCount ? `${pendingCount} 项待落盘` : undefined,
    actionLabel: "归档",
    data: { "data-studio-app": id },
  })),
);
</script>

<template>
  <AppFolderGrid
    data-studio-folder
    label="创作 App 文件夹"
    :items="items"
    :action-disabled="archiveBusy"
    @select-action="archive"
  />
</template>
