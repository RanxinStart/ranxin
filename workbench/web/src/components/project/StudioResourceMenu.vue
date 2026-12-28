<script setup lang="ts">
import { FileCode2, FolderOpen, Trash2, Unlink } from "@lucide/vue";
import { computed, inject } from "vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import type { ContextAction } from "@/components/base/contextMenu";
import { textViewerSource } from "@/lib/textViewer";
import type { ArtifactView } from "@/types/workbench";
import { availableFile } from "./projectResources";
import {
  requestStudioLocation,
  requestStudioRemoval,
  studioRemovalMode,
} from "./studioResourceManagement";

const props = defineProps<{ artifact?: ArtifactView | null; folder?: { artifactIds: string[] } }>();
const emit = defineEmits<{ open: [artifact: ArtifactView, trigger: EventTarget | null] }>();
const location = inject(requestStudioLocation, undefined);
const request = inject(requestStudioRemoval, undefined);
const mode = computed(() => studioRemovalMode(props.artifact));
const items = computed<ContextAction[]>(() => {
  const actions: ContextAction[] = [];
  const artifact = props.artifact;
  const folder = props.folder;
  if (artifact && textViewerSource(artifact)) {
    actions.push({
      id: "studio-preview-text",
      label: artifact.kind === "html" ? "查看 HTML 源码" : "预览文本",
      icon: FileCode2,
      select: () => emit("open", artifact, null),
    });
  }
  if (location && artifact && availableFile(artifact)) {
    actions.push({
      id: "studio-reveal-file",
      label: "打开文件位置",
      icon: FolderOpen,
      select: () => location({ artifactId: artifact.id }),
    });
  } else if (location && folder) {
    actions.push({
      id: "studio-reveal-folder",
      label: "打开文件夹位置",
      icon: FolderOpen,
      select: () => location(folder),
    });
  }
  if (!request || !mode.value) return actions;
  const missing = mode.value === "missing";
  actions.push({
    id: "studio-remove",
    label: missing ? "清理缺失登记…" : "移至回收站…",
    icon: missing ? Unlink : Trash2,
    danger: true,
    separatorBefore: actions.length > 0,
    data: { "data-studio-remove-menu-item": "" },
    select,
  });
  return actions;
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
