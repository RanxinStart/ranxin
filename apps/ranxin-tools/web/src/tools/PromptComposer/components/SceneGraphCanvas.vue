<script setup lang="ts">
import { useEventListener } from "@vueuse/core";
import { computed, reactive, ref } from "vue";
import { useToast } from "@/composables/useToast";
import { useNodeContextMenu } from "../composables/useNodeContextMenu";
import {
  isSlotDrag,
  isValueDrag,
  readSlotDrag,
  readValueDrag,
} from "../composables/useSceneComposer";
import type { SceneSession } from "../sceneSession";
import type { GraphLinkView, GraphNodeView, SceneEffectKind } from "../types";
import { GRAPH_NODE_HEIGHT, GRAPH_NODE_WIDTH, GRAPH_PORT_OFFSET_Y, SCENE_EFFECTS } from "../types";
import SceneCanvasContextMenu from "./SceneCanvasContextMenu.vue";
import SceneGraphBoard from "./SceneGraphBoard.vue";
import SceneGraphControls from "./SceneGraphControls.vue";
import SceneNodeContextMenu from "./SceneNodeContextMenu.vue";

const { session } = defineProps<{ session: SceneSession }>();
const toast = useToast();
const pendingSource = session.graph.pendingSource;
const canvas = ref<HTMLDivElement | null>(null);
const drag = ref<{ id: string; sx: number; sy: number; ox: number; oy: number } | null>(null);
const cursor = ref({ x: 0, y: 0 });
const hoverNodeId = ref<string | null>(null);
const scale = ref(1);
const pan = reactive({ x: 0, y: 0 });
const panning = ref(false);
const panStart = ref<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

const placed = computed(() =>
  session.scene.state.value.instances.flatMap((instance) => {
    const category = session.scene.state.value.categories.find(
      (item) => item.id === instance.categoryId,
    );
    const value = category?.values.find((item) => item.id === instance.valueId);
    return category && value
      ? [{ id: instance.id, categoryName: category.name, valueName: value.name, value }]
      : [];
  }),
);
const nodes = computed<GraphNodeView[]>(() => {
  const values: GraphNodeView[] = placed.value.map((item, index) => ({
    kind: "value",
    id: item.id,
    categoryName: item.categoryName,
    valueName: item.valueName,
    content: (item.value.desc ?? "").trim(),
    pos: session.graph.positionOf(item.id, index),
  }));
  const effects: GraphNodeView[] = session.graph.graph.value.effects.map((effect) => {
    // 未知 kind 可能来自更新版本的前端，给占位定义保证节点可见、可删除，不崩溃
    const def = SCENE_EFFECTS[effect.kind] ?? {
      name: `未知效果器（${effect.kind}）`,
      description: "当前版本不支持该效果器，请升级后用创建它的版本打开",
      color: "#64748b",
    };
    return {
      kind: "effect",
      id: effect.id,
      effectKind: effect.kind,
      effectName: def.name,
      effectDescription: def.description,
      color: def.color,
      pos: session.graph.positionOf(effect.id),
    };
  });
  return [...values, ...effects];
});
const nodeMap = computed(() => new Map(nodes.value.map((node) => [node.id, node])));
const { contextMenu, contextNode, openContext, viewContext, clearContext } = useNodeContextMenu(
  session,
  nodeMap,
  toast,
);
const canvasMenu = ref<{ x: number; y: number } | null>(null);

/** 画布空白处右键：打开添加效果器菜单 */
function openCanvasMenu(event: MouseEvent): void {
  const target = event.target as HTMLElement;
  if (target.closest("[data-graph-node]")) return;
  event.preventDefault();
  contextMenu.value = null;
  canvasMenu.value = { x: event.clientX, y: event.clientY };
}

function addEffect(kind: SceneEffectKind): void {
  if (!canvasMenu.value) return;
  const point = toCanvas({
    clientX: canvasMenu.value.x,
    clientY: canvasMenu.value.y,
  } as PointerEvent);
  session.graph.addEffect(kind, {
    x: point.x - GRAPH_NODE_WIDTH / 2,
    y: point.y - 80,
  });
  canvasMenu.value = null;
  toast.success(`已添加效果器「${SCENE_EFFECTS[kind].name}」`);
}

const canvasSize = computed(() => ({
  width: Math.max(1200, ...nodes.value.map((node) => node.pos.x + GRAPH_NODE_WIDTH + 120)),
  height: Math.max(700, ...nodes.value.map((node) => node.pos.y + GRAPH_NODE_HEIGHT + 120)),
}));

function outPort(id: string): { x: number; y: number } | null {
  const node = nodeMap.value.get(id);
  if (!node) return null;
  return { x: node.pos.x + GRAPH_NODE_WIDTH, y: node.pos.y + GRAPH_PORT_OFFSET_Y };
}

function inPort(id: string): { x: number; y: number } | null {
  const node = nodeMap.value.get(id);
  if (!node) return null;
  return { x: node.pos.x, y: node.pos.y + GRAPH_PORT_OFFSET_Y };
}

function curve(from: { x: number; y: number }, to: { x: number; y: number }): string {
  const bend = Math.max(40, Math.abs(to.x - from.x) / 2);
  const endX = to.x - 12;
  return `M${from.x},${from.y} C${from.x + bend},${from.y} ${endX - bend},${to.y} ${endX},${to.y}`;
}

const renderedLinks = computed<GraphLinkView[]>(() =>
  session.graph.graph.value.links.flatMap((link) => {
    const from = outPort(link.from);
    const to = inPort(link.to);
    if (!from || !to) return [];
    return [{ ...link, d: curve(from, to) }];
  }),
);
const pendingPath = computed(() => {
  const from = pendingSource.value ? outPort(pendingSource.value) : null;
  return from ? curve(from, cursor.value) : "";
});

function toCanvas(event: PointerEvent | DragEvent): { x: number; y: number } {
  const el = canvas.value;
  if (!el) return { x: 0, y: 0 };
  const rect = el.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left - pan.x) / scale.value,
    y: (event.clientY - rect.top - pan.y) / scale.value,
  };
}

function startPan(event: PointerEvent): void {
  if (event.button !== 0) return;
  const target = event.target as HTMLElement;
  if (target.closest("button, [data-graph-node]")) return;
  pendingSource.value = null;
  panStart.value = { sx: event.clientX, sy: event.clientY, ox: pan.x, oy: pan.y };
  panning.value = true;
}

function onWheel(event: WheelEvent): void {
  const previous = scale.value;
  const next = Math.min(2, Math.max(0.4, previous * (event.deltaY > 0 ? 0.9 : 1.1)));
  if (next === previous) return;
  const rect = canvas.value?.getBoundingClientRect();
  if (rect) {
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    pan.x = px - ((px - pan.x) * next) / previous;
    pan.y = py - ((py - pan.y) * next) / previous;
  }
  scale.value = next;
}

function zoom(factor: number): void {
  scale.value = Math.min(2, Math.max(0.4, scale.value * factor));
}

function resetView(): void {
  scale.value = 1;
  pan.x = 0;
  pan.y = 0;
}

function startDrag(event: PointerEvent, node: GraphNodeView): void {
  if (event.button !== 0) return;
  drag.value = {
    id: node.id,
    sx: event.clientX,
    sy: event.clientY,
    ox: node.pos.x,
    oy: node.pos.y,
  };
}

function startOutput(event: PointerEvent, id: string): void {
  if (event.button !== 0) return;
  pendingSource.value = pendingSource.value === id ? null : id;
  cursor.value = toCanvas(event);
}

function finishInput(event: PointerEvent, to: string): void {
  drag.value = null;
  if (!pendingSource.value) return;
  const from = pendingSource.value;
  if (!session.graph.connect(from, to)) toast.error("不能形成循环连线");
  event.preventDefault();
}

function clickInput(to: string): void {
  if (!pendingSource.value) return;
  const from = pendingSource.value;
  if (!session.graph.connect(from, to)) toast.error("不能形成循环连线");
}

function onPointerMove(event: PointerEvent): void {
  if (panning.value && panStart.value) {
    const start = panStart.value;
    pan.x = start.ox + event.clientX - start.sx;
    pan.y = start.oy + event.clientY - start.sy;
  }
  if (drag.value) {
    const current = drag.value;
    session.graph.setPosition(current.id, {
      x: current.ox + (event.clientX - current.sx) / scale.value,
      y: current.oy + (event.clientY - current.sy) / scale.value,
    });
  }
  if (pendingSource.value) cursor.value = toCanvas(event);
}

function endInteraction(): void {
  drag.value = null;
  panning.value = false;
  panStart.value = null;
}

useEventListener(window, "pointermove", onPointerMove);
useEventListener(window, "pointerup", endInteraction);
useEventListener(window, "pointercancel", endInteraction);
useEventListener(window, "keydown", (event: KeyboardEvent) => {
  if (event.key !== "Escape") return;
  pendingSource.value = null;
  endInteraction();
});

function dragOverNode(event: DragEvent, node: GraphNodeView): void {
  if (!isValueDrag(event) || node.kind === "effect") return;
  event.preventDefault();
  event.stopPropagation();
  hoverNodeId.value = node.id;
}

function dropOnNode(event: DragEvent, node: GraphNodeView): void {
  if (!isValueDrag(event)) return;
  if (node.kind === "effect") return;
  event.preventDefault();
  event.stopPropagation();
  hoverNodeId.value = null;
  const payload = readValueDrag(event);
  if (!payload) return;
  if (!session.graph.replaceNode(node.id, payload.categoryId, payload.valueId)) return;
  toast.success(`已替换「${node.categoryName}」节点`);
}

function clearNode(id: string): void {
  const node = nodeMap.value.get(id);
  if (node?.kind === "effect") {
    session.graph.removeEffect(id);
    toast.success(`已移除效果器「${node.effectName}」`);
    return;
  }
  session.scene.removeInstance(id);
}

function dragOver(event: DragEvent): void {
  hoverNodeId.value = null;
  if (isValueDrag(event) || isSlotDrag(event)) event.preventDefault();
}

function drop(event: DragEvent): void {
  if (isValueDrag(event)) {
    event.preventDefault();
    const payload = readValueDrag(event);
    if (payload) {
      const id = session.scene.addInstance(payload.categoryId, payload.valueId);
      if (id) {
        const point = toCanvas(event);
        session.graph.setPosition(id, {
          x: point.x - GRAPH_NODE_WIDTH / 2,
          y: point.y - GRAPH_NODE_HEIGHT / 2,
        });
      }
    }
    return;
  }
  if (isSlotDrag(event)) {
    event.preventDefault();
    const payload = readSlotDrag(event);
    if (payload) session.scene.clearSlot(payload.categoryId);
  }
}
</script>

<template>
  <div
    ref="canvas"
    role="application"
    aria-label="场景节点画布"
    class="relative h-full w-full overflow-hidden bg-slate-50/50 outline-none"
    @wheel.prevent="onWheel"
    @pointerdown="startPan"
    @click.self="pendingSource = null"
    @keydown.esc="pendingSource = null"
    @dragover="dragOver"
    @drop="drop"
    @contextmenu="openCanvasMenu"
  >
    <div
      class="absolute left-0 top-0 origin-top-left"
      :style="{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` }"
    >
      <SceneGraphBoard
        :nodes="nodes"
        :links="renderedLinks"
        :pending-path="pendingPath"
        :connecting="!!pendingSource"
        :hover-node-id="hoverNodeId"
        :size="canvasSize"
        @remove-link="session.graph.removeLink"
        @drag-start="startDrag"
        @output-down="startOutput"
        @input-up="finishInput"
        @input-click="clickInput"
        @clear="clearNode"
        @context-menu="openContext"
        @drag-over-node="dragOverNode"
        @drag-leave-node="hoverNodeId = null"
        @drop-on-node="dropOnNode"
      />
    </div>

    <SceneGraphControls :scale="scale" @zoom="zoom" @reset="resetView" />

    <Teleport to="body">
      <SceneNodeContextMenu
        v-if="contextMenu && contextNode"
        :x="contextMenu.x"
        :y="contextMenu.y"
        :name="contextNode.kind === 'effect' ? contextNode.effectName : contextNode.valueName"
        @view="viewContext"
        @clear="clearContext"
        @close="contextMenu = null"
      />
      <SceneCanvasContextMenu
        v-if="canvasMenu"
        :x="canvasMenu.x"
        :y="canvasMenu.y"
        @add-effect="addEffect"
        @close="canvasMenu = null"
      />
    </Teleport>
  </div>
</template>
