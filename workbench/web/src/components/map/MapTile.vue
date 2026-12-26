<script setup lang="ts">
import {
  Boxes,
  ChevronDown,
  ChevronUp,
  Container,
  Database,
  FileCode2,
  Globe2,
  Layers,
  Network,
  PlugZap,
  Route,
  Server,
  TableProperties,
  Waypoints,
  Workflow,
} from "@lucide/vue";
import { computed } from "vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import type { ContextAction } from "@/components/base/contextMenu";
import NodeLinkCard from "@/components/ui/NodeLinkCard.vue";
import { type Tile, tileH, tileW } from "@/lib/mapLayout";
import { nodeKind } from "@/lib/mapModel";

const props = defineProps<{
  tile: Tile;
  active: boolean;
  muted: boolean;
  changed: boolean;
  affected: boolean;
  collapsible: boolean;
  expanded: boolean;
  summary: string;
}>();
const emit = defineEmits<{ select: []; toggle: []; hover: [active: boolean] }>();
const icons = {
  host: Globe2,
  gateway: Waypoints,
  entry: Route,
  service: Server,
  database: Database,
  file: FileCode2,
  table: TableProperties,
  api: Workflow,
  mcp: PlugZap,
  handler: Container,
  migration: Layers,
  page: Boxes,
  network: Network,
};
const node = computed(() => props.tile.node);
const grouped = computed(() => props.tile.members.length > 1);
const title = computed(() =>
  grouped.value ? props.tile.members.map((n) => n.label).join(" · ") : node.value.label,
);
const subtitle = computed(() =>
  grouped.value
    ? props.tile.members.map((n) => n.label.split("-").at(-1)).join(" · ")
    : props.summary || `${nodeKind(node.value)} · ${node.value.project}`,
);
const color = computed(() => {
  switch (node.value.kind) {
    case "gateway":
    case "host":
      return "bg-accent text-surface";
    case "database":
    case "table":
    case "migration":
      return "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200";
    case "entry":
    case "page":
    case "api":
      return "bg-accent-soft text-accent";
    default:
      return "bg-teal-50 text-teal-800 dark:bg-teal-950 dark:text-teal-200";
  }
});
const menu = computed<ContextAction[]>(() => [
  { id: "details", label: "查看节点详情", select: () => emit("select") },
  ...(props.collapsible
    ? [
        {
          id: "toggle",
          label: props.expanded ? "收起服务" : "展开服务",
          icon: props.expanded ? ChevronUp : ChevronDown,
          select: () => emit("toggle"),
        },
      ]
    : []),
]);
</script>
<template>
  <NodeLinkCard
    as="div"
    :x="tile.x"
    :y="tile.y"
    :width="tileW"
    :height="tileH"
    :active="active"
    :muted="muted"
    class="flex items-center hover:border-accent"
  >
    <AppContextMenu :items="menu" :label="title + '节点操作'">
      <button
        @mouseenter="emit('hover', true)"
        @mouseleave="emit('hover', false)"
        @focus="emit('hover', true)"
        @blur="emit('hover', false)"
        type="button"
        class="flex h-full min-w-0 flex-1 items-center gap-2 px-2.5 text-left"
        :title="title"
        :aria-pressed="active"
        @click="emit('select')"
      >
        <span :class="color" class="shrink-0 rounded-lg p-2"
          ><component :is="grouped ? Layers : icons[node.kind]" :size="16" /></span
        >
        <span class="min-w-0">
          <strong class="block truncate text-[13px] leading-5">{{
            grouped ? `${tile.members.length} 个内部服务` : node.label
          }}</strong>
          <span class="block truncate text-[11px] text-ink-soft">{{ subtitle }}</span>
        </span>
      </button>
    </AppContextMenu>
    <button
      v-if="collapsible"
      type="button"
      class="mr-1.5 rounded-md bg-paper p-1 text-ink-soft hover:bg-accent-soft hover:text-accent"
      :aria-expanded="expanded"
      :title="expanded ? '收起服务' : '展开服务'"
      @click="emit('toggle')"
    >
      <component :is="expanded ? ChevronUp : ChevronDown" :size="13" />
    </button>
    <span
      v-if="changed"
      class="absolute -top-1 -right-1 h-3 w-3 rounded-full border-2 border-surface bg-amber-500"
      title="存在变更"
    />
    <span
      v-else-if="affected"
      class="absolute -top-1 -right-1 h-3 w-3 rounded-full border-2 border-surface bg-violet-500"
      title="可能受下游变更影响"
    />
  </NodeLinkCard>
</template>
