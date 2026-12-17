<script setup lang="ts">
import { Braces, Code2, FileText, Image, Info, Video } from "@lucide/vue";
import { computed } from "vue";
import StatusTag from "@/components/base/StatusTag.vue";
import WorkbenchLink from "@/components/base/WorkbenchLink.vue";
import { availableFile, type ProjectResource } from "@/components/project/projectResources";
import { canPreviewArtifact } from "@/lib/artifact-preview";
import type { ArtifactView } from "@/types/workbench";

const props = defineProps<{ artifact: ProjectResource }>();
defineEmits<{
  open: [artifact: ArtifactView, trigger: EventTarget | null];
  inspect: [artifact: ArtifactView];
}>();
const icons = { html: Code2, json: Braces, file: FileText, image: Image, svg: Image, video: Video };
const available = computed(() => availableFile(props.artifact));
const preview = computed(() => available.value && canPreviewArtifact(props.artifact));
const page = computed(
  () => available.value && props.artifact.kind === "html" && props.artifact.fileUrl,
);
</script>

<template>
  <article
    class="group flex min-w-0 flex-col items-center rounded-xl p-1.5 text-center transition-colors hover:bg-paper focus-within:bg-paper"
  >
    <WorkbenchLink
      v-if="page"
      :href="page"
      external
      class="grid aspect-[3/2] w-full place-items-center rounded-lg bg-accent-soft text-accent"
      :aria-label="'打开页面 ' + artifact.title"
      :title="'打开页面 · ' + artifact.path"
    >
      <Code2 :size="34" aria-hidden="true" />
      <span class="sr-only">打开页面 {{ artifact.title }}</span>
    </WorkbenchLink>
    <button
      v-else
      type="button"
      class="grid aspect-[3/2] w-full place-items-center overflow-hidden rounded-lg bg-paper-deep/60 text-accent"
      :class="preview && artifact.previewUrl ? 'cursor-zoom-in' : ''"
      :aria-label="(preview ? '预览 ' : '查看详情 ') + artifact.title"
      :title="artifact.path"
      @click="preview ? $emit('open', artifact, $event.currentTarget) : $emit('inspect', artifact)"
    >
      <img
        v-if="available && artifact.previewUrl"
        :src="artifact.previewUrl"
        :alt="artifact.title"
        loading="lazy"
        class="h-full min-h-0 w-full object-contain transition-transform duration-300 group-hover:scale-[1.025]"
      >
      <component v-else :is="icons[artifact.kind]" :size="32" aria-hidden="true" />
    </button>
    <div class="mt-1 flex w-full min-w-0 items-center justify-center gap-1">
      <h4 class="min-w-0">
        <button
          type="button"
          class="block w-full truncate text-[13px] font-medium hover:text-accent"
          :title="artifact.title + ' · ' + artifact.path"
          @click="$emit('inspect', artifact)"
        >
          {{ artifact.title }}
        </button>
      </h4>
      <button
        type="button"
        class="shrink-0 rounded text-ink-soft hover:text-accent"
        :aria-label="'查看 ' + artifact.title + ' 的详情'"
        title="查看详情"
        @click="$emit('inspect', artifact)"
      >
        <Info :size="13" />
      </button>
    </div>
    <div class="mt-0.5 flex flex-wrap items-center justify-center gap-1 text-[10px] text-ochre">
      <StatusTag
        :status="artifact.status"
        :pending="artifact.storage === 'pending' || artifact.drift === 'pending'"
        small
      />
      <span v-if="artifact.drift === 'missing'">文件缺失</span>
      <span v-else-if="artifact.drift === 'changed'">内容已变</span>
      <span v-if="artifact.versionConflict">版本标记冲突</span>
      <button
        v-if="available && artifact.kind === 'image' && artifact.fileUrl"
        type="button"
        class="text-accent hover:underline"
        @click="$emit('open', artifact, $event.currentTarget)"
      >
        看原图
      </button>
    </div>
    <p
      v-if="artifact.note"
      class="mt-1 line-clamp-1 w-full break-all text-[11px] text-ink-soft"
      :title="artifact.note"
    >
      {{ artifact.note }}
    </p>
  </article>
</template>
