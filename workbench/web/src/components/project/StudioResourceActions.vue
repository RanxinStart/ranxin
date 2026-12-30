<script setup lang="ts">
import { Code2, Copy, Eye, FolderOpen, Unlink } from "@lucide/vue";
import { computed, inject, ref, watch } from "vue";
import { errorMessage, revealArtifact } from "@/api";
import AppButton from "@/components/base/AppButton.vue";
import WorkbenchLink from "@/components/base/WorkbenchLink.vue";
import { useDesktopClipboard } from "@/composables/useDesktopClipboard";
import { canPreviewArtifact } from "@/lib/artifact-preview";
import type { ArtifactView } from "@/types/workbench";
import { availableFile } from "./projectResources";
import { requestStudioRemoval } from "./studioResourceManagement";

const props = defineProps<{
  artifact: ArtifactView;
  projectId: string;
  compact?: boolean;
  previewOnly?: boolean;
}>();
const emit = defineEmits<{ open: [artifact: ArtifactView, trigger: EventTarget | null] }>();
const { copy, copied, isSupported } = useDesktopClipboard();
const requestRemoval = inject(requestStudioRemoval, undefined);
const available = computed(() => Boolean(props.artifact.fileUrl && availableFile(props.artifact)));
const busy = ref(false);
const message = ref("");
watch(
  () => props.artifact.id,
  () => {
    message.value = "";
  },
);

async function reveal() {
  if (busy.value || !available.value) return;
  const id = props.artifact.id;
  busy.value = true;
  message.value = "";
  try {
    await revealArtifact(props.projectId, id);
    if (props.artifact.id === id) message.value = "已请求定位此文件";
  } catch (error) {
    if (props.artifact.id === id) message.value = errorMessage(error);
  } finally {
    busy.value = false;
  }
}

async function copyPath() {
  try {
    if (!(await copy(`workbench/projects/${props.projectId}/${props.artifact.path}`)))
      throw new Error("复制失败");
  } catch {
    message.value = "无法复制相对路径";
  }
}
</script>

<template>
  <div class="flex min-w-0 flex-wrap items-center gap-1.5">
    <WorkbenchLink
      v-if="available && artifact.kind === 'html'"
      :href="artifact.fileUrl"
      class="app-button"
      data-variant="primary"
      data-size="sm"
      ><Code2 :size="14" aria-hidden="true" />打开 HTML</WorkbenchLink
    >
    <AppButton
      v-else-if="available && canPreviewArtifact(artifact)"
      size="sm"
      variant="primary"
      @click="emit('open', artifact, $event.currentTarget)"
    >
      <Eye :size="14" aria-hidden="true" />
      {{
        artifact.kind === "video"
          ? "播放视频"
          : artifact.kind === "image" || artifact.kind === "svg"
            ? "查看图片"
            : "预览文本"
      }}
    </AppButton>
    <AppButton
      v-if="!previewOnly && available"
      size="sm"
      :icon-label="compact ? '打开文件位置' : undefined"
      :busy="busy"
      @click="reveal"
    >
      <FolderOpen :size="14" aria-hidden="true" />
      <span v-if="!compact">文件位置</span>
    </AppButton>
    <AppButton
      v-if="!previewOnly && isSupported"
      size="sm"
      variant="ghost"
      :icon-label="copied ? '已复制相对路径' : '复制相对路径'"
      @click="copyPath"
      ><Copy :size="13" aria-hidden="true" /></AppButton
    >
    <AppButton
      v-if="!previewOnly && requestRemoval && artifact.fileState === 'missing'"
      size="sm"
      variant="ghost"
      @click="requestRemoval(artifact)"
      ><Unlink :size="14" aria-hidden="true" />清理缺失登记…</AppButton
    >
    <span
      v-if="message || copied"
      role="status"
      class="w-full truncate text-[10px] text-ink-soft"
      :title="message"
    >
      {{ message || "已复制相对路径" }}
    </span>
  </div>
</template>
