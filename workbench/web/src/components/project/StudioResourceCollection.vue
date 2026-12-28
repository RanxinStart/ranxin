<script setup lang="ts">
import { ArrowUpRight, Braces, Code2, FileText, Image, Video } from "@lucide/vue";
import AppButton from "@/components/base/AppButton.vue";
import WorkbenchLink from "@/components/base/WorkbenchLink.vue";
import { canPreviewArtifact } from "@/lib/artifact-preview";
import type { ArtifactView } from "@/types/workbench";
import { type StudioAsset, studioKindLabels } from "./creativeProjectModel";
import { availableFile } from "./projectResources";
import StudioResourceActions from "./StudioResourceActions.vue";
import StudioResourceMenu from "./StudioResourceMenu.vue";

defineProps<{ assets: StudioAsset[]; projectId: string; cards: boolean; filtered: boolean }>();
const emit = defineEmits<{
  locate: [key: string];
  open: [artifact: ArtifactView, trigger: EventTarget | null];
}>();
function htmlEntry(artifact: ArtifactView) {
  return availableFile(artifact) && artifact.kind === "html" && Boolean(artifact.fileUrl);
}
function previewable(artifact: ArtifactView) {
  return availableFile(artifact) && canPreviewArtifact(artifact);
}
const icons = { image: Image, svg: Image, html: Code2, json: Braces, video: Video, file: FileText };
</script>

<template>
  <p v-if="!assets.length" class="p-6 text-center text-sm text-ink-soft" role="status">
    {{ filtered ? "没有匹配的资源。" : "暂无已登记资源。" }}
  </p>
  <ul
    v-else
    :class="cards ? 'flex flex-wrap items-stretch gap-3 p-3' : 'divide-y divide-line px-3'"
  >
    <StudioResourceMenu
      v-for="entry in assets"
      :key="entry.key"
      :artifact="entry.artifact"
      @open="(asset, trigger) => emit('open', asset, trigger)"
    >
      <li
        :data-studio-resource="entry.key"
        :class="
          cards
            ? 'flex flex-[1_1_13.5rem] min-w-[min(13.5rem,100%)] max-w-[19rem] flex-col gap-1.5 rounded-xl border border-line bg-surface p-2.5'
            : 'flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1 py-2.5'
        "
      >
        <template v-if="cards">
          <WorkbenchLink
            v-if="htmlEntry(entry.artifact)"
            :href="entry.artifact.fileUrl"
            :aria-label="'打开 HTML：' + entry.title"
            class="grid aspect-[2/1] w-full place-items-center overflow-hidden rounded-lg bg-paper-deep/65 text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
            ><Code2 :size="27" aria-hidden="true" /></WorkbenchLink
          >
          <button
            v-else-if="previewable(entry.artifact)"
            type="button"
            :aria-label="'预览：' + entry.title"
            class="grid aspect-[2/1] w-full place-items-center overflow-hidden rounded-lg bg-paper-deep/65 text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
            @click="emit('open', entry.artifact, $event.currentTarget)"
          >
            <img
              v-if="entry.artifact.previewUrl"
              :src="entry.artifact.previewUrl"
              alt=""
              loading="lazy"
              class="h-full min-h-0 w-full object-contain"
            >
            <component v-else :is="icons[entry.artifact.kind]" :size="27" aria-hidden="true" />
          </button>
          <div
            v-else
            class="grid aspect-[2/1] w-full place-items-center overflow-hidden rounded-lg bg-paper-deep/65 text-ink-soft"
          >
            <component :is="icons[entry.artifact.kind]" :size="27" aria-hidden="true" />
          </div>
        </template>
        <span
          v-else
          class="grid size-8 shrink-0 place-items-center rounded-md bg-accent-soft text-accent"
        >
          <component :is="icons[entry.artifact.kind]" :size="16" aria-hidden="true" />
        </span>
        <div class="min-w-0 flex-1" :class="cards ? 'pb-1' : 'basis-40'">
          <WorkbenchLink
            v-if="htmlEntry(entry.artifact)"
            :href="entry.artifact.fileUrl"
            class="block max-w-full truncate rounded text-left text-[13px] font-semibold hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
            :title="entry.title"
            >{{
              entry.title
            }}</WorkbenchLink
          >
          <button
            v-else-if="previewable(entry.artifact)"
            type="button"
            class="block max-w-full truncate rounded text-left text-[13px] font-semibold hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
            :title="entry.title"
            @click="emit('open', entry.artifact, $event.currentTarget)"
          >
            {{ entry.title }}
          </button>
          <p v-else class="truncate text-[13px] font-semibold" :title="entry.title">
            {{ entry.title }}
          </p>
          <p class="mt-0.5 truncate text-[11px] text-ink-soft" :title="entry.artifact.path">
            <template v-if="entry.unmapped"
              >{{ entry.directory }} · {{ studioKindLabels[entry.artifact.kind] }}</template
            >
            <template v-else
              >{{ entry.groupTitle }} · {{ studioKindLabels[entry.artifact.kind] }}</template
            >
            <span v-if="entry.artifact.storage === 'pending'" class="text-ochre"> · 待落盘</span>
            <span v-else-if="entry.artifact.fileState === 'missing'" class="text-ochre">
              · 文件缺失</span
            >
            <span v-else-if="entry.artifact.fileState === 'unavailable'" class="text-ochre">
              · 暂不可用</span
            >
          </p>
          <p
            v-if="entry.description"
            class="mt-0.5 truncate text-[11px] text-ink-soft"
            :title="entry.description"
          >
            {{ entry.description }}
          </p>
        </div>
        <div class="flex min-w-0 flex-wrap items-start gap-1">
          <StudioResourceActions
            :artifact="entry.artifact"
            :project-id="projectId"
            compact
            @open="(asset, trigger) => emit('open', asset, trigger)"
          />
          <AppButton
            size="sm"
            variant="ghost"
            icon-label="在拓扑中查看"
            @click="emit('locate', entry.key)"
            ><ArrowUpRight :size="14" aria-hidden="true" /></AppButton
          >
        </div>
      </li>
    </StudioResourceMenu>
  </ul>
</template>
