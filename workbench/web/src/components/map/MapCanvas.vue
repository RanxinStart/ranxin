<script setup lang="ts">
import { Focus, Maximize2, Minimize2, Minus, Plus, Scan } from "@lucide/vue";
import type { InsightNode } from "@shared/insights";
import { computed, nextTick, ref, toRef, watch } from "vue";
import { useMapViewport } from "@/composables/useMapViewport";
import { layout, type Tile } from "@/lib/mapLayout";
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
const expanded = ref(new Set<string>());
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
const { zoom, drag, transform, fit, scale, center, pan, shortcut } = useMapViewport(
  scene,
  toRef(props, "id"),
  identity,
);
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
  if (expanded.value.has(project)) expanded.value.delete(project);
  else expanded.value.add(project);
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
    expanded.value = new Set(props.project ? [props.project] : []);
  },
  { immediate: true },
);
async function reveal() {
  const node = props.graph.nodes.find((n) => n.id === props.id);
  if (node && collapsible(node)) expanded.value.add(node.project);
  page.value = 0;
  await nextTick();
  center();
}
defineExpose({ reveal, fit });
</script>
<template>
  <section
    ref="surface"
    tabindex="-1"
    class="map-grid relative h-full min-h-0 touch-none overflow-hidden bg-paper select-none"
    :class="drag ? 'cursor-grabbing' : 'cursor-grab'"
    @pointerdown="pan"
    @keydown="shortcut"
    aria-label="架构画布，方向键平移，加减键缩放，F 定位，0 复位"
  >
    <div
      v-if="graph.nodes.length"
      class="absolute origin-top-left motion-reduce:transition-none"
      :class="{ 'motion-safe:transition-transform motion-safe:duration-150': !drag }"
      :style="{ transform }"
    >
      <svg
        aria-hidden="true"
        class="pointer-events-none absolute overflow-visible"
        :width="scene.width"
        :height="scene.height"
      >
        <defs>
          <marker
            id="map-arrow"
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
          marker-end="url(#map-arrow)"
          class="motion-safe:transition-[stroke,opacity,stroke-width] motion-safe:duration-200"
        />
      </svg>
      <span
        v-for="h in scene.headings"
        :key="h.x"
        :style="{ left: `${h.x}px` }"
        class="absolute whitespace-pre font-mono text-xs font-semibold tracking-wide text-ink-soft"
        >{{
          h.label
        }}</span
      >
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
    </div>
    <div v-else class="grid h-full place-content-center text-center text-ink-soft">
      <strong>当前范围没有匹配节点</strong>
      <p class="mt-1 text-xs">切换图层，或在项目文件中查看扫描范围。</p>
    </div>
    <div
      class="absolute right-4 bottom-4 flex cursor-auto items-center gap-1 rounded-xl border border-line bg-surface p-1 text-sm shadow-sm"
    >
      <button
        type="button"
        class="rounded-lg p-2 hover:bg-paper"
        title="缩小 (-)"
        @click="scale(0.8)"
      >
        <Minus :size="15" />
      </button>
      <span class="min-w-11 text-center font-mono text-xs">{{ Math.round(zoom * 100) }}%</span>
      <button
        type="button"
        class="rounded-lg p-2 hover:bg-paper"
        title="放大 (+)"
        @click="scale(1.25)"
      >
        <Plus :size="15" />
      </button>
      <button
        type="button"
        class="rounded-lg p-2 hover:bg-paper"
        title="定位节点 (F)"
        @click="center"
      >
        <Focus :size="15" />
      </button>
      <button type="button" class="rounded-lg p-2 hover:bg-paper" title="复位 (0)" @click="fit">
        <Scan :size="15" />
      </button>
      <button
        type="button"
        class="rounded-lg p-2 hover:bg-paper"
        :title="fullscreen ? '退出全屏' : '全屏探索'"
        @click="emit('fullscreen')"
      >
        <component :is="fullscreen ? Minimize2 : Maximize2" :size="15" />
      </button>
    </div>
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
  </section>
</template>
<style scoped>
.map-grid {
  background-image: radial-gradient(
    color-mix(in srgb, var(--color-ink-soft) 19%, transparent) 1px,
    transparent 1px
  );
  background-size: 20px 20px;
}
</style>
