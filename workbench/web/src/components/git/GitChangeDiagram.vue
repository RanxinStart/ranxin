<script setup lang="ts">
import { FileCode2, FolderClosed, FolderOpen, GitPullRequest } from "@lucide/vue";
import { computed } from "vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import type { ContextAction } from "@/components/base/contextMenu";
import NodeLinkCanvas from "@/components/ui/NodeLinkCanvas.vue";
import NodeLinkCard from "@/components/ui/NodeLinkCard.vue";
import NodeLinkGroup from "@/components/ui/NodeLinkGroup.vue";
import { nodeLinkCurve } from "@/components/ui/nodeLinkGeometry";
import { changedFileDiagram, nodeHeight, nodeWidth } from "@/lib/changedFileDiagram";

const props = defineProps<{
  paths: string[];
  selected: string;
  expanded: boolean;
  context: string;
  status: (path: string) => string;
  fileMenu?: (path: string) => readonly ContextAction[];
}>();
const opened = defineModel<Set<string>>("opened", { required: true });
const emit = defineEmits<{ select: [path: string] }>();
const scene = computed(() => changedFileDiagram(props.paths, opened.value, props.expanded));
function selectedBox() {
  const node =
    scene.value.nodes.find((item) => !item.folder && item.path === props.selected) ??
    scene.value.nodes[0];
  return node && { x: node.x, y: node.y, w: nodeWidth, h: nodeHeight };
}
function visit(node: (typeof scene.value.nodes)[number]) {
  if (!node.path) return;
  if (!node.folder) {
    emit("select", node.path);
    return;
  }
  const next = new Set(opened.value);
  if (next.has(node.path)) next.delete(node.path);
  else next.add(node.path);
  opened.value = next;
}

const ordinaryWires = computed(() =>
  scene.value.edges
    .filter(
      ({ to }) =>
        !scene.value.groups.some((group) => group.members.some((member) => member.node === to)),
    )
    .map(({ from, to }) => {
      const x = from.x + nodeWidth;
      const y = from.y + nodeHeight / 2;
      const a = to.x - 6;
      const b = to.y + nodeHeight / 2;
      return {
        id: to.id,
        path: nodeLinkCurve({ x, y }, { x: a, y: b }, 30),
        a,
        b,
        active:
          to.path === props.selected || !!(to.path && props.selected.startsWith(`${to.path}/`)),
      };
    }),
);
const wires = computed(() => [
  ...ordinaryWires.value,
  ...scene.value.groups.map((group) => ({
    id: "group:" + group.parent.node.id,
    path: nodeLinkCurve(
      { x: group.parent.x + nodeWidth, y: group.parent.y + nodeHeight / 2 },
      { x: group.x - 6, y: group.y + 12 + nodeHeight / 2 },
      30,
    ),
    a: group.x - 6,
    b: group.y + 12 + nodeHeight / 2,
    active: group.members.some((member) => member.node.path === props.selected),
  })),
]);
</script>
<template>
  <NodeLinkCanvas
    label="变更文件节点图"
    :scene="scene"
    :context="context"
    :selected-box="selectedBox"
    :min-fit="0.55"
    show-locate
    animate-pan
  >
    <template #edges>
      <g
        v-for="edge in wires"
        :key="edge.id"
        :class="edge.active ? 'text-accent' : 'text-ink-soft/45'"
      >
        <path
          :d="edge.path"
          fill="none"
          stroke="currentColor"
          :stroke-width="edge.active ? 2 : 1.35"
        />
        <path :d="`M${edge.a},${edge.b - 4}l6,4l-6,4Z`" fill="currentColor" />
      </g>
    </template>
    <NodeLinkGroup
      v-for="group in scene.groups"
      :key="group.parent.node.key"
      :columns="group.columns"
      :x="group.x"
      :y="group.y"
      :width="group.width"
      :height="group.height"
    />
    <AppContextMenu
      v-for="node in scene.nodes"
      :key="node.id"
      label="变更文件操作"
      :items="node.folder ? [] : (fileMenu?.(node.path) ?? [])"
    >
      <NodeLinkCard
        as="button"
        type="button"
        :title="node.path || node.label"
        :aria-expanded="node.path && node.folder ? opened.has(node.path) || expanded : undefined"
        :aria-pressed="node.folder ? undefined : node.path === selected"
        :disabled="!node.path || (node.folder && expanded)"
        class="flex items-center gap-2 px-3 text-left enabled:hover:border-accent"
        :x="node.x"
        :y="node.y"
        :width="nodeWidth"
        :height="nodeHeight"
        :active="!node.folder && node.path === selected"
        @click="visit(node)"
      >
        <span class="shrink-0 rounded-lg bg-accent-soft p-2 text-accent">
          <component
            :is="
              !node.path
                ? GitPullRequest
                : node.folder
                  ? opened.has(node.path) || expanded
                    ? FolderOpen
                    : FolderClosed
                  : FileCode2
            "
            :size="17"
          />
        </span>
        <span class="min-w-0">
          <strong class="block truncate text-[13px]">{{ node.label }}</strong>
          <span class="block truncate text-xs text-ink-soft">{{
            node.folder ? `${node.count} 个变更文件` : status(node.path)
          }}</span>
        </span>
      </NodeLinkCard>
    </AppContextMenu>
  </NodeLinkCanvas>
</template>
