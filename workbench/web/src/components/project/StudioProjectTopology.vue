<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import NodeLinkCanvas from "@/components/ui/NodeLinkCanvas.vue";
import NodeLinkGroup from "@/components/ui/NodeLinkGroup.vue";
import { nodeLinkCurve } from "@/components/ui/nodeLinkGeometry";
import type { ArtifactView } from "@/types/workbench";
import type { StudioNode, StudioRelation } from "./creativeProjectModel";
import {
  expandTopology,
  focusTopology,
  initialTopology,
  layoutTopology,
  locateTopology,
  type StudioFileGroup,
  type StudioNodePosition,
  studioHeadHeight,
  studioNodeWidth,
  toggleTopology,
} from "./creativeTopology";
import StudioGraphNode from "./StudioGraphNode.vue";

const props = defineProps<{
  root: StudioNode;
  highlights: string[];
  relations: StudioRelation[];
  projectId: string;
  context: string;
}>();
const emit = defineEmits<{ open: [artifact: ArtifactView, trigger: EventTarget | null] }>();
const selection = ref(initialTopology(props.root, props.highlights));
watch(() => props.context, reset);
function reset() {
  selection.value = initialTopology(props.root, props.highlights);
}
const scene = computed(() => layoutTopology(props.root, selection.value, props.relations));
const canvas = useTemplateRef<InstanceType<typeof NodeLinkCanvas>>("canvas");
function selectedBox() {
  const p = scene.value.byKey.get(selection.value.focused ?? "");
  return p && { x: p.x, y: p.y, w: studioNodeWidth, h: p.height };
}
function focusNode(node: StudioNode) {
  selection.value = focusTopology(selection.value, node);
}
function toggleNode(node: StudioNode) {
  selection.value = toggleTopology(selection.value, node);
}

// 仅由图外的列表或搜索入口调用。图内选中、收起、展开不移动视口。
async function locate(key: string) {
  const next = locateTopology(selection.value, props.root, key);
  if (next.focused !== key) return;
  const context = props.context;
  selection.value = next;
  await nextTick();
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  if (props.context === context && selection.value.focused === key) canvas.value?.center();
}
defineExpose({ locate });

function edgePath(from: StudioNodePosition, to: StudioNodePosition, semantic = false) {
  const rightward = to.x >= from.x;
  const start = from.x + (rightward ? studioNodeWidth : 0);
  const end = to.x + (rightward ? 0 : studioNodeWidth);
  const y1 = from.y + studioHeadHeight / 2;
  const y2 = to.y + studioHeadHeight / 2;
  if (semantic && from.x === to.x) {
    const side = start + 26;
    return `M ${start} ${y1} C ${side} ${y1} ${side} ${y2} ${start} ${y2}`;
  }
  return nodeLinkCurve({ x: start, y: y1 }, { x: end, y: y2 });
}
function groupEdgePath(group: StudioFileGroup) {
  const start = group.parent.x + studioNodeWidth;
  const end = group.x;
  const y1 = group.parent.y + studioHeadHeight / 2;
  const y2 = group.y + 12 + studioHeadHeight / 2;
  return nodeLinkCurve({ x: start, y: y1 }, { x: end, y: y2 });
}
</script>

<template>
  <div class="flex min-h-0 min-w-0 flex-1 flex-col" data-studio-topology>
    <div
      class="flex shrink-0 flex-wrap items-center gap-1 border-b border-line bg-paper/40 px-2 py-1.5"
    >
      <AppButton size="sm" variant="ghost" @click="reset">恢复默认展开</AppButton>
      <AppButton size="sm" variant="ghost" @click="selection = expandTopology(root, selection)"
        >展开全部</AppButton
      >
      <AppButton
        size="sm"
        variant="ghost"
        @click="selection = { open: new Set([root.key]), focused: null }"
        >折叠全部</AppButton
      >
      <p class="ml-auto flex flex-wrap items-center gap-x-2 px-1 text-[10px] text-ink-soft">
        <span>{{ scene.nodes.length }} 个可见节点 · {{ root.count }} 件资源</span>
        <span v-if="scene.semantic.length" class="text-accent">实线归属 · 虚线关联</span>
      </p>
    </div>
    <NodeLinkCanvas
      ref="canvas"
      data-studio-canvas
      label="资源拓扑图"
      :scene="scene"
      :context="context"
      :selected-box="selectedBox"
      :min-fit="0.52"
      :stage-attrs="{ 'data-studio-stage': '' }"
      @escape="selection = { ...selection, focused: null }"
    >
      <template #edges>
        <path
          v-for="edge in scene.ownership"
          :key="edge.to.node.key"
          :d="edgePath(edge.from, edge.to)"
          fill="none"
          stroke="currentColor"
          :stroke-width="selection.focused === edge.to.node.key ? 2 : 1.25"
          :class="selection.focused === edge.to.node.key ? 'text-accent' : ''"
        />
        <path
          v-for="group in scene.fileGroups"
          :key="group.parent.node.key"
          :d="groupEdgePath(group)"
          fill="none"
          stroke="currentColor"
          :stroke-width="group.files.some((file) => file.node.key === selection.focused) ? 2 : 1.25"
          :class="
            group.files.some((file) => file.node.key === selection.focused) ? 'text-accent' : ''
          "
        />
        <g
          v-for="edge in scene.semantic"
          :key="JSON.stringify([edge.from.node.key, edge.to.node.key, edge.label])"
        >
          <path
            :d="edgePath(edge.from, edge.to, true)"
            fill="none"
            stroke="currentColor"
            stroke-dasharray="5 4"
            class="text-accent/55"
          />
          <text
            v-if="
              selection.focused === edge.from.node.key || selection.focused === edge.to.node.key
            "
            :x="(edge.from.x + edge.to.x + studioNodeWidth) / 2"
            :y="(edge.from.y + edge.to.y) / 2 + 22"
            class="fill-accent text-[10px] stroke-paper [paint-order:stroke] [stroke-width:4px]"
            text-anchor="middle"
          >
            {{ edge.label }}
          </text>
        </g>
      </template>
      <NodeLinkGroup
        v-for="group in scene.fileGroups"
        :key="group.parent.node.key"
        data-studio-file-group
        :columns="group.columns"
        :x="group.x"
        :y="group.y"
        :width="group.width"
        :height="group.height"
      />
      <StudioGraphNode
        v-for="position in scene.nodes"
        :key="position.node.key"
        :position="position"
        :project-id="projectId"
        :focused="selection.focused === position.node.key"
        :expanded="selection.open.has(position.node.key)"
        @focus-node="focusNode"
        @toggle="toggleNode"
        @open="(asset, trigger) => emit('open', asset, trigger)"
      />
      <template #overlay>
        <p
          class="pointer-events-none absolute bottom-2 left-2 hidden rounded-lg border border-line bg-surface/90 px-2 py-1 text-[10px] text-ink-soft @min-[650px]/app:block"
        >
          聚焦展开 · 按钮折叠 · 拖动画布与滚轮缩放
        </p>
      </template>
    </NodeLinkCanvas>
  </div>
</template>
