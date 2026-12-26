<script setup lang="ts">
import { Minus, Plus, Scan } from "@lucide/vue";
import { computed, nextTick, ref, toRef, watch } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import { useMapViewport } from "@/composables/useMapViewport";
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
const { zoom, drag, transform, fit, scale, center, pan, shortcut } = useMapViewport(
  scene,
  toRef(props, "context"),
  {
    minFit: 0.52,
    preserveOnLayout: true,
    selectedBox: () => {
      const p = scene.value.byKey.get(selection.value.focused ?? "");
      return p && { x: p.x, y: p.y, w: studioNodeWidth, h: p.height };
    },
  },
);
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
  if (props.context === context && selection.value.focused === key) center();
}
defineExpose({ locate });

function handleKeys(event: KeyboardEvent) {
  if (event.key.toLowerCase() !== "f") shortcut(event);
}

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
  const bend = Math.min(42, Math.abs(end - start) / 2) * (rightward ? 1 : -1);
  return `M ${start} ${y1} C ${start + bend} ${y1} ${end - bend} ${y2} ${end} ${y2}`;
}
function groupEdgePath(group: StudioFileGroup) {
  const start = group.parent.x + studioNodeWidth;
  const end = group.x;
  const y1 = group.parent.y + studioHeadHeight / 2;
  const y2 = group.y + 12 + studioHeadHeight / 2;
  const bend = Math.min(42, (end - start) / 2);
  return `M ${start} ${y1} C ${start + bend} ${y1} ${end - bend} ${y2} ${end} ${y2}`;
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
    <div class="relative min-h-0 flex-1">
      <section
        ref="surface"
        data-studio-canvas
        aria-label="资源拓扑图"
        class="map-grid absolute inset-0 touch-none select-none overflow-clip bg-paper"
        :class="drag ? 'cursor-grabbing' : 'cursor-grab'"
        tabindex="-1"
        @pointerdown="pan"
        @keydown.self="handleKeys"
        @keydown.esc="selection = { ...selection, focused: null }"
      >
        <div
          data-studio-stage
          class="absolute top-0 left-0 isolate origin-top-left"
          :style="{ transform, width: `${scene.width}px`, height: `${scene.height}px` }"
        >
          <svg
            aria-hidden="true"
            class="pointer-events-none absolute overflow-visible text-ink-soft/40"
            :width="scene.width"
            :height="scene.height"
          >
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
              :stroke-width="
                group.files.some((file) => file.node.key === selection.focused) ? 2 : 1.25
              "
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
          </svg>
          <div
            v-for="group in scene.fileGroups"
            :key="group.parent.node.key"
            data-studio-file-group
            :data-columns="group.columns"
            aria-hidden="true"
            class="pointer-events-none absolute -z-10 rounded-2xl border border-line bg-surface/55 shadow-sm motion-safe:transition-[top,height,width,left] motion-safe:duration-200"
            :style="{
              left: `${group.x}px`,
              top: `${group.y}px`,
              width: `${group.width}px`,
              height: `${group.height}px`,
            }"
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
        </div>
      </section>
      <p
        class="pointer-events-none absolute bottom-2 left-2 hidden rounded-lg border border-line bg-surface/90 px-2 py-1 text-[10px] text-ink-soft @min-[650px]/app:block"
      >
        聚焦展开 · 按钮折叠 · 拖动画布与滚轮缩放
      </p>
      <div
        role="toolbar"
        aria-label="画布控制"
        class="absolute right-2 bottom-2 z-20 flex items-center gap-1 rounded-xl border border-line bg-surface p-1 shadow-sm"
      >
        <AppButton variant="ghost" size="sm" icon-label="缩小画布" @click="scale(0.8)"
          ><Minus :size="15" /></AppButton
        >
        <span class="min-w-9 text-center font-mono text-xs" data-diagram-zoom
          >{{ Math.round(zoom * 100) }}%</span
        >
        <AppButton variant="ghost" size="sm" icon-label="放大画布" @click="scale(1.25)"
          ><Plus :size="15" /></AppButton
        >
        <AppButton variant="ghost" size="sm" icon-label="适配画布" @click="fit"
          ><Scan :size="15" /></AppButton
        >
      </div>
    </div>
  </div>
</template>
