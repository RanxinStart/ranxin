<script setup lang="ts">
import { Trash2, Unlink } from "@lucide/vue";
import { computed, inject } from "vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import type { ContextAction } from "@/components/base/contextMenu";
import type { ArtifactView } from "@/types/workbench";
import { requestStudioRemoval, studioRemovalMode } from "./studioResourceManagement";

const props = defineProps<{ artifact?: ArtifactView | null }>();
const request = inject(requestStudioRemoval, undefined);
const mode = computed(() => studioRemovalMode(props.artifact));
const items = computed<ContextAction[]>(() => {
  if (!request || !mode.value) return [];
  const missing = mode.value === "missing";
  return [
    {
      id: "studio-remove",
      label: missing ? "清理缺失登记…" : "移至回收站…",
      icon: missing ? Unlink : Trash2,
      danger: true,
      data: { "data-studio-remove-menu-item": "" },
      select,
    },
  ];
});

function select() {
  if (props.artifact) request?.(props.artifact);
}
</script>

<template>
  <AppContextMenu label="创作资源操作" :items="items">
    <slot />
  </AppContextMenu>
</template>
