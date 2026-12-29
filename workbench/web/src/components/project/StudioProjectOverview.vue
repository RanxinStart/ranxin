<script setup lang="ts">
import {
  ArrowRight,
  Boxes,
  Clock3,
  Files,
  Layers3,
  LayoutDashboard,
  Library,
  Network,
} from "@lucide/vue";
import { computed } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import DashboardGrid from "@/components/desktop/DashboardGrid.vue";
import type { DashboardCard } from "@/components/desktop/dashboardGrid";
import { formatDateTime, formatDay } from "@/lib/format";
import type { ArtifactKind, ArtifactView } from "@/types/workbench";
import CopyInstruction from "./CopyInstruction.vue";
import { buildStudioOverview, type StudioModel, studioKindLabels } from "./creativeProjectModel";
import StudioOverviewCollections from "./StudioOverviewCollections.vue";
import StudioOverviewGallery from "./StudioOverviewGallery.vue";
import StudioOverviewHighlights from "./StudioOverviewHighlights.vue";

const props = defineProps<{ model: StudioModel; projectId: string }>();
const emit = defineEmits<{
  locate: [key: string];
  work: [key: string];
  list: [];
  brief: [];
  filter: [kind: ArtifactKind];
  open: [artifact: ArtifactView, trigger: EventTarget | null];
}>();
const dashboard = computed(() => buildStudioOverview(props.model));
const cards = computed<DashboardCard[]>(() => {
  const { collections, samples, kinds, relationships, recent } = dashboard.value;
  const count = props.model.highlights.length;
  const result: DashboardCard[] = [];
  if (count)
    result.push({
      key: "featured",
      size: count > 4 ? "2x2" : count > 1 ? "2x1" : "1x1",
    });
  if (collections.length)
    result.push({
      key: "collections",
      size: collections.length > 5 ? "2x2" : collections.length > 1 ? "2x1" : "1x1",
    });
  if (samples.length)
    result.push({
      key: "gallery",
      size: samples.length > 3 ? "2x2" : samples.length > 2 ? "2x1" : "1x2",
    });
  if (kinds.length) result.push({ key: "kinds", size: "1x1" });
  if (relationships.length) result.push({ key: "relations", size: "1x1" });
  if (recent.length) result.push({ key: "recent", size: recent.length === 4 ? "2x1" : "1x1" });
  return result;
});
const metrics = computed(() => [
  { label: "资源登记", value: props.model.assets.length, icon: Files },
  { label: "作品集合", value: props.model.works.length, icon: Layers3 },
  { label: "资源类型", value: dashboard.value.kinds.length, icon: Boxes },
]);
</script>

<template>
  <div
    class="flex grow flex-col gap-3.5 bg-paper/80 p-2.5 @min-[620px]/app:gap-4 @min-[620px]/app:p-4 @min-[1000px]/app:p-5"
    data-studio-overview
  >
    <header
      class="grid min-w-0 items-center gap-4 rounded-2xl border border-accent/20 bg-linear-to-br from-accent-soft via-surface to-surface p-4 @min-[760px]/app:grid-cols-[minmax(0,1fr)_minmax(17rem,0.58fr)] @min-[1000px]/app:px-6"
    >
      <div class="min-w-0">
        <p class="flex items-center gap-1.5 text-[11px] font-semibold text-accent">
          <LayoutDashboard :size="14" aria-hidden="true" />创作项目 · 概览看板
        </p>
        <h2
          class="mt-1.5 text-xl leading-tight font-semibold [overflow-wrap:anywhere] @min-[900px]/app:text-[28px] @min-[1700px]/app:text-[34px]"
        >
          {{ model.root.title }}
        </h2>
        <p
          v-if="model.root.description"
          class="mt-2 max-w-[52rem] whitespace-pre-line text-[13px] leading-relaxed text-ink-soft [overflow-wrap:anywhere]"
        >
          {{ model.root.description }}
        </p>
        <div class="mt-3 flex flex-wrap gap-1.5">
          <AppButton size="sm" variant="primary" @click="emit('list')"
            >浏览全部资源<ArrowRight :size="14" aria-hidden="true" /></AppButton
          >
          <AppButton size="sm" variant="ghost" @click="emit('brief')">项目说明</AppButton>
          <CopyInstruction
            v-if="model.overviewCopy"
            :key="projectId"
            :label="model.overviewCopy.label"
            :instruction="model.overviewCopy.text"
            :include-desktop-endpoint="false"
            button-class="btn-quiet inline-flex items-center gap-1.5 text-xs"
            data-studio-overview-copy
          />
        </div>
      </div>

      <dl
        class="flex flex-wrap items-stretch justify-start gap-1.5 @min-[760px]/app:justify-end @min-[1000px]/app:gap-2"
      >
        <div
          v-for="metric in metrics"
          :key="metric.label"
          class="flex flex-[1_1_4.25rem] min-w-[min(4.25rem,100%)] max-w-32 flex-col items-start gap-1 rounded-xl border border-line bg-surface/85 px-2.5 py-2.5 @min-[400px]/app:px-3 @min-[1700px]/app:max-w-44 @min-[1700px]/app:px-4 @min-[1700px]/app:py-3.5"
        >
          <dt class="flex items-center gap-1 text-[11px] whitespace-nowrap text-ink-soft">
            <component
              :is="metric.icon"
              :size="13"
              class="hidden text-accent @min-[400px]/app:block"
              aria-hidden="true"
            />{{ metric.label }}
          </dt>
          <dd class="text-xl leading-none font-semibold tabular-nums @min-[1700px]/app:text-[29px]">
            {{ metric.value }}
          </dd>
        </div>
      </dl>
    </header>

    <DashboardGrid v-if="cards.length" :cards="cards">
      <template #featured>
        <StudioOverviewHighlights
          :key="projectId"
          :entries="model.highlights"
          :project-id="projectId"
          @locate="(key) => emit('locate', key)"
          @open="(asset, trigger) => emit('open', asset, trigger)"
        />
      </template>
      <template #collections>
        <StudioOverviewCollections
          :key="projectId"
          :collections="dashboard.collections"
          @work="(key) => emit('work', key)"
        />
      </template>
      <template #gallery>
        <StudioOverviewGallery
          :entries="dashboard.samples"
          @open="(asset, trigger) => emit('open', asset, trigger)"
          @locate="(key) => emit('locate', key)"
        />
      </template>
      <template #kinds>
        <section class="min-w-0 rounded-2xl border border-line bg-surface p-3 @min-[620px]/app:p-4">
          <div class="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <h3 class="flex items-center gap-1.5 text-sm font-semibold">
              <Library :size="16" class="text-accent" aria-hidden="true" />资源构成
            </h3>
            <p v-if="dashboard.pendingCount" class="text-[11px] text-ochre">
              {{ dashboard.pendingCount }} 件待落盘
            </p>
          </div>
          <ul class="space-y-0.5">
            <li v-for="item in dashboard.kinds" :key="item.kind">
              <button
                type="button"
                class="flex w-full min-w-0 items-center gap-2 rounded-lg px-1.5 py-1.5 text-left hover:bg-accent-soft/60"
                :aria-label="`浏览${studioKindLabels[item.kind]}，${item.count} 件`"
                :data-studio-overview-kind="item.kind"
                @click="emit('filter', item.kind)"
              >
                <span class="min-w-[5em] shrink-0 text-xs text-ink-soft">{{
                  studioKindLabels[item.kind]
                }}</span>
                <span class="h-1.5 min-w-3 grow rounded-full bg-paper-deep" aria-hidden="true">
                  <span
                    class="block h-full rounded-full bg-accent/60"
                    :style="{ width: `${item.percent}%` }"
                  ></span>
                </span>
                <span class="min-w-[3ch] text-right text-xs font-semibold tabular-nums">{{
                  item.count
                }}</span>
              </button>
            </li>
          </ul>
          <p
            v-if="dashboard.unmappedCount"
            class="mt-2 border-t border-line pt-2 text-[11px] text-ink-soft"
          >
            {{ dashboard.unmappedCount }} 件尚未归入集合，可在资源列表查看。
          </p>
        </section>
      </template>
      <template #relations>
        <section
          class="min-w-0 rounded-2xl border border-line bg-surface p-3 @min-[620px]/app:p-4"
          data-studio-overview-relations
        >
          <div class="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <h3 class="flex items-center gap-1.5 text-sm font-semibold">
              <Network :size="16" class="text-accent" aria-hidden="true" />作品关联
            </h3>
            <span class="text-[11px] text-ink-soft">{{ model.relations.length }} 条已登记</span>
          </div>
          <ul class="divide-y divide-line">
            <li
              v-for="{ relation, source, target } in dashboard.relationships"
              :key="JSON.stringify(relation)"
            >
              <button
                type="button"
                class="group flex w-full min-w-0 flex-col items-start gap-0.5 rounded-lg px-1.5 py-1.5 text-left hover:bg-accent-soft/60"
                :title="`${source} → ${target}`"
                @click="emit('locate', relation.from)"
              >
                <span class="text-[10px] font-medium text-accent">{{ relation.label }}</span>
                <span class="flex w-full min-w-0 items-center gap-1.5 text-[12px] text-ink-soft">
                  <span class="min-w-0 truncate font-medium text-ink">{{ source }}</span>
                  <ArrowRight :size="12" class="shrink-0 text-accent" aria-hidden="true" />
                  <span class="min-w-0 truncate">{{ target }}</span>
                </span>
              </button>
            </li>
          </ul>
        </section>
      </template>
      <template #recent>
        <section
          class="@container/recent min-w-0 rounded-2xl border border-line bg-surface p-3 @min-[620px]/app:p-4"
        >
          <h3 class="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <Clock3 :size="16" class="text-accent" aria-hidden="true" />最近更新
          </h3>
          <ul class="grid gap-x-3 gap-y-0.5 @min-[32rem]/recent:grid-cols-2">
            <li v-for="entry in dashboard.recent" :key="entry.key" class="min-w-0">
              <button
                type="button"
                class="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg px-1.5 py-1.5 text-left hover:bg-accent-soft/60"
                :title="entry.title"
                :data-studio-overview-recent="entry.key"
                @click="emit('locate', entry.key)"
              >
                <span class="min-w-0">
                  <span class="block truncate text-[12px] font-medium">{{ entry.title }}</span>
                  <span class="block truncate text-[10px] text-ink-soft"
                    >{{ entry.groupTitle }} · {{ studioKindLabels[entry.artifact.kind] }}</span
                  >
                </span>
                <time
                  :datetime="entry.artifact.updatedAt"
                  :title="formatDateTime(entry.artifact.updatedAt)"
                  class="text-[10px] text-ink-soft tabular-nums"
                  >{{
                    formatDay(entry.artifact.updatedAt)
                  }}</time
                >
              </button>
            </li>
          </ul>
        </section>
      </template>
    </DashboardGrid>
    <p
      v-if="!model.highlights.length && !dashboard.collections.length"
      class="px-1 text-[13px] text-ink-soft"
    >
      {{
        model.viewStatus === "ready"
          ? "此项目尚未配置推荐入口和作品集合。"
          : "此项目没有可用的展示配置，资源仍可按实际文件名和目录浏览。"
      }}
    </p>
  </div>
</template>
