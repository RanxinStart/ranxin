<script setup lang="ts">
import { Braces, Eye } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { errorMessage, revealArtifact } from "@/api";
import StatusTag from "@/components/base/StatusTag.vue";
import WorkbenchLink from "@/components/base/WorkbenchLink.vue";
import { availableFile, type ProjectResource } from "@/components/project/projectResources";
import { canPreviewArtifact } from "@/lib/artifact-preview";
import type { ArtifactView } from "@/types/workbench";

const props = defineProps<{ artifact: ProjectResource; projectId: string }>();
defineEmits<{ open: [artifact: ArtifactView, trigger: EventTarget | null] }>();

const available = computed(() => availableFile(props.artifact));
const title = ref<HTMLElement | null>(null);
const revealing = ref(false);
const revealMessage = ref("");
watch(
  () => props.artifact.id,
  () => {
    revealMessage.value = "";
  },
);

async function revealFile(): Promise<void> {
  const id = props.artifact.id;
  revealing.value = true;
  revealMessage.value = "";
  try {
    await revealArtifact(props.projectId, id);
    if (props.artifact.id === id) revealMessage.value = "已请求资源管理器定位文件";
  } catch (error) {
    if (props.artifact.id === id) revealMessage.value = errorMessage(error);
  } finally {
    revealing.value = false;
  }
}

defineExpose({ focusTitle: () => title.value?.focus() });
</script>

<template>
  <article class="min-w-0 rounded-xl bg-paper/65 p-3">
    <div class="flex flex-wrap items-center gap-2">
      <h3 ref="title" tabindex="-1" class="min-w-0 break-all text-sm font-semibold">
        {{ artifact.title }}
      </h3>
      <StatusTag
        :status="artifact.status"
        :pending="artifact.storage === 'pending' || artifact.drift === 'pending'"
        small
      />
    </div>
    <p class="mt-1 break-all text-xs text-ink-soft">{{ artifact.path }}</p>
    <p v-if="artifact.note" class="mt-3 whitespace-pre-wrap break-all text-[13px]">
      {{ artifact.note }}
    </p>
    <p v-if="artifact.drift === 'missing'" class="mt-2 text-xs text-ochre">当前文件缺失</p>
    <p v-else-if="artifact.drift === 'changed'" class="mt-2 text-xs text-ochre">当前文件内容已变</p>
    <p v-if="artifact.versionConflict" class="mt-2 text-xs text-ochre">版本标记冲突</p>
    <button
      v-if="artifact.previewUrl && available"
      type="button"
      class="mt-3 block max-h-64 w-full cursor-zoom-in overflow-hidden rounded-lg bg-paper-deep/60"
      :aria-label="`预览 ${artifact.title}`"
      @click="$emit('open', artifact, $event.currentTarget)"
    >
      <img
        :src="artifact.previewUrl"
        :alt="artifact.title"
        class="mx-auto max-h-64 object-contain"
        loading="lazy"
      >
    </button>
    <div v-if="artifact.fileUrl && available" class="mt-3">
      <button
        v-if="canPreviewArtifact(artifact)"
        type="button"
        class="btn-quiet"
        @click="$emit('open', artifact, $event.currentTarget)"
      >
        <component :is="artifact.kind === 'json' ? Braces : Eye" :size="15" aria-hidden="true" />
        {{
          artifact.kind === "file" || artifact.kind === "json" || artifact.kind === "html"
            ? "预览文本"
            : artifact.kind === "svg"
              ? "预览 SVG"
              : artifact.kind === "video"
                ? "播放视频"
                : "预览图片"
        }}
      </button>
      <WorkbenchLink
        v-if="artifact.kind === 'html'"
        :href="artifact.fileUrl"
        external
        class="btn-quiet"
      >
        打开页面
      </WorkbenchLink>
      <template
        v-if="
          artifact.kind === 'file' ||
          artifact.kind === 'json' ||
          artifact.kind === 'svg' ||
          artifact.kind === 'video'
        "
      >
        <button
          type="button"
          class="text-left text-sm text-accent hover:underline"
          :class="canPreviewArtifact(artifact) ? 'ml-2' : ''"
          :disabled="revealing"
          @click="revealFile"
        >
          {{ revealing ? "正在请求…" : "打开文件位置" }}
        </button>
        <p v-if="revealMessage" class="mt-1 text-xs text-ink-soft" role="status">
          {{ revealMessage }}
        </p>
      </template>
    </div>
    <p
      v-else-if="artifact.storage === 'pending' || artifact.drift === 'pending'"
      class="mt-3 text-xs text-ink-soft"
    >
      待落盘，暂无文件
    </p>
  </article>
</template>
