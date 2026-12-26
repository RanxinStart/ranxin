<script setup lang="ts">
import type { GraphLinkView, GraphNodeView } from "../types";
import SceneGraphNode from "./SceneGraphNode.vue";

defineProps<{
  nodes: GraphNodeView[];
  links: GraphLinkView[];
  pendingPath: string;
  connecting: boolean;
  hoverNodeId: string | null;
  size: { width: number; height: number };
}>();
const emit = defineEmits<{
  (e: "removeLink", from: string, to: string): void;
  (e: "dragStart", event: PointerEvent, node: GraphNodeView): void;
  (e: "outputDown", event: PointerEvent, id: string): void;
  (e: "inputUp", event: PointerEvent, id: string): void;
  (e: "inputClick", id: string): void;
  (e: "clear", id: string): void;
  (e: "contextMenu", event: MouseEvent, node: GraphNodeView): void;
  (e: "dragOverNode", event: DragEvent, node: GraphNodeView): void;
  (e: "dragLeaveNode"): void;
  (e: "dropOnNode", event: DragEvent, node: GraphNodeView): void;
}>();
</script>

<template>
  <div class="relative" :style="{ width: `${size.width}px`, height: `${size.height}px` }">
    <svg class="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <title>节点连线</title>
      <defs>
        <marker
          id="scene-arrow"
          markerWidth="20"
          markerHeight="20"
          viewBox="0 0 20 20"
          refX="20"
          refY="10"
          orient="auto"
          markerUnits="userSpaceOnUse"
        >
          <path d="M0,0 L0,20 L20,10 z" fill="#818cf8" />
        </marker>
      </defs>
      <g v-for="link in links" :key="`${link.from}-${link.to}`">
        <path
          :d="link.d"
          fill="none"
          stroke="#818cf8"
          stroke-width="2"
          marker-end="url(#scene-arrow)"
        />
        <!-- biome-ignore lint/a11y/noStaticElementInteractions: SVG 连线点击断开 -->
        <path
          :d="link.d"
          fill="none"
          stroke="transparent"
          stroke-width="12"
          class="cursor-pointer"
          style="pointer-events: stroke;"
          @click.stop="emit('removeLink', link.from, link.to)"
        />
      </g>
    </svg>

    <SceneGraphNode
      v-for="node in nodes"
      :key="node.id"
      :node="node"
      :connecting="connecting"
      :highlight="hoverNodeId === node.id"
      @dragover="emit('dragOverNode', $event, node)"
      @dragleave="emit('dragLeaveNode')"
      @drop="emit('dropOnNode', $event, node)"
      @drag-start="emit('dragStart', $event, node)"
      @output-down="emit('outputDown', $event, node.id)"
      @input-up="emit('inputUp', $event, node.id)"
      @input-click="emit('inputClick', node.id)"
      @clear="emit('clear', node.id)"
      @context-menu="emit('contextMenu', $event, node)"
    />

    <svg
      v-if="pendingPath"
      class="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible"
    >
      <title>连接预览</title>
      <path :d="pendingPath" fill="none" stroke="#6366f1" stroke-width="2" stroke-dasharray="5 4" />
    </svg>

    <div
      v-if="!nodes.length"
      class="pointer-events-none absolute left-1/2 top-1/3 -translate-x-1/2 text-sm text-slate-400"
    >
      把具体值拖进来，再从右侧端口连到下一个节点
    </div>
  </div>
</template>
