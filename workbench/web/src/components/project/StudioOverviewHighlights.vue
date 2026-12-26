<script setup lang="ts">
import { Network, Star } from "@lucide/vue";
import { computed, ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import type { ArtifactView } from "@/types/workbench";
import { type StudioAsset, studioImageSource, studioKindLabels } from "./creativeProjectModel";
import StudioOverviewArtwork from "./StudioOverviewArtwork.vue";
import StudioResourceActions from "./StudioResourceActions.vue";

const props = defineProps<{ entries: StudioAsset[]; projectId: string }>();
const expanded = ref(false);
const maxPreviewCount = 4;
const remainingCount = computed(() => props.entries.length - maxPreviewCount);
const visibleEntries = computed(() =>
  (expanded.value ? props.entries : props.entries.slice(0, maxPreviewCount)).map((entry) => ({
    entry,
    hasImage: Boolean(studioImageSource(entry)),
  })),
);
const emit = defineEmits<{
  locate: [key: string];
  open: [artifact: ArtifactView, trigger: EventTarget | null];
}>();
</script>

<template>
  <section
    class="@container/entries min-w-0 rounded-2xl border border-line bg-surface p-3 @min-[620px]/app:p-4"
    data-studio-overview-entries
  >
    <div class="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <h3 class="flex items-center gap-1.5 text-sm font-semibold">
        <Star :size="16" class="text-ochre" aria-hidden="true" />推荐入口
      </h3>
      <div class="flex items-center gap-1.5">
        <span class="text-[11px] text-ink-soft">{{ entries.length }} 项项目精选</span>
        <AppButton
          v-if="remainingCount > 0"
          size="sm"
          variant="ghost"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
          >{{
            expanded ? "收起" : "再看 " + remainingCount + " 项"
          }}</AppButton
        >
      </div>
    </div>
    <ul
      class="grid gap-2.5"
      :class="[
        remainingCount > 0
          ? 'grid-cols-[repeat(auto-fit,minmax(min(100%,max(11.5rem,42%)),1fr))]'
          : 'grid-cols-[repeat(auto-fit,minmax(min(100%,11.5rem),1fr))]',
        expanded ? 'max-h-96 overflow-y-auto overscroll-contain pr-1' : '',
      ]"
    >
      <li
        v-for="{ entry, hasImage } in visibleEntries"
        :key="entry.key"
        :class="
          hasImage
            ? 'flex min-w-0 flex-col rounded-xl border border-line bg-paper/55 p-2.5'
            : 'flex min-w-0 flex-wrap items-start gap-2.5 rounded-xl border border-line bg-paper/55 p-2.5 @min-[39rem]/entries:flex-col @min-[39rem]/entries:flex-nowrap'
        "
        :data-studio-overview-highlight="entry.key"
      >
        <StudioOverviewArtwork
          :entry="entry"
          :icon-size="hasImage ? 32 : 20"
          :class="
            hasImage
              ? 'mb-3 h-[clamp(6.75rem,9cqw,10rem)] w-full bg-linear-to-br from-accent-soft/90 via-paper to-paper-deep'
              : 'size-11 shrink-0 bg-accent-soft'
          "
        />
        <div
          class="min-w-0 max-w-full grow"
          :class="
            hasImage
              ? ''
              : 'basis-32 self-center @min-[39rem]/entries:basis-auto @min-[39rem]/entries:self-stretch'
          "
        >
          <p class="text-[11px] font-medium text-accent">
            {{ studioKindLabels[entry.artifact.kind] }}
            <span v-if="entry.artifact.storage === 'pending'" class="text-ochre"> · 待落盘</span>
          </p>
          <h4 class="mt-0.5 text-[13px] leading-snug font-semibold [overflow-wrap:anywhere]">
            {{ entry.title }}
          </h4>
          <p
            v-if="entry.description"
            class="mt-1 line-clamp-2 text-[12px] leading-relaxed text-ink-soft [overflow-wrap:anywhere]"
            :title="entry.description"
          >
            {{ entry.description }}
          </p>
          <p class="mt-1.5 truncate text-[11px] text-ink-soft" :title="entry.artifact.path">
            {{ entry.groupTitle }} <span aria-hidden="true">/</span>
            <span class="font-mono">{{ entry.filename }}</span>
          </p>
        </div>
        <div
          class="flex flex-wrap items-center gap-1"
          :class="hasImage ? 'mt-2.5' : 'self-center @min-[39rem]/entries:self-start'"
        >
          <StudioResourceActions
            :artifact="entry.artifact"
            :project-id="projectId"
            preview-only
            @open="(asset, trigger) => emit('open', asset, trigger)"
          />
          <AppButton
            size="sm"
            variant="ghost"
            icon-label="在拓扑中查看"
            @click="emit('locate', entry.key)"
            ><Network :size="15" aria-hidden="true" /></AppButton
          >
        </div>
      </li>
    </ul>
  </section>
</template>
