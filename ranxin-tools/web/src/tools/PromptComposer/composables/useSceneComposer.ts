import { useStorage } from "@vueuse/core";
import { computed } from "vue";
import { useConfirm } from "@/composables/useConfirm";
import { useToast } from "@/composables/useToast";
import type { SceneComposerState, SceneSlots, SlotDragPayload, ValueDragPayload } from "../types";

/** 独立的文本值拖拽协议，不与图片拖拽共享 MIME */
export const VALUE_DRAG_MIME = "application/x-ranxin-prompt-composer-value";
export const SLOT_DRAG_MIME = "application/x-ranxin-prompt-composer-slot";
export const SCENE_STORAGE_KEY = "ranxin.promptComposer.scene.v1";

function createState(): SceneComposerState {
  return { categories: [], slots: {} };
}

/** 只拼接所选值的内容，不添加任何固定文案；长内容本身可以是一整段提示词 */
export function buildScenePrompt(state: SceneComposerState): string {
  const parts: string[] = [];
  const ordered = [...state.categories].sort((a, b) => a.order - b.order);

  for (const category of ordered) {
    const valueId = state.slots[category.id];
    if (!valueId) continue;
    const value = category.values.find((item) => item.id === valueId);
    if (!value) continue;
    const content = (value.desc || value.name).trim();
    if (content) parts.push(content);
  }

  return parts.join("\n");
}

export function valueContent(value: { name: string; desc?: string }): string {
  return (value.desc || value.name).trim();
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

/** 分类与值是本地界面配置，不是业务事实来源；结果写入只走 scene-manager API */
export function useSceneComposer() {
  const toast = useToast();
  const state = useStorage<SceneComposerState>(SCENE_STORAGE_KEY, createState(), localStorage);

  const sortedCategories = computed(() =>
    [...state.value.categories].sort((a, b) => a.order - b.order),
  );
  const prompt = computed(() => buildScenePrompt(state.value));
  const filledCount = computed(() => Object.keys(state.value.slots).length);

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
    delete state.value.slots[id];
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
    if (state.value.slots[categoryId] === valueId) delete state.value.slots[categoryId];
    toast.success("具体值已删除");
  }

  function placeValue(categoryId: string, valueId: string): void {
    const category = state.value.categories.find((item) => item.id === categoryId);
    if (!category?.values.some((item) => item.id === valueId)) return;
    const replaced = Boolean(state.value.slots[categoryId]);
    const slots: SceneSlots = state.value.slots;
    slots[categoryId] = valueId;
    toast.success(replaced ? `已替换「${category.name}」` : `已放入「${category.name}」`);
  }

  function clearSlot(categoryId: string): void {
    if (!state.value.slots[categoryId]) return;
    delete state.value.slots[categoryId];
  }

  function startValueDrag(e: DragEvent, payload: ValueDragPayload): void {
    if (!e.dataTransfer) return;
    e.dataTransfer.setData(VALUE_DRAG_MIME, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = "copy";
    e.stopPropagation();
  }

  function startSlotDrag(e: DragEvent, payload: SlotDragPayload): void {
    if (!e.dataTransfer) return;
    e.dataTransfer.setData(SLOT_DRAG_MIME, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = "move";
    e.stopPropagation();
  }

  return {
    state,
    sortedCategories,
    prompt,
    filledCount,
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
