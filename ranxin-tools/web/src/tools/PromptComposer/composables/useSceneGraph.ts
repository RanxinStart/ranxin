import { computed, type Ref, ref, watch } from "vue";
import type {
  SceneComposerState,
  SceneEffectKind,
  SceneGraphPosition,
  SceneGraphState,
  SceneSlots,
  SceneTemplate,
} from "../types";
import { GRAPH_NODE_HEIGHT, GRAPH_NODE_WIDTH } from "../types";
import { useSharedGraphState, useSharedTemplateState } from "./useComposerWorkspace";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function defaultPosition(index: number): SceneGraphPosition {
  return {
    x: 40 + (index % 3) * (GRAPH_NODE_WIDTH + 80),
    y: 40 + Math.floor(index / 3) * (GRAPH_NODE_HEIGHT + 60),
  };
}

/** 节点图状态与提示词顺序。链尾节点本身就是结果，不再有独立终点。 */
export function useSceneGraph(state: Ref<SceneComposerState>) {
  const graph = useSharedGraphState();
  const templates = useSharedTemplateState();
  const pendingSource = ref<string | null>(null);

  const activeIds = computed(() => [
    ...state.value.instances.map((instance) => instance.id),
    ...graph.value.effects.map((effect) => effect.id),
  ]);
  const rank = computed(() => new Map(activeIds.value.map((id, index) => [id, index])));

  const validLinks = computed(() => {
    const ids = new Set(activeIds.value);
    return graph.value.links.filter(
      (link) => link.from !== link.to && ids.has(link.from) && ids.has(link.to),
    );
  });

  const order = computed(() => {
    const ids = activeIds.value;
    const byRank = (a: string, b: string) =>
      (rank.value.get(a) ?? Number.MAX_SAFE_INTEGER) -
      (rank.value.get(b) ?? Number.MAX_SAFE_INTEGER);
    const incoming = new Map(ids.map((id) => [id, 0]));
    const outgoing = new Map<string, string>();
    for (const link of validLinks.value) {
      if (incoming.has(link.to)) incoming.set(link.to, (incoming.get(link.to) ?? 0) + 1);
      if (!outgoing.has(link.from)) outgoing.set(link.from, link.to);
    }

    const result: string[] = [];
    const visited = new Set<string>();
    for (const head of ids.filter((id) => !incoming.get(id)).sort(byRank)) {
      let cursor: string | undefined = head;
      while (cursor && !visited.has(cursor)) {
        visited.add(cursor);
        result.push(cursor);
        cursor = outgoing.get(cursor);
      }
    }
    for (const id of [...ids].sort(byRank)) {
      if (visited.has(id)) continue;
      visited.add(id);
      result.push(id);
    }
    return result;
  });

  function reaches(start: string, target: string): boolean {
    const outgoing = new Map<string, string>();
    for (const link of validLinks.value) {
      if (!outgoing.has(link.from)) outgoing.set(link.from, link.to);
    }
    let cursor: string | undefined = start;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor)) {
      if (cursor === target) return true;
      seen.add(cursor);
      cursor = outgoing.get(cursor);
    }
    return false;
  }

  function connect(from: string, to: string): boolean {
    pendingSource.value = null;
    if (from === to) return false;
    if (reaches(to, from)) return false;
    graph.value.links = [
      ...graph.value.links.filter((link) => link.from !== from && link.to !== to),
      { from, to },
    ];
    return true;
  }

  function removeLink(from: string, to: string): void {
    graph.value.links = graph.value.links.filter((link) => link.from !== from || link.to !== to);
  }

  function positionOf(id: string, index = 0): SceneGraphPosition {
    return graph.value.positions[id] ?? defaultPosition(index);
  }

  function setPosition(id: string, position: SceneGraphPosition): void {
    graph.value.positions[id] = { x: Math.round(position.x), y: Math.round(position.y) };
  }

  function syncNodes(ids = activeIds.value): void {
    const active = new Set(ids);
    for (const id of Object.keys(graph.value.positions)) {
      if (!active.has(id)) delete graph.value.positions[id];
    }
    graph.value.links = graph.value.links.filter(
      (link) => active.has(link.from) && active.has(link.to),
    );
    ids.forEach((id, index) => {
      if (!graph.value.positions[id]) graph.value.positions[id] = defaultPosition(index);
    });
  }

  watch(activeIds, syncNodes, { immediate: true, deep: true });

  /** 拖到已有节点上：用新值替换该节点，并继承原节点的位置与连线 */
  function replaceNode(targetId: string, categoryId: string, valueId: string): boolean {
    const category = state.value.categories.find((item) => item.id === categoryId);
    if (!category?.values.some((item) => item.id === valueId)) return false;
    const instance = state.value.instances.find((item) => item.id === targetId);
    if (!instance) return false;

    // 节点 id 不变，位置与连线自然保留；只改变它承载的具体值
    instance.categoryId = categoryId;
    instance.valueId = valueId;
    const slots: SceneSlots = {};
    for (const item of state.value.instances) slots[item.categoryId] = item.valueId;
    state.value.slots = slots;
    return true;
  }

  /** 在画布指定位置添加效果器节点，返回新节点 id */
  function addEffect(kind: SceneEffectKind, position: SceneGraphPosition): string {
    // id 必须是合法 UUID：后端 graph positions / effects 的 key 都是 Uuid 类型
    const id = crypto.randomUUID();
    graph.value.effects.push({ id, kind });
    graph.value.positions[id] = { x: Math.round(position.x), y: Math.round(position.y) };
    return id;
  }

  function removeEffect(id: string): void {
    const index = graph.value.effects.findIndex((effect) => effect.id === id);
    if (index < 0) return;
    graph.value.effects.splice(index, 1);
    delete graph.value.positions[id];
    graph.value.links = graph.value.links.filter((link) => link.from !== id && link.to !== id);
  }

  function snapshot(): SceneGraphState {
    return clone(graph.value);
  }

  function restore(next: SceneGraphState): void {
    graph.value = clone(next);
    syncNodes();
  }

  function saveTemplate(name: string): SceneTemplate | null {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const template: SceneTemplate = {
      id: crypto.randomUUID(),
      name: trimmed,
      savedAt: new Date().toISOString(),
      state: clone(state.value),
      graph: snapshot(),
    };
    templates.value = [template, ...templates.value];
    return template;
  }

  function loadTemplate(id: string): SceneTemplate | null {
    return templates.value.find((item) => item.id === id) ?? null;
  }

  async function removeTemplate(id: string): Promise<void> {
    templates.value = templates.value.filter((item) => item.id !== id);
  }

  return {
    graph,
    templates,
    order,
    pendingSource,
    connect,
    removeLink,
    positionOf,
    setPosition,
    replaceNode,
    addEffect,
    removeEffect,
    syncNodes,
    snapshot,
    restore,
    saveTemplate,
    loadTemplate,
    removeTemplate,
  };
}
