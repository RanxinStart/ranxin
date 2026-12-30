<script setup lang="ts">
import { useElementSize } from "@vueuse/core";
import { computed, ref, useId, useTemplateRef } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import NodeLinkCanvas from "@/components/ui/NodeLinkCanvas.vue";
import NodeLinkCard from "@/components/ui/NodeLinkCard.vue";
import NodeLinkGroup from "@/components/ui/NodeLinkGroup.vue";
import {
  nodeLinkRegionLayout,
  nodeLinkRegionLinks,
  nodeLinkRegionOverview,
  nodeLinkRegions,
} from "@/components/ui/nodeLinkRegionLayout";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import type { RuleCatalog } from "@/types/rules";
import RuleReadGraphInspector from "./RuleReadGraphInspector.vue";

const props = defineProps<{ catalog: RuleCatalog }>();
const { width } = useElementSize(useTemplateRef<HTMLElement>("graphHost"));
const root = computed(() => props.catalog.documents.find((doc) => doc.source === "AGENTS.md"));
const documents = computed(() => new Map(props.catalog.documents.map((doc) => [doc.id, doc])));
const edges = computed(() =>
  (props.catalog.readGraph ?? []).filter(
    (edge) => documents.value.has(edge.from) && documents.value.has(edge.to),
  ),
);
const scene = computed(() =>
  nodeLinkRegionLayout(
    nodeLinkRegions(props.catalog.categories, props.catalog.documents, root.value?.id),
    root.value?.id,
    204,
    64,
    width.value >= 2100,
  ),
);
const links = computed(() => nodeLinkRegionLinks(edges.value, scene.value.positions));
const overview = computed(() => nodeLinkRegionOverview(scene.value, links.value, root.value?.id));
type GraphMode = "overview" | "focus" | "all";
const modes = [
  { id: "overview", title: "区域概览" },
  { id: "focus", title: "当前引用" },
  { id: "all", title: "全部引用" },
] as const;
const mode = ref<GraphMode>("overview");
const selection = ref("");
const selected = computed(
  () => documents.value.get(selection.value) ?? root.value ?? props.catalog.documents[0],
);
const selectedBox = () =>
  selected.value ? scene.value.positions.get(selected.value.id) : undefined;
const peers = computed(() =>
  edges.value.filter((edge) => edge.from === selected.value?.id || edge.to === selected.value?.id),
);
const adjacent = computed(
  () =>
    new Set(peers.value.map((edge) => (edge.from === selected.value?.id ? edge.to : edge.from))),
);
const visibleLinks = computed(() =>
  links.value.filter((link) => link.from === selected.value?.id || link.to === selected.value?.id),
);
const options = computed(() =>
  props.catalog.documents.map((doc) => ({
    value: doc.id,
    label: doc.source === "AGENTS.md" ? `AGENTS.md · ${doc.title}` : doc.title,
  })),
);
const canvas = useTemplateRef<InstanceType<typeof NodeLinkCanvas>>("canvas");
const arrowId = useId();
const mutedArrowId = useId();

function changeMode(next: GraphMode) {
  mode.value = next;
  if (next === "overview" && root.value) selection.value = root.value.id;
}
function select(id: string, locate = false) {
  if (!documents.value.has(id)) return;
  selection.value = id;
  if (mode.value === "overview") mode.value = "focus";
  if (locate) canvas.value?.center();
}
function locateRoot() {
  changeMode("overview");
  canvas.value?.center();
}
</script>

<template>
  <section ref="graphHost" class="flex h-full min-h-0 min-w-0 flex-col" aria-label="规则引用关系图">
    <div class="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
      <fieldset class="flex rounded-lg border border-line bg-paper p-0.5">
        <legend class="sr-only">关系显示范围</legend>
        <AppButton
          v-for="item in modes"
          :key="item.id"
          variant="segment"
          size="sm"
          :aria-pressed="mode === item.id"
          @click="changeMode(item.id)"
          >{{
            item.title
          }}</AppButton
        >
      </fieldset>
      <SearchSelect
        size="compact"
        aria-label="定位规则节点"
        class="min-w-[min(100%,12rem)]"
        :model-value="selected?.id ?? ''"
        :options="options"
        placeholder="搜索并定位规则"
        @change="select($event, true)"
      />
      <AppButton v-if="root" variant="ghost" size="sm" @click="locateRoot"
        >回到 AGENTS.md</AppButton
      >
      <span class="text-xs text-ink-soft"
        >{{ documents.size }} 份规则 · {{ links.length }} 对文档引用</span
      >
    </div>
    <div class="flex min-h-0 min-w-0 flex-1 flex-col @min-[880px]:flex-row">
      <NodeLinkCanvas
        ref="canvas"
        :scene="scene"
        :selected-box="selectedBox"
        context="rule-reading-graph"
        label="规则文档引用图"
        class="min-h-36"
        :preserve-on-layout="false"
        fit-width-on-open
        show-locate
      >
        <template #edges>
          <defs>
            <marker :id="arrowId" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0 0 L7 4 L0 8 Z" class="fill-accent" />
            </marker>
            <marker
              :id="mutedArrowId"
              markerWidth="7"
              markerHeight="7"
              refX="7"
              refY="3.5"
              orient="auto"
            >
              <path d="M0 0 L7 3.5 L0 7 Z" class="fill-ink-soft" />
            </marker>
          </defs>
          <template v-if="mode === 'overview'">
            <path
              v-for="trunk in overview.trunks"
              :key="trunk"
              :d="trunk"
              fill="none"
              stroke-width="1.5"
              class="stroke-accent/55"
            />
            <path
              v-for="section in overview.linkedSections"
              :key="section.id"
              :d="`M ${section.x - 22} ${section.y + 20} H ${section.x}`"
              fill="none"
              stroke-width="1.5"
              class="stroke-accent/55"
              :marker-end="`url(#${arrowId})`"
              data-rule-region-link
            />
          </template>
          <path
            v-for="link in mode === 'all' ? links : []"
            :key="`${link.from}/${link.to}`"
            :d="link.path"
            fill="none"
            stroke-width="1.2"
            class="stroke-ink-soft opacity-35"
            :marker-end="`url(#${mutedArrowId})`"
            data-rule-all-link
          />
          <path
            v-for="link in mode === 'overview' ? [] : visibleLinks"
            :key="`selected-${link.from}/${link.to}`"
            :d="link.path"
            fill="none"
            stroke-width="2"
            class="stroke-accent"
            :stroke-dasharray="link.to === selected?.id ? '5 4' : undefined"
            :marker-end="`url(#${arrowId})`"
            data-rule-focused-link
          />
        </template>
        <template v-for="section in overview.sections" :key="section.id">
          <div
            class="pointer-events-none absolute -z-20 rounded-2xl border border-line bg-surface/35"
            :data-rule-region="section.id"
            :style="{
              left: `${section.x}px`,
              top: `${section.y}px`,
              width: `${section.w}px`,
              height: `${section.h}px`,
            }"
          />
          <div
            class="pointer-events-none absolute flex items-center justify-between gap-2 text-sm"
            :style="{
              left: `${section.x + 14}px`,
              top: `${section.y + 10}px`,
              width: `${section.w - 28}px`,
            }"
          >
            <span class="font-semibold text-ink"
              >{{ section.title }}
              <small class="font-normal text-ink-soft">· {{ section.ids.length }} 份</small></span
            >
            <span
              v-if="section.count"
              class="rounded-full bg-accent-soft px-2 py-0.5 text-xs text-accent"
              >入口直达 {{ section.count }}</span
            >
          </div>
        </template>
        <template v-for="panel in scene.panels" :key="panel.id">
          <NodeLinkGroup
            :x="panel.x"
            :y="panel.y"
            :width="panel.w"
            :height="panel.h"
            :columns="panel.columns"
            :data-rule-category="panel.id"
          />
          <div
            class="pointer-events-none absolute flex items-center justify-between gap-1 text-xs text-ink-soft"
            :style="{
              left: `${panel.x + 12}px`,
              top: `${panel.y + 11}px`,
              width: `${panel.w - 24}px`,
            }"
          >
            <span class="truncate font-medium" :title="panel.title">{{ panel.title }}</span>
            <span class="shrink-0 font-mono">{{ panel.ids.length }}</span>
          </div>
        </template>
        <NodeLinkCard
          v-for="[ id, box ] in scene.positions"
          :key="id"
          as="button"
          type="button"
          :x="box.x"
          :y="box.y"
          :width="box.w"
          :height="box.h"
          :active="selected?.id === id"
          :muted="mode === 'focus' && selected?.id !== id && !adjacent.has(id)"
          :data-rule-node="id"
          :data-root-reference="overview.entryPeers.has(id) || undefined"
          :title="documents.get(id)?.source"
          :aria-pressed="selected?.id === id"
          class="flex flex-col justify-center gap-0.5 px-3 text-left hover:border-accent focus-visible:outline-2 focus-visible:outline-accent"
          @pointerdown.stop
          @click="select(id)"
        >
          <span class="flex min-w-0 items-start gap-1.5">
            <span
              v-if="overview.entryPeers.has(id)"
              class="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent"
              title="入口直接引用"
              aria-hidden="true"
            />
            <span class="line-clamp-2 text-sm font-semibold leading-tight">{{
              id === root?.id ? "AGENTS.md · 全局入口" : documents.get(id)?.title
            }}</span>
          </span>
          <span class="truncate font-mono text-[10px] text-ink-soft">{{
            documents.get(id)?.source
          }}</span>
        </NodeLinkCard>
        <template #overlay>
          <div
            class="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%_-_13rem)] rounded-lg border border-line bg-paper/90 px-2 py-1.5 text-[11px] text-ink-soft @min-[500px]/app:max-w-[65%]"
          >
            {{
              mode === "overview"
                ? "蓝点：入口直达 · 分区线：按目录汇总"
                : "实线：当前文档引用 · 虚线：被其他文档引用"
            }}
          </div>
        </template>
      </NodeLinkCanvas>
      <RuleReadGraphInspector
        v-if="selected"
        :selected="selected"
        :documents="documents"
        :peers="peers"
        @locate="select($event, true)"
      />
    </div>
  </section>
</template>
