<script setup lang="ts">
import { Images, Network } from "@lucide/vue";
import AppButton from "@/components/base/AppButton.vue";
import type { ArtifactView } from "@/types/workbench";
import type { StudioAsset } from "./creativeProjectModel";
import StudioOverviewArtwork from "./StudioOverviewArtwork.vue";

defineProps<{ entries: StudioAsset[] }>();
const emit = defineEmits<{
  locate: [key: string];
  open: [artifact: ArtifactView, trigger: EventTarget | null];
}>();
</script>

<template>
  <section
    class="@container/samples min-w-0 rounded-2xl border border-line bg-surface p-3 @min-[620px]/app:p-4"
    data-studio-overview-gallery
  >
    <div class="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <h3 class="flex items-center gap-1.5 text-sm font-semibold">
        <Images :size="16" class="text-accent" aria-hidden="true" />集合图样
      </h3>
      <p class="text-[11px] text-ink-soft">来自作品集合的已登记图像</p>
    </div>
    <ul
      class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2.5 @min-[35rem]/samples:grid-cols-[repeat(auto-fit,minmax(min(100%,11.5rem),1fr))]"
    >
      <li
        v-for="entry in entries"
        :key="entry.key"
        class="flex min-w-0 flex-col rounded-xl border border-line bg-paper/55 p-2"
        :data-studio-overview-sample="entry.key"
      >
        <button
          type="button"
          class="group relative flex w-full min-w-0 flex-1 flex-col items-start gap-2 rounded-lg text-left hover:text-accent"
          :title="entry.title"
          @click="emit('open', entry.artifact, $event.currentTarget)"
        >
          <StudioOverviewArtwork
            :entry="entry"
            :icon-size="25"
            class="h-[clamp(8rem,17cqw,16.5rem)] w-full bg-linear-to-br from-paper via-accent-soft/50 to-paper-deep group-hover:from-accent-soft"
          />
          <span class="block max-w-full truncate px-1 text-[13px] font-semibold">{{
            entry.title
          }}</span>
        </button>
        <div class="flex min-w-0 items-center justify-between gap-1 px-1">
          <span class="min-w-0 truncate text-[11px] text-ink-soft" :title="entry.groupTitle">{{
            entry.groupTitle
          }}</span>
          <AppButton
            size="sm"
            variant="ghost"
            icon-label="在拓扑中查看"
            @click="emit('locate', entry.key)"
            ><Network :size="14" aria-hidden="true" /></AppButton
          >
        </div>
      </li>
    </ul>
  </section>
</template>
