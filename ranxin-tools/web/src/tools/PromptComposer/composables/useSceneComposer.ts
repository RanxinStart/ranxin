import { computed, ref } from "vue";
import { useConfirm } from "@/composables/useConfirm";
import { useToast } from "@/composables/useToast";
import type {
  SceneComposerState,
  SceneNodeInstance,
  SceneSlots,
  SlotDragPayload,
  ValueDragPayload,
} from "../types";
import { GRAPH_NODE_HEIGHT, GRAPH_NODE_WIDTH } from "../types";
import { useSharedSceneState } from "./useComposerWorkspace";

/** 独立的文本值拖拽协议，不与图片拖拽共享 MIME */
export const VALUE_DRAG_MIME = "application/x-ranxin-prompt-composer-value";
export const SLOT_DRAG_MIME = "application/x-ranxin-prompt-composer-slot";

/** 旧数据只有 slots，首次读取时补出实例 */
function ensureInstances(state: SceneComposerState): void {
  if (Array.isArray(state.instances)) return;
  state.instances = Object.entries(state.slots).map(([categoryId, valueId]) => ({
    id: `legacy-${categoryId}-${valueId}`,
    categoryId,
    valueId,
  }));
}

function rebuildSlots(state: SceneComposerState): void {
  const slots: SceneSlots = {};
  for (const instance of state.instances) slots[instance.categoryId] = instance.valueId;
  state.slots = slots;
}

/** 只拼接所选值的内容，不添加任何固定文案；长内容本身可以是一整段提示词 */
export function buildScenePrompt(
  state: SceneComposerState,
  order?: readonly string[],
  instances?: readonly SceneNodeInstance[],
): string {
  const parts: string[] = [];
  const contentOf = (categoryId: string, valueId: string): string => {
    const category = state.categories.find((item) => item.id === categoryId);
    const value = category?.values.find((item) => item.id === valueId);
    return value ? (value.desc ?? "").trim() : "";
  };

  if (instances?.length) {
    const rank = new Map(order?.map((id, index) => [id, index]) ?? []);
    const ordered = [...instances].sort(
      (a, b) =>
        (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    );
    for (const instance of ordered) {
      const content = contentOf(instance.categoryId, instance.valueId);
      if (content) parts.push(content);
    }
    return parts.join("\n");
  }

  const rank = new Map(order?.map((id, index) => [id, index]) ?? []);
  const ordered = [...state.categories].sort((a, b) => {
    const left = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const right = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    return left - right || a.order - b.order;
  });
  for (const category of ordered) {
    const content = contentOf(category.id, state.slots[category.id] ?? "");
    if (content) parts.push(content);
  }
  return parts.join("\n");
}

export function valueContent(value: { name: string; desc?: string }): string {
  return (value.desc ?? "").trim();
}

function hasMime(e: DragEvent, mime: string): boolean {
  return !!e.dataTransfer && Array.from(e.dataTransfer.types).includes(mime);
}

function readJson(e: DragEvent, mime: string): unknown {
  const raw = e.dataTransfer?.getData(mime);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function asValuePayload(raw: unknown): ValueDragPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const { categoryId, valueId } = record;
  if (typeof categoryId !== "string" || typeof valueId !== "string") return null;
  return { categoryId, valueId };
}

function asSlotPayload(raw: unknown): SlotDragPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const { categoryId } = record;
  if (typeof categoryId !== "string") return null;
  return { categoryId };
}

export function isValueDrag(e: DragEvent): boolean {
  return hasMime(e, VALUE_DRAG_MIME);
}

export function isSlotDrag(e: DragEvent): boolean {
  return hasMime(e, SLOT_DRAG_MIME);
}

export function readValueDrag(e: DragEvent): ValueDragPayload | null {
  return asValuePayload(readJson(e, VALUE_DRAG_MIME));
}

export function readSlotDrag(e: DragEvent): SlotDragPayload | null {
  return asSlotPayload(readJson(e, SLOT_DRAG_MIME));
}

/** 分类与值由数据库工作区提供，变更自动保存；结果写入仍走 scene-manager API */
export function useSceneComposer() {
  const toast = useToast();
  const state = useSharedSceneState();
  ensureInstances(state.value);
  /** 节点图给出的拼接顺序；为空时按实例创建顺序 */
  const orderOverride = ref<readonly string[]>([]);

  const sortedCategories = computed(() =>
    [...state.value.categories].sort((a, b) => a.order - b.order),
  );
  const prompt = computed(() =>
    buildScenePrompt(state.value, orderOverride.value, state.value.instances),
  );
  const filledCount = computed(
    () => state.value.instances.length || Object.keys(state.value.slots).length,
  );

  function addCategory(name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    const order = state.value.categories.reduce((max, item) => Math.max(max, item.order), -1) + 1;
    state.value.categories.push({
      id: crypto.randomUUID(),
      name: trimmed,
      order,
      values: [],
    });
    toast.success(`已新建分类：${trimmed}`);
  }

  function renameCategory(id: string, name: string): void {
    const category = state.value.categories.find((item) => item.id === id);
    const trimmed = name.trim();
    if (!category || !trimmed) return;
    category.name = trimmed;
  }

  async function removeCategory(id: string): Promise<void> {
    const category = state.value.categories.find((item) => item.id === id);
    if (!category) return;
    const ok = await useConfirm({
      title: "删除分类",
      message: `删除「${category.name}」及其全部选项值？预览区中该分类的选择也会清除。`,
      confirmText: "删除",
      variant: "danger",
    });
    if (!ok) return;
    state.value.categories = state.value.categories.filter((item) => item.id !== id);
    state.value.instances = state.value.instances.filter((item) => item.categoryId !== id);
    rebuildSlots(state.value);
    toast.success("分类已删除");
  }

  function addValue(categoryId: string, name: string, desc = ""): void {
    const category = state.value.categories.find((item) => item.id === categoryId);
    const trimmed = name.trim();
    if (!category || !trimmed) return;
    category.values.push({ id: crypto.randomUUID(), name: trimmed, desc: desc.trim() });
  }

  function renameValue(categoryId: string, valueId: string, name: string): void {
    const category = state.value.categories.find((item) => item.id === categoryId);
    const value = category?.values.find((item) => item.id === valueId);
    const trimmed = name.trim();
    if (!value || !trimmed) return;
    value.name = trimmed;
  }

  function setValueDesc(categoryId: string, valueId: string, content: string): void {
    const category = state.value.categories.find((item) => item.id === categoryId);
    const value = category?.values.find((item) => item.id === valueId);
    if (!value) return;
    const trimmed = content.trim();
    value.desc = trimmed;
  }

  async function removeValue(categoryId: string, valueId: string): Promise<void> {
    const category = state.value.categories.find((item) => item.id === categoryId);
    const value = category?.values.find((item) => item.id === valueId);
    if (!category || !value) return;
    const ok = await useConfirm({
      title: "删除具体值",
      message: `确定删除「${category.name} / ${value.name}」吗？已放入预览区的该项也会清除。`,
      confirmText: "删除",
      variant: "danger",
    });
    if (!ok) return;
    category.values = category.values.filter((item) => item.id !== valueId);
    state.value.instances = state.value.instances.filter(
      (item) => !(item.categoryId === categoryId && item.valueId === valueId),
    );
    rebuildSlots(state.value);
    toast.success("具体值已删除");
  }

  function addInstance(categoryId: string, valueId: string): string | null {
    const category = state.value.categories.find((item) => item.id === categoryId);
    if (!category?.values.some((item) => item.id === valueId)) return null;
    const id = crypto.randomUUID();
    state.value.instances.push({ id, categoryId, valueId });
    rebuildSlots(state.value);
    toast.success(`已添加「${category.name}」节点`);
    return id;
  }

  /** 旧版入口：一个分类只保留一个实例 */
  function placeValue(categoryId: string, valueId: string): void {
    const category = state.value.categories.find((item) => item.id === categoryId);
    if (!category?.values.some((item) => item.id === valueId)) return;
    state.value.instances = state.value.instances.filter((item) => item.categoryId !== categoryId);
    state.value.instances.push({ id: crypto.randomUUID(), categoryId, valueId });
    rebuildSlots(state.value);
    toast.success(`已放入「${category.name}」`);
  }

  function removeInstance(id: string): void {
    const index = state.value.instances.findIndex((item) => item.id === id);
    if (index < 0) return;
    state.value.instances.splice(index, 1);
    rebuildSlots(state.value);
  }

  function clearSlot(categoryId: string): void {
    const before = state.value.instances.length;
    state.value.instances = state.value.instances.filter((item) => item.categoryId !== categoryId);
    if (state.value.instances.length === before) return;
    rebuildSlots(state.value);
  }

  function attachDragGhost(
    e: DragEvent,
    categoryName: string,
    value: { name: string; desc?: string },
  ): void {
    if (!e.dataTransfer) return;
    const ghost = document.createElement("div");
    ghost.style.cssText = [
      "position:fixed",
      "top:-1000px",
      "left:-1000px",
      "box-sizing:border-box",
      `width:${GRAPH_NODE_WIDTH}px`,
      `height:${GRAPH_NODE_HEIGHT}px`,
      "overflow:hidden",
      "padding:12px 16px",
      "border-radius:16px",
      "border:1px solid rgba(99,102,241,.35)",
      "background:#fff",
      "box-shadow:0 16px 40px rgba(15,23,42,.25)",
      "font-family:system-ui,-apple-system,sans-serif",
      "pointer-events:none",
    ].join(";");
    const head = document.createElement("div");
    head.textContent = categoryName.toUpperCase();
    head.style.cssText = "font-size:11px;color:#6366f1;font-weight:700;letter-spacing:.08em";
    const title = document.createElement("div");
    title.textContent = value.name;
    title.style.cssText =
      "margin-top:10px;font-size:16px;font-weight:700;color:#1e293b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
    const body = document.createElement("div");
    body.textContent = (value.desc ?? "").trim().slice(0, 240) || "（未添加内容）";
    body.style.cssText =
      "margin-top:8px;font-size:12px;line-height:1.5;color:#64748b;white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:6;-webkit-box-orient:vertical;overflow:hidden";
    ghost.append(head, title, body);
    document.body.appendChild(ghost);
    e.dataTransfer.setDragImage(ghost, GRAPH_NODE_WIDTH / 2, GRAPH_NODE_HEIGHT / 2);
    window.setTimeout(() => ghost.remove(), 0);
  }

  function startValueDrag(e: DragEvent, payload: ValueDragPayload): void {
    if (!e.dataTransfer) return;
    e.dataTransfer.setData(VALUE_DRAG_MIME, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = "copy";
    const category = state.value.categories.find((item) => item.id === payload.categoryId);
    const value = category?.values.find((item) => item.id === payload.valueId);
    if (category && value) attachDragGhost(e, category.name, value);
    e.stopPropagation();
  }

  function startSlotDrag(e: DragEvent, payload: SlotDragPayload): void {
    if (!e.dataTransfer) return;
    e.dataTransfer.setData(SLOT_DRAG_MIME, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = "move";
    e.stopPropagation();
  }

  function setOrder(ids: readonly string[]): void {
    orderOverride.value = [...ids];
  }

  function replaceState(next: SceneComposerState): void {
    state.value = JSON.parse(JSON.stringify(next)) as SceneComposerState;
    ensureInstances(state.value);
    rebuildSlots(state.value);
    orderOverride.value = [];
  }

  return {
    state,
    sortedCategories,
    prompt,
    filledCount,
    setOrder,
    replaceState,
    addInstance,
    removeInstance,
    addCategory,
    renameCategory,
    removeCategory,
    addValue,
    renameValue,
    setValueDesc,
    removeValue,
    placeValue,
    clearSlot,
    startValueDrag,
    startSlotDrag,
    isValueDrag,
    isSlotDrag,
    readValueDrag,
    readSlotDrag,
  };
}
