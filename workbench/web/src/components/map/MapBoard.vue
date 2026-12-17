<script setup lang="ts">
import { PanelRight, Search } from "@lucide/vue";
import type { Insights, Location } from "@shared/insights";
import { onClickOutside, onKeyStroke, useElementSize } from "@vueuse/core";
import { computed, inject, nextTick, type Ref, ref, watch } from "vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { hub } from "@/lib/mapLayout";
import {
  type Direction,
  fabric,
  infrastructure,
  type Lens,
  lenses,
  lensNames,
  nodeKind,
} from "@/lib/mapModel";
import type { ProjectMap } from "@/types/map";
import MapCanvas from "./MapCanvas.vue";
import MapInspector from "./MapInspector.vue";

const windowActive = inject<Ref<boolean>>("v5WindowActive", ref(true));
const board = ref<HTMLElement>();
const { width } = useElementSize(board);
const compact = computed(() => width.value < 760);
const props = defineProps<{
  data: Insights;
  project: string;
  registry?: ProjectMap;
  layer: Lens;
  target: string;
  changes: { paths: Set<string>; counts: Map<string, number> };
  fullscreen: boolean;
  history: { base?: string; head?: string };
}>();
const emit = defineEmits<{
  source: [where: Location];
  open: [dir: string];
  fullscreen: [];
  lens: [layer: Lens];
  select: [id: string];
}>();
const direction = ref<Direction>("both");
const depth = ref(props.layer === "call" ? 4 : 1);
const graph = computed(() => fabric(props.data, props.project, props.layer));
const active = computed(
  () =>
    graph.value.nodes.find((n) => n.id === props.target) ??
    graph.value.nodes.find(
      (n) => props.layer === "route" && n.kind === (props.project ? "entry" : "gateway"),
    ) ??
    hub(graph.value),
);
const owner = computed(() => props.registry?.nodes.find((n) => n.dir === active.value?.project));
const changed = computed(
  () =>
    new Set(
      graph.value.nodes
        .filter(
          (n) =>
            props.changes.paths.has(n.path) ||
            (infrastructure(n) && props.changes.counts.has(n.project)),
        )
        .map((n) => n.id),
    ),
);
// Walk backwards from changed dependencies to their callers, without marking unrelated siblings.
const affected = computed(() => {
  const callers = new Map<string, Set<string>>();
  for (const e of graph.value.edges) {
    const group = callers.get(e.to) ?? new Set<string>();
    group.add(e.from);
    callers.set(e.to, group);
  }
  const reached = new Set(changed.value);
  for (const node of reached) for (const caller of callers.get(node) ?? []) reached.add(caller);
  for (const node of changed.value) reached.delete(node);
  return reached;
});
const findings = computed(
  () => props.data.findings.filter((n) => n.project === active.value?.project).length,
);
const panel = ref(true),
  query = ref(""),
  searching = ref(false);
const search = ref<HTMLElement>();
const cursor = ref(0);
watch(
  compact,
  (small) => {
    panel.value = !small;
  },
  { immediate: true },
);
watch(query, () => {
  cursor.value = 0;
});
async function step(delta: number) {
  searching.value = true;
  const size = matches.value.length;
  if (!size) return;
  cursor.value = (cursor.value + delta + size) % size;
  await nextTick();
  search.value?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
}
onKeyStroke("/", (event) => {
  if (!windowActive.value) return;
  if (
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    !search.value?.offsetWidth ||
    (event.target instanceof Element &&
      event.target.closest("input,textarea,select,[contenteditable]"))
  )
    return;
  event.preventDefault();
  search.value.querySelector("input")?.focus();
});
const canvas = ref<InstanceType<typeof MapCanvas>>();
const matches = computed(() =>
  graph.value.nodes.filter((n) =>
    [n.label, n.path, n.project, n.detail]
      .join(" ")
      .toLowerCase()
      .includes(query.value.trim().toLowerCase()),
  ),
);
const layers = computed(() => lenses.map((layer) => ({ layer, name: lensNames[layer] })));
onClickOutside(search, () => {
  searching.value = false;
});
onKeyStroke("Escape", () => {
  if (!windowActive.value) return;
  searching.value = false;
});
watch([() => props.layer, () => props.project], () => {
  query.value = "";
  searching.value = false;
  direction.value = "both";
  depth.value = props.layer === "call" ? 4 : 1;
});
function choose(id: string) {
  emit("select", id);
  panel.value = true;
}
async function locate(id?: string) {
  if (!id) return;
  searching.value = false;
  query.value = "";
  choose(id);
  await nextTick();
  await canvas.value?.reveal();
}
</script>
<template>
  <section ref="board" class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
    <div
      class="flex shrink-0 flex-wrap items-center gap-1 border-b border-line bg-surface px-2 py-1.5"
    >
      <div ref="search" class="relative min-w-32 flex-1">
        <div
          class="flex items-center gap-2 rounded-lg border border-line bg-paper px-2 py-1 text-xs text-ink-soft"
        >
          <Search :size="15" />
          <input
            v-model="query"
            aria-label="查找节点"
            type="search"
            :placeholder="`查找 ${graph.nodes.length} 个节点  /`"
            class="min-w-0 flex-1 bg-transparent text-ink"
            @focus="searching = true"
            @input="searching = true"
            @keydown.down.prevent="step(1)"
            @keydown.up.prevent="step(-1)"
            @keydown.enter.prevent="locate(matches[cursor]?.id)"
          >
        </div>
        <div
          v-if="searching"
          class="absolute top-full left-0 z-20 mt-2 max-h-72 w-full overflow-auto rounded-xl border border-line bg-surface p-2 shadow-lg"
        >
          <p v-if="!matches.length" class="p-3 text-xs text-ink-soft">无匹配节点</p>
          <button
            v-for="(n, i) in matches"
            :aria-current="i === cursor ? 'true' : undefined"
            :class="{ 'bg-accent-soft': i === cursor }"
            :key="n.id"
            type="button"
            class="block w-full rounded-lg p-2 text-left hover:bg-paper"
            @click="locate(n.id)"
          >
            <span class="mr-2 text-xs text-ink-soft">{{ nodeKind(n) }}</span
            ><strong class="break-all">{{ n.label }}</strong>
            <span class="block truncate font-mono text-xs text-ink-soft">{{
              n.path || n.project
            }}</span>
          </button>
        </div>
      </div>
      <SearchSelect
        size="compact"
        :model-value="layer"
        aria-label="图层"
        :options="layers.map((l) => ({ value: l.layer, label: l.name }))"
        @change="emit('lens', $event)"
      />
      <SearchSelect
        size="compact"
        v-model="direction"
        aria-label="追踪方向"
        :options="
          [
            { value: 'both', label: '上下游' },
            { value: 'in', label: '仅上游' },
            { value: 'out', label: '仅下游' },
          ] as const
        "
      />
      <SearchSelect
        size="compact"
        v-if="layer !== 'route'"
        v-model="depth"
        aria-label="追踪深度"
        :options="[1, 2, 3, 4].map((value) => ({ value, label: value + ' 级' }))"
      />
      <button
        type="button"
        class="rounded-lg p-1.5 hover:bg-paper"
        :class="{ 'bg-accent-soft text-accent': panel }"
        title="切换详情面板"
        :aria-pressed="panel"
        @click="panel = !panel"
      >
        <PanelRight :size="17" />
      </button>
    </div>
    <div class="relative flex min-h-0 flex-1">
      <div class="flex min-w-0 flex-1 flex-col">
        <div class="min-h-0 flex-1">
          <MapCanvas
            ref="canvas"
            :graph="graph"
            :id="active?.id ?? ''"
            :project="project"
            :layer="layer"
            :direction="direction"
            :depth="depth"
            :fullscreen="fullscreen"
            :changed="changed"
            :affected="affected"
            @select="choose"
            @fullscreen="emit('fullscreen')"
          />
        </div>
        <footer
          class="flex shrink-0 items-center gap-3 overflow-x-auto border-t border-line bg-surface px-3 py-1 text-xs whitespace-nowrap text-ink-soft [&>*]:shrink-0"
        >
          <span>{{ graph.nodes.length }} 节点 · {{ graph.edges.length }} 关系</span>
          <span class="inline-flex items-center gap-1"
            ><span class="w-5 border-t-2 border-accent" />明确</span
          >
          <span class="inline-flex items-center gap-1"
            ><span class="w-5 border-t-2 border-dashed border-ink-soft" />推断或未知</span
          >
          <span class="inline-flex items-center gap-1"
            ><span class="size-2 rounded-full bg-amber-500" />节点文件或所属项目变更</span
          >
          <span class="inline-flex items-center gap-1"
            ><span class="size-2 rounded-full bg-violet-500" />潜在影响 · 反向追踪</span
          >
          <span class="ml-auto">静态分析 · 不代表运行状态</span>
        </footer>
      </div>
      <MapInspector
        v-if="active && panel"
        :class="{ 'absolute inset-y-0 right-0 z-10 max-w-full shadow-lg': compact }"
        :key="active.id"
        :node="active"
        :graph="graph"
        :project="owner"
        :direction="direction"
        :count="changes.counts.get(active.project) ?? 0"
        :findings="findings"
        :history="history"
        @select="locate"
        @source="emit('source', $event)"
        @open="emit('open', $event)"
      />
    </div>
  </section>
</template>
