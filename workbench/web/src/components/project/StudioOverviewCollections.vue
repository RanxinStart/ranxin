<script setup lang="ts">
import { ArrowUpRight, Layers3 } from "@lucide/vue";
import { computed, ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import type { buildStudioOverview } from "./creativeProjectModel";
import StudioOverviewArtwork from "./StudioOverviewArtwork.vue";

const props = defineProps<{ collections: ReturnType<typeof buildStudioOverview>["collections"] }>();
const expanded = ref(false);
const maxPreviewCount = 6;
const remainingCount = computed(() => props.collections.length - maxPreviewCount);
const visibleCollections = computed(() =>
  expanded.value ? props.collections : props.collections.slice(0, maxPreviewCount),
);
const emit = defineEmits<{ work: [key: string] }>();
</script>

<template>
  <section
    class="min-w-0 rounded-2xl border border-line bg-surface p-3 @min-[620px]/app:p-4"
    data-studio-overview-collections
  >
    <div class="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <h3 class="flex items-center gap-1.5 text-sm font-semibold">
        <Layers3 :size="16" class="text-accent" aria-hidden="true" />作品集合
      </h3>
      <div class="flex items-center gap-1.5">
        <span class="text-[11px] text-ink-soft">{{ collections.length }} 个集合</span>
        <AppButton
          v-if="remainingCount > 0"
          size="sm"
          variant="ghost"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
          >{{
            expanded ? "收起" : "再看 " + remainingCount + " 个"
          }}</AppButton
        >
      </div>
    </div>
    <ul
      class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-2.5"
      :class="expanded ? 'max-h-96 overflow-y-auto overscroll-contain pr-1' : ''"
    >
      <li v-for="{ node, childGroups, cover } in visibleCollections" :key="node.key">
        <button
          type="button"
          class="group flex h-full w-full min-w-0 flex-col items-start rounded-xl border border-line bg-paper/55 p-2.5 text-left hover:border-accent/45 hover:bg-accent-soft/50 @min-[1700px]/app:p-3.5"
          :data-studio-overview-collection="node.key"
          @click="emit('work', node.key)"
        >
          <span class="flex w-full min-w-0 items-start gap-2">
            <StudioOverviewArtwork
              v-if="cover"
              :entry="cover"
              :title="cover.title"
              :icon-size="17"
              class="size-10 shrink-0 bg-paper-deep @min-[1700px]/app:size-14"
            />
            <span
              v-else
              class="grid size-10 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent @min-[1700px]/app:size-14"
            >
              <Layers3 :size="18" aria-hidden="true" />
            </span>
            <span class="min-w-0 grow">
              <span class="block text-[13px] leading-snug font-semibold [overflow-wrap:anywhere]">{{
                node.title
              }}</span>
              <span class="mt-0.5 block text-[11px] text-ink-soft tabular-nums"
                >{{ node.count }} 件资源</span
              >
            </span>
            <ArrowUpRight :size="14" class="shrink-0 text-accent" aria-hidden="true" />
          </span>
          <span
            v-if="node.description"
            class="mt-2 line-clamp-2 text-[12px] leading-relaxed text-ink-soft [overflow-wrap:anywhere]"
            :title="node.description"
            >{{
              node.description
            }}</span
          >
          <span v-if="childGroups.length" class="mt-auto flex w-full flex-wrap gap-1 pt-2">
            <span
              v-for="child in childGroups.slice(0, 3)"
              :key="child.key"
              :title="child.title"
              class="max-w-full truncate rounded-md bg-surface px-1.5 py-0.5 text-[10px] text-ink-soft"
              >{{
                child.title
              }}</span
            >
            <span
              v-if="childGroups.length > 3"
              class="rounded-md px-1 py-0.5 text-[10px] text-ink-soft"
              >+{{ childGroups.length - 3 }} 组</span
            >
          </span>
        </button>
      </li>
    </ul>
  </section>
</template>
