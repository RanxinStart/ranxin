<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  isSlotDrag,
  isValueDrag,
  readSlotDrag,
  readValueDrag,
  useSceneComposer,
} from "../composables/useSceneComposer";
import type { SceneActions, SceneCategoryDef } from "../types";
import SceneCategoryManagerPanel from "./SceneCategoryManagerPanel.vue";
import SceneCategoryPanel from "./SceneCategoryPanel.vue";
import SceneResultPanel from "./SceneResultPanel.vue";
import SceneSlotPanel from "./SceneSlotPanel.vue";
import SceneTaskbar from "./SceneTaskbar.vue";
import SceneWindow from "./SceneWindow.vue";

type WinKind = "manage" | "values" | "slot" | "result";

interface Win {
  id: string;
  title: string;
  kind: WinKind;
  categoryId?: string;
  open: boolean;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
}

const EMPTY_CATEGORY: SceneCategoryDef = { id: "", name: "", order: 0, values: [] };

const {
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
} = useSceneComposer();

const actions: SceneActions = {
  addValue,
  renameValue,
  setValueDesc,
  removeValue,
  placeValue,
  clearSlot,
  startValueDrag,
  startSlotDrag,
};

const windows = ref<Win[]>([]);
const activeId = ref<string | null>(null);
const valueDragOver = ref(false);
const removeHovered = ref(false);
let zCounter = 20;

function geometry(kind: WinKind, index: number) {
  if (kind === "manage") return { x: 16, y: 16, width: 280, height: 520 };
  if (kind === "result") return { x: 16, y: 556, width: 280, height: 460 };
  if (kind === "values") return { x: 320 + index * 300, y: 16, width: 280, height: 520 };
  return { x: 320 + index * 440, y: 556, width: 420, height: 460 };
}

function makeWin(
  id: string,
  title: string,
  kind: WinKind,
  index: number,
  categoryId?: string,
): Win {
  return { id, title, kind, categoryId, open: true, ...geometry(kind, index), z: ++zCounter };
}

function syncWindows(): void {
  const existing = new Map(windows.value.map((win) => [win.id, win]));
  const next: Win[] = [existing.get("manage") ?? makeWin("manage", "分类管理", "manage", 0)];

  sortedCategories.value.forEach((category, index) => {
    const valuesId = `values:${category.id}`;
    const slotId = `slot:${category.id}`;
    const valueWin = existing.get(valuesId) ?? makeWin(valuesId, "", "values", index, category.id);
    const slotWin = existing.get(slotId) ?? makeWin(slotId, "", "slot", index, category.id);
    valueWin.title = `${category.name} · 值`;
    slotWin.title = `${category.name} · 预览`;
    next.push(valueWin, slotWin);
  });

  next.push(existing.get("result") ?? makeWin("result", "结果提示词", "result", 0));
  windows.value = next;
  if (!activeId.value) activeId.value = "manage";
}

watch(() => state.value.categories, syncWindows, { immediate: true, deep: true });
watch(sortedCategories, syncWindows);

const openWindows = computed(() => windows.value.filter((win) => win.open));
const taskbarWindows = computed(() =>
  windows.value.map(({ id, title, open }) => ({ id, title, open })),
);

function categoryFor(id?: string): SceneCategoryDef {
  return state.value.categories.find((item) => item.id === id) ?? EMPTY_CATEGORY;
}

function activate(id: string): void {
  const win = windows.value.find((item) => item.id === id);
  if (!win) return;
  win.open = true;
  activeId.value = id;
  win.z = ++zCounter;
}

function close(id: string): void {
  const win = windows.value.find((item) => item.id === id);
  if (!win) return;
  win.open = false;
  if (activeId.value === id) activeId.value = null;
}

function move(id: string, dx: number, dy: number): void {
  const win = windows.value.find((item) => item.id === id);
  if (!win) return;
  win.x = Math.max(0, win.x + dx);
  win.y = Math.max(0, win.y + dy);
}

function onValueDragOver(e: DragEvent): void {
  if (!isValueDrag(e)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  valueDragOver.value = true;
}

function onValueDragLeave(e: DragEvent): void {
  const next = e.relatedTarget as Node | null;
  if (next && (e.currentTarget as HTMLElement).contains(next)) return;
  valueDragOver.value = false;
}

function onValueDrop(e: DragEvent): void {
  if (!isValueDrag(e)) return;
  e.preventDefault();
  valueDragOver.value = false;
  const payload = readValueDrag(e);
  if (payload) placeValue(payload.categoryId, payload.valueId);
}

function onRemoveDragOver(e: DragEvent): void {
  if (!isSlotDrag(e)) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  removeHovered.value = true;
}

function onRemoveDragLeave(e: DragEvent): void {
  const next = e.relatedTarget as Node | null;
  if (next && (e.currentTarget as HTMLElement).contains(next)) return;
  removeHovered.value = false;
}

function onRemoveDrop(e: DragEvent): void {
  if (!isSlotDrag(e)) return;
  e.preventDefault();
  e.stopPropagation();
  removeHovered.value = false;
  const payload = readSlotDrag(e);
  if (payload) clearSlot(payload.categoryId);
}
</script>

<template>
  <div class="flex h-full flex-col gap-3 overflow-hidden px-4 pb-4">
    <section class="glass-card flex shrink-0 flex-wrap items-baseline gap-3 px-4 py-3">
      <h2 class="font-serif text-base font-semibold text-ink">分场景构建</h2>
      <span class="text-xs text-ink-mute">
        多窗口模式 · 左侧任务栏打开/切换窗口 · 拖到预览区任意位置即可应用；已放入
        {{ filledCount }}
        项。
      </span>
    </section>

    <div class="flex min-h-0 flex-1 gap-3">
      <SceneTaskbar
        :windows="taskbarWindows"
        :active-id="activeId"
        class="h-full self-stretch"
        @activate="activate"
      />

      <!-- biome-ignore lint/a11y/noStaticElementInteractions: 整个工作区都是原生 HTML5 拖放目标 -->
      <div
        class="relative h-full min-w-[1220px] flex-1 overflow-auto rounded-card border border-gold-line/40 bg-paper/25"
        @dragover="onValueDragOver"
        @dragleave="onValueDragLeave"
        @drop="onValueDrop"
      >
        <div
          v-if="valueDragOver"
          class="pointer-events-none absolute inset-0 z-[100] flex items-center justify-center bg-paper-soft/85 backdrop-blur-sm"
        >
          <div class="text-center">
            <p class="font-serif text-lg font-semibold text-gold">拖入即可应用</p>
            <p class="mt-1 text-xs text-ink-dim">松手后自动放入该值所属的分类窗口</p>
          </div>
        </div>

        <SceneWindow
          v-for="win in openWindows"
          :key="win.id"
          :title="win.title"
          :x="win.x"
          :y="win.y"
          :z="win.z"
          :width="win.width"
          :height="win.height"
          :active="activeId === win.id"
          @focus="activeId = win.id"
          @close="close(win.id)"
          @move="(dx: number, dy: number) => move(win.id, dx, dy)"
        >
          <SceneCategoryManagerPanel
            v-if="win.kind === 'manage'"
            :categories="sortedCategories"
            @add="addCategory"
            @rename="renameCategory"
            @remove="removeCategory"
          />
          <SceneCategoryPanel
            v-else-if="win.kind === 'values'"
            :category="categoryFor(win.categoryId)"
            :actions="actions"
          />
          <SceneSlotPanel
            v-else-if="win.kind === 'slot'"
            :category="categoryFor(win.categoryId)"
            :slots="state.slots"
            :actions="actions"
          />
          <SceneResultPanel v-else :prompt="prompt" />
        </SceneWindow>

        <!-- biome-ignore lint/a11y/noStaticElementInteractions: 原生 HTML5 拖放目标 -->
        <div
          class="absolute bottom-4 right-4 z-[60] rounded-button border border-dashed px-4 py-2 text-xs"
          :class="
            removeHovered
              ? 'border-sakura bg-sakura/10 text-sakura-deep'
              : 'border-gold-line/60 bg-paper-soft/70 text-ink-mute'
          "
          @dragover="onRemoveDragOver"
          @dragleave="onRemoveDragLeave"
          @drop="onRemoveDrop"
        >
          把已放入的项拖到此处移除
        </div>
      </div>
    </div>
  </div>
</template>
