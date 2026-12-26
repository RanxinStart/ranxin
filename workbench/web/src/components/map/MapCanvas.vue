<script setup lang="ts">
import { Maximize2, Minimize2 } from "@lucide/vue";
import type { InsightNode } from "@shared/insights";
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import NodeLinkCanvas from "@/components/ui/NodeLinkCanvas.vue";
import NodeLinkGroup from "@/components/ui/NodeLinkGroup.vue";
import { layout, type Tile, tileH, tileW } from "@/lib/mapLayout";
import { type Diagram, type Direction, type Lens, trace } from "@/lib/mapModel";
import MapTile from "./MapTile.vue";

const props = defineProps<{
  graph: Diagram;
  layer: Lens;
  id: string;
  project: string;
  changed: Set<string>;
  affected: Set<string>;
  fullscreen: boolean;
  direction: Direction;
  depth: number;
}>();
const emit = defineEmits<{ select: [id: string]; fullscreen: [] }>();
const collapsed = ref(new Set<string>());
const expanded = computed(
  () => new Set(props.graph.nodes.map((n) => n.project).filter((p) => !collapsed.value.has(p))),
);
const hovered = ref<string[]>();
const identity = computed(() => `${props.layer}/${props.project}`);
const page = ref(0);
const scene = computed(() =>
  layout(
    props.graph,
    props.layer,
    props.id,
    expanded.value,
    page.value,
    props.depth,
    props.direction,
  ),
);
watch([identity, () => props.id, () => props.direction, () => props.depth], () => {
  page.value = 0;
  hovered.value = undefined;
});
watch(
  () => scene.value.pages,
  (count) => {
    if (page.value >= count) page.value = 0;
  },
);
const canvas = useTemplateRef<InstanceType<typeof NodeLinkCanvas>>("canvas");
const arrowId = useId();
function selectedBox() {
  const tile = scene.value.tiles.find((item) => item.members.some((node) => node.id === props.id));
  return tile && { x: tile.x, y: tile.y, w: tileW, h: tileH };
}
const focus = computed(() => hovered.value || props.id);
const reach = computed(() => trace(props.graph.edges, focus.value, props.direction));
const groups = computed(() => {
  const counts = new Map<string, number>();
  for (const n of props.graph.nodes) {
    if (n.kind === "service" || n.kind === "database")
      counts.set(n.project, 1 + (counts.get(n.project) ?? 0));
  }
  return counts;
});
const collapsible = (n: InsightNode) =>
  props.layer === "route" &&
  (n.kind === "service" || n.kind === "database") &&
  (groups.value.get(n.project) ?? 0) > 1;
function toggle(project: string) {
  if (collapsed.value.has(project)) collapsed.value.delete(project);
  else collapsed.value.add(project);
  hovered.value = undefined;
}
function choose(t: Tile) {
  emit("select", t.node.id);
  if (t.members.length > 1) toggle(t.node.project);
}
function hover(t: Tile, active: boolean) {
  hovered.value = active ? t.members.map((n) => n.id) : undefined;
}
const drawn = computed(() => scene.value.tiles.reduce((sum, t) => sum + t.members.length, 0));
const links = computed(() =>
  scene.value.wires.map((w) => ({
    ...w,
    on: w.members.some((e) => reach.value.has(e.from) && reach.value.has(e.to)),
  })),
);
watch(
  identity,
  () => {
    hovered.value = undefined;
    collapsed.value = new Set();
  },
  { immediate: true },
);
async function reveal() {
  const node = props.graph.nodes.find((n) => n.id === props.id);
  if (node && collapsible(node)) collapsed.value.delete(node.project);
  page.value = 0;
  await nextTick();
  canvas.value?.center();
}
function fit() {
  canvas.value?.fit();
}
defineExpose({ reveal, fit });
</script>
<template>
  <NodeLinkCanvas
    ref="canvas"
    class="h-full"
    label="架构画布，方向键平移，加减键缩放，F 定位，0 复位"
    :scene="scene"
    :context="identity"
    :selected-box="selectedBox"
    :has-content="Boolean(graph.nodes.length)"
    show-locate
    animate-pan
  >
    <template #edges>
      <defs>
        <marker
          :id="arrowId"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto"
        >
          <path d="M0 0 L10 5 L0 10Z" fill="context-stroke" />
        </marker>
      </defs>
      <path
        v-for="w in links"
        :key="w.key"
        :d="w.d"
        fill="none"
        :stroke="w.on ? 'var(--color-accent)' : 'var(--color-ink-soft)'"
        :opacity="w.on ? 1 : 0.35"
        :stroke-width="w.on ? 2 : 1.25"
        :stroke-dasharray="w.edge.confidence === 'declared' ? undefined : '5 4'"
        :marker-end="`url(#${arrowId})`"
        class="motion-safe:transition-[stroke,opacity,stroke-width] motion-safe:duration-200"
      />
    </template>
    <span
      v-for="h in scene.headings"
      :key="h.x"
      :style="{ left: `${h.x}px` }"
      class="absolute whitespace-pre font-mono text-xs font-semibold tracking-wide text-ink-soft"
      >{{
        h.label
      }}</span
    >
    <template v-for="group in scene.groups" :key="group.key">
      <NodeLinkGroup
        :columns="group.columns"
        :x="group.x"
        :y="group.y"
        :width="group.width"
        :height="group.height"
      />
      <span
        class="pointer-events-none absolute truncate px-2 text-[11px] font-medium text-ink-soft"
        :style="{
          left: group.x + 3 + 'px',
          top: group.y + 5 + 'px',
          width: group.width - 6 + 'px',
        }"
        >{{
          group.project ? group.project.split("/").at(-1) : "关联节点"
        }}</span
      >
    </template>
    <MapTile
      v-for="t in scene.tiles"
      :key="t.node.id"
      :tile="t"
      :summary="layer === 'route' ? t.node.project : ''"
      :active="t.members.some((n) => n.id === id)"
      :muted="Boolean(hovered) && !t.members.some((n) => reach.has(n.id))"
      :changed="t.members.some((n) => changed.has(n.id))"
      :affected="t.members.some((n) => affected.has(n.id))"
      :collapsible="collapsible(t.node)"
      :expanded="expanded.has(t.node.project)"
      @select="choose(t)"
      @toggle="toggle(t.node.project)"
      @hover="hover(t, $event)"
    />
    <template #empty>
      <div class="grid h-full place-content-center text-center text-ink-soft">
        <strong>当前范围没有匹配节点</strong>
        <p class="mt-1 text-xs">切换图层，或在项目文件中查看扫描范围。</p>
      </div>
    </template>
    <template #controls>
      <AppButton
        variant="ghost"
        size="sm"
        :icon-label="fullscreen ? '退出全屏' : '全屏探索'"
        @click="emit('fullscreen')"
      >
        <component :is="fullscreen ? Minimize2 : Maximize2" :size="15" />
      </AppButton>
    </template>
    <template #overlay>
      <div
        v-if="scene.pages > 1"
        class="absolute bottom-4 left-4 flex items-center gap-2 rounded-xl border border-line bg-surface p-1 text-xs"
      >
        <button
          class="rounded-lg p-2 hover:bg-paper disabled:opacity-40"
          type="button"
          :disabled="page === 0"
          @click="page--"
        >
          上一组
        </button>
        <span class="font-mono">{{ page + 1 }} / {{ scene.pages }}</span>
        <button
          class="rounded-lg p-2 hover:bg-paper disabled:opacity-40"
          type="button"
          :disabled="page + 1 >= scene.pages"
          @click="page++"
        >
          下一组
        </button>
      </div>
      <span
        v-else-if="drawn < graph.nodes.length"
        class="absolute bottom-6 left-4 rounded-lg border border-line bg-surface px-2 py-1 text-xs text-ink-soft"
        >局部 {{ drawn }} / {{ graph.nodes.length }} · 搜索定位其余节点</span
      >
    </template>
  </NodeLinkCanvas>
</template>
