<script setup lang="ts">
import {
  ArrowDownRight,
  ArrowUpLeft,
  FileCode2,
  GitBranch,
  ShieldCheck,
  Terminal,
} from "@lucide/vue";
import type { InsightNode, Location } from "@shared/insights";
import { computed } from "vue";
import {
  confidenceNames,
  type Diagram,
  type Direction,
  kindNames,
  layerNames,
  projectRule,
} from "@/lib/mapModel";
import type { MapNode } from "@/types/map";

const props = defineProps<{
  graph: Diagram;
  node: InsightNode;
  project?: MapNode;
  count: number;
  findings: number;
  direction: Direction;
  history: { base?: string; head?: string };
}>();
const emit = defineEmits<{
  select: [id: string];
  source: [where: Location];
  open: [project: string];
}>();
const relations = computed(() => {
  const nodes = new Map(props.graph.nodes.map((n) => [n.id, n]));
  return props.graph.edges.flatMap((edge, i) => {
    const incoming = edge.to === props.node.id;
    if (!incoming && edge.from !== props.node.id) return [];
    if (props.direction !== "both" && incoming !== (props.direction === "in")) return [];
    const peer = nodes.get(incoming ? edge.from : edge.to);
    return peer ? [{ peer, edge, incoming, key: edge.from + edge.to + i }] : [];
  });
});
const rule = computed(() => projectRule(props.node.project));
</script>
<template>
  <aside
    class="min-h-0 w-[296px] shrink-0 overflow-auto border-l border-line bg-surface px-5 py-5 xl:w-[320px]"
  >
    <div class="flex items-center justify-between gap-2 text-xs text-ink-soft">
      <span
        >{{ kindNames[node.kind] }}
        <template v-if="project">· P{{ project.priority }}</template></span
      >
      <RouterLink :to="{ name: 'rules', params: { id: rule } }" class="text-accent"
        >规则 ↗</RouterLink
      >
    </div>
    <h2 class="mt-2 text-lg font-semibold break-all">{{ node.label }}</h2>
    <button
      v-if="project"
      type="button"
      class="mt-1 text-left text-sm text-accent hover:underline"
      @click="emit('open', project.dir)"
    >
      {{ project.name }} · {{ project.dir }} ↗
    </button>
    <p class="mt-2 text-sm leading-6 break-all text-ink-soft">{{ node.detail }}</p>
    <p v-if="project?.stack.length" class="mt-2 text-xs text-ink-soft">
      {{ project.stack.join(" · ") }}
    </p>
    <p v-if="project?.routes.length" class="mt-2 font-mono text-xs break-all text-ink-soft">
      {{ project.routes.flatMap((r) => r.domains).join(" · ") }}
    </p>
    <button
      v-if="node.path"
      type="button"
      class="mt-3 flex items-start gap-2 text-left font-mono text-xs break-all text-accent hover:underline"
      @click="emit('source', node)"
    >
      <FileCode2 :size="14" class="shrink-0" />{{ node.path }}:{{ node.line }}
    </button>
    <div v-if="project" class="mt-4 flex flex-wrap items-center gap-2">
      <RouterLink
        :to="{ path: '/git', query: { project: project.dir, ...history } }"
        class="btn-quiet"
        ><GitBranch :size="14" />项目变更 {{ count }}</RouterLink
      >
      <RouterLink :to="{ path: '/health', query: { project: project.dir } }" class="btn-quiet"
        ><ShieldCheck :size="14" />诊断 {{ findings }}</RouterLink
      >
      <RouterLink :to="{ path: '/jobs', query: { project: project.dir } }" class="btn-quiet"
        ><Terminal :size="14" />工程任务</RouterLink
      >
    </div>
    <template v-if="node.fields?.length">
      <h3 class="mt-5 border-t border-line pt-4 font-semibold">字段 · {{ node.fields.length }}</h3>
      <p
        v-for="field in node.fields"
        :key="field"
        class="border-b border-line py-1.5 font-mono text-xs break-all"
      >
        {{ field }}
      </p>
    </template>
    <h3 class="mt-5 border-t border-line pt-4 font-semibold">直接关联 · {{ relations.length }}</h3>
    <p v-if="!relations.length" class="mt-2 text-xs text-ink-soft">所选方向没有扫描到关联。</p>
    <div v-for="r in relations" :key="r.key" class="space-y-1.5 border-b border-line py-3">
      <button
        type="button"
        class="flex items-start gap-2 text-left text-sm break-all hover:text-accent"
        @click="emit('select', r.peer.id)"
      >
        <component
          :is="r.incoming ? ArrowUpLeft : ArrowDownRight"
          class="mt-0.5 shrink-0 text-accent"
          :size="15"
        /><strong>{{ r.peer.label }}</strong>
      </button>
      <p class="text-xs leading-5 break-all text-ink-soft">
        {{ r.incoming ? "来自" : "指向" }} · {{ layerNames[r.edge.layer] }} ·
        {{ confidenceNames[r.edge.confidence] }}<br>{{ r.edge.label }}
      </p>
      <button
        v-if="r.edge.path"
        type="button"
        class="text-left font-mono text-xs break-all text-accent hover:underline"
        @click="emit('source', r.edge)"
      >
        {{ r.edge.path }}:{{ r.edge.line }}
      </button>
    </div>
  </aside>
</template>
