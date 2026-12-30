<script setup lang="ts">
import { ArrowUpRight, Copy } from "@lucide/vue";
import { computed, ref, useId, useTemplateRef } from "vue";
import { RouterLink } from "vue-router";
import AppButton from "@/components/base/AppButton.vue";
import NodeLinkCanvas from "@/components/ui/NodeLinkCanvas.vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { copyText } from "@/lib/copyText";
import type { RuleCatalog, RuleReadEdge } from "@/types/rules";

const props = defineProps<{ catalog: RuleCatalog }>();
const root = computed(() => props.catalog.documents.find((doc) => doc.source === "AGENTS.md"));
const documents = computed(() => new Map(props.catalog.documents.map((doc) => [doc.id, doc])));
const edges = computed(() =>
  (props.catalog.readGraph ?? []).filter(
    (edge) => documents.value.has(edge.from) && documents.value.has(edge.to),
  ),
);
const outgoing = computed(() => {
  const index = new Map<string, RuleReadEdge[]>();
  for (const edge of edges.value) {
    const links = index.get(edge.from) ?? [];
    links.push(edge);
    index.set(edge.from, links);
  }
  return index;
});

const nodeW = 204;
const nodeH = 64;
const columnGap = 22;
const rowGap = 24;
const columns = 5;
const sceneWidth = 2 * columnGap + columns * nodeW + (columns - 1) * columnGap;

const scene = computed(() => {
  const seen = new Set<string>();
  const layers: { label: string; ids: string[] }[] = [];
  if (root.value) {
    let ids = [root.value.id];
    seen.add(root.value.id);
    while (ids.length) {
      const label =
        layers.length === 0
          ? "读取入口"
          : layers.length === 1
            ? "AGENTS.md 直接引用"
            : `第 ${layers.length} 层引用`;
      layers.push({ label, ids });
      const next: string[] = [];
      for (const id of ids) {
        for (const edge of outgoing.value.get(id) ?? []) {
          if (seen.has(edge.to)) continue;
          seen.add(edge.to);
          next.push(edge.to);
        }
      }
      ids = next;
    }
  }
  const extra = props.catalog.documents.filter((doc) => !seen.has(doc.id)).map((doc) => doc.id);
  if (extra.length) layers.push({ label: "其他已收录文档", ids: extra });
  let y = 14;
  const positions = new Map<string, { x: number; y: number; w: number; h: number }>();
  const headings = layers.map(({ label, ids }) => {
    const top = y;
    y += 29;
    ids.forEach((id, index) => {
      const row = Math.floor(index / columns);
      const rowCount = Math.min(columns, ids.length - row * columns);
      const rowWidth = rowCount * nodeW + (rowCount - 1) * columnGap;
      positions.set(id, {
        x: (sceneWidth - rowWidth) / 2 + (index % columns) * (nodeW + columnGap),
        y: y + row * (nodeH + rowGap),
        w: nodeW,
        h: nodeH,
      });
    });
    y += Math.ceil(ids.length / columns) * (nodeH + rowGap) + 17;
    return { label, y: top };
  });
  const links = new Map<string, { from: string; to: string; path: string }>();
  for (const edge of edges.value) {
    const key = `${edge.from}/${edge.to}`;
    const from = positions.get(edge.from),
      to = positions.get(edge.to);
    if (links.has(key) || !from || !to) continue;
    const up = to.y < from.y;
    const x1 = from.x + nodeW / 2,
      x2 = to.x + nodeW / 2;
    const y1 = up ? from.y : from.y + nodeH;
    const y2 = up ? to.y + nodeH : to.y;
    const middle = (y1 + y2) / 2;
    const path =
      from.y === to.y
        ? `M ${x1} ${from.y} C ${x1} ${from.y - 55} ${x2} ${to.y - 55} ${x2} ${to.y}`
        : `M ${x1} ${y1} C ${x1} ${middle} ${x2} ${middle} ${x2} ${y2}`;
    links.set(key, { from: edge.from, to: edge.to, path });
  }
  return { width: sceneWidth, height: y, positions, headings, links: [...links.values()] };
});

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
  scene.value.links.filter(
    (link) => link.from === selected.value?.id || link.to === selected.value?.id,
  ),
);
const options = computed(() =>
  props.catalog.documents.map((doc) => ({
    value: doc.id,
    label: doc.source === "AGENTS.md" ? `AGENTS.md · ${doc.title}` : doc.title,
  })),
);
const canvas = useTemplateRef<InstanceType<typeof NodeLinkCanvas>>("canvas");
const copyStatus = ref("");
const arrowId = useId();

function select(id: string, locate = false) {
  if (!documents.value.has(id)) return;
  selection.value = id;
  copyStatus.value = "";
  if (locate) canvas.value?.center();
}
async function copyId() {
  const id = selected.value?.id;
  if (!id) return;
  const isCurrent = () => selected.value?.id === id;
  const success = await copyText(id, isCurrent);
  if (isCurrent()) copyStatus.value = success ? `已复制 ${id}` : "复制失败，可手动选中 ID。";
}
</script>

<template>
  <section class="flex h-full min-h-0 min-w-0 flex-col" aria-label="规则读取关系图">
    <div class="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
      <SearchSelect
        size="compact"
        aria-label="定位规则节点"
        class="min-w-[min(100%,12rem)]"
        :model-value="selected?.id ?? ''"
        :options="options"
        placeholder="搜索并定位规则"
        @change="select($event, true)"
      />
      <AppButton v-if="root" variant="ghost" size="sm" @click="select(root.id, true)"
        >回到 AGENTS.md</AppButton
      >
      <span class="text-xs text-ink-soft"
        >{{ documents.size }} 份规则 · {{ scene.links.length }} 条文档引用</span
      >
    </div>
    <div class="flex min-h-0 min-w-0 flex-1 flex-col @min-[880px]:flex-row">
      <NodeLinkCanvas
        ref="canvas"
        :scene="scene"
        :selected-box="selectedBox"
        context="rule-reading-graph"
        label="规则文档读取路径"
        class="min-h-36"
        fit-width-on-open
        show-locate
      >
        <template #edges>
          <defs>
            <marker :id="arrowId" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
              <path d="M0 0 L7 4 L0 8 Z" class="fill-accent" />
            </marker>
          </defs>
          <path
            v-for="link in scene.links"
            :key="`${link.from}/${link.to}`"
            :d="link.path"
            fill="none"
            stroke-width="1.5"
            class="stroke-line opacity-65"
          />
          <path
            v-for="link in visibleLinks"
            :key="`selected-${link.from}/${link.to}`"
            :d="link.path"
            fill="none"
            stroke-width="2.5"
            class="stroke-accent"
            :marker-end="`url(#${arrowId})`"
          />
        </template>
        <p
          v-for="entry in scene.headings"
          :key="entry.label"
          class="absolute left-6 text-sm text-ink-soft"
          :style="{ top: `${entry.y}px` }"
        >
          {{ entry.label }}
        </p>
        <template v-for="[ id, box ] in scene.positions" :key="id">
          <button
            type="button"
            :data-rule-node="id"
            :title="documents.get(id)?.source"
            class="absolute flex flex-col justify-center gap-0.5 rounded-lg border bg-paper px-3 text-left text-ink hover:border-accent focus-visible:outline-2 focus-visible:outline-accent"
            :class="
              selected?.id === id
                ? 'border-accent bg-accent-soft'
                : adjacent.has(id)
                  ? 'border-accent/50'
                  : 'border-line'
            "
            :style="{
              left: `${box.x}px`,
              top: `${box.y}px`,
              width: `${box.w}px`,
              height: `${box.h}px`,
            }"
            :aria-pressed="selected?.id === id"
            @pointerdown.stop
            @click="select(id)"
          >
            <span class="line-clamp-2 text-sm font-semibold leading-tight">{{
              id === root?.id ? "AGENTS.md" : documents.get(id)?.title
            }}</span>
            <span class="truncate font-mono text-[10px] text-ink-soft">{{
              documents.get(id)?.source
            }}</span>
          </button>
        </template>
      </NodeLinkCanvas>
      <aside
        v-if="selected"
        class="max-h-[42%] min-w-0 overflow-y-auto border-t border-line p-3 @min-[880px]:max-h-none @min-[880px]:w-72 @min-[880px]:shrink-0 @min-[880px]:border-t-0 @min-[880px]:border-l"
      >
        <h2 class="text-sm font-semibold">{{ selected.title }}</h2>
        <p class="my-1 break-all font-mono text-xs text-ink-soft">{{ selected.id }}</p>
        <div class="mb-1 flex flex-wrap gap-1">
          <AppButton size="sm" variant="secondary" @click="copyId"
            ><Copy :size="14" aria-hidden="true" />复制节点 ID</AppButton
          >
          <RouterLink :to="`/rules/${selected.id}`" class="btn-quiet text-xs"
            >打开规则<ArrowUpRight :size="14" aria-hidden="true" /></RouterLink
          >
        </div>
        <p v-if="copyStatus" class="break-all text-xs text-accent" role="status">
          {{ copyStatus }}
        </p>
        <p class="mt-3 text-xs leading-5 text-ink-soft">
          箭头从引用该文档的一侧指向被引用的文档。读取时按原文的触发条件和章节执行。
        </p>
        <template v-for="direction in ['outgoing', 'incoming']" :key="direction">
          <h3 class="mt-4 text-xs font-semibold">
            {{ direction === "outgoing" ? "引用的文档" : "被哪些文档引用" }}
          </h3>
          <ul class="mt-1 divide-y divide-line">
            <li
              v-for="edge in peers.filter((link) =>
                direction === 'outgoing' ? link.from === selected?.id : link.to === selected?.id,
              )"
              :key="JSON.stringify(edge)"
              class="space-y-0.5 py-1.5"
            >
              <button
                type="button"
                class="text-left text-xs text-accent hover:underline"
                @click="select(direction === 'outgoing' ? edge.to : edge.from, true)"
              >
                {{ direction === "outgoing" ? edge.label : documents.get(edge.from)?.title }}
              </button>
              <p v-if="edge.context" class="break-words text-xs text-ink-soft">
                {{ edge.context }}
              </p>
              <code v-if="edge.anchor" class="break-all text-[11px] text-ink-soft"
                >#{{ edge.anchor }}</code
              >
            </li>
          </ul>
        </template>
      </aside>
    </div>
  </section>
</template>
