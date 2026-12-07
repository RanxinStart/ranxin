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

const activeId = ref<string | null>(null);
const valueDragOver = ref(false);
const removeHovered = ref(false);

const activeCategory = computed(
  () => state.value.categories.find((item) => item.id === activeId.value) ?? EMPTY_CATEGORY,
);

watch(
  sortedCategories,
  (categories) => {
    if (!categories.some((item) => item.id === activeId.value)) {
      activeId.value = categories[0]?.id ?? null;
    }
  },
  { immediate: true },
);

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

defineExpose({ getText: () => prompt.value });
</script>

<template>
  <!-- biome-ignore lint/a11y/noStaticElementInteractions: 整个应用区域都是原生 HTML5 拖放目标 -->
  <div
    class="relative flex h-full flex-col gap-3 overflow-hidden"
    @dragover="onValueDragOver"
    @dragleave="onValueDragLeave"
    @drop="onValueDrop"
  >
    <div
      v-if="valueDragOver"
      class="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-paper-soft/85 backdrop-blur-sm"
    >
      <div class="text-center">
        <p class="font-serif text-lg font-semibold text-gold">拖入即可应用</p>
        <p class="mt-1 text-xs text-ink-dim">松手后自动放入该值所属的分类分区</p>
      </div>
    </div>

    <section class="glass-card shrink-0 p-3">
      <div class="mb-2 flex flex-wrap items-baseline gap-2">
        <h3 class="font-serif text-sm font-semibold text-ink">分类</h3>
        <span class="text-xs text-ink-mute"
          >输出要求也是一个普通分类 · 已放入 {{ filledCount }} 项</span
        >
      </div>
      <SceneCategoryManagerPanel
        :categories="sortedCategories"
        @add="addCategory"
        @rename="renameCategory"
        @remove="removeCategory"
      />
      <div class="mt-2 flex flex-wrap gap-2">
        <button
          v-for="category in sortedCategories"
          :key="category.id"
          type="button"
          class="rounded-button border px-2 py-1 text-xs"
          :class="
            category.id === activeId
              ? 'border-gold bg-gold/10 text-gold'
              : 'border-gold-line/50 text-ink-dim hover:border-gold'
          "
          @click="activeId = category.id"
        >
          {{ category.name }}
        </button>
      </div>
    </section>

    <div class="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.2fr)]">
      <section class="glass-card flex min-h-0 flex-col p-3">
        <h3 class="mb-2 shrink-0 font-serif text-sm font-semibold text-ink">
          {{ activeCategory.name ? `${activeCategory.name} · 具体值` : "具体值" }}
        </h3>
        <SceneCategoryPanel
          v-if="activeCategory.id"
          :category="activeCategory"
          :actions="actions"
          class="min-h-0 flex-1"
        />
        <p v-else class="text-xs text-ink-mute">先在上方新建一个分类。</p>
      </section>

      <div class="min-h-0 space-y-3 overflow-y-auto pr-1">
        <section class="glass-card p-3">
          <h3 class="mb-2 font-serif text-sm font-semibold text-ink">预览分区</h3>
          <SceneSlotPanel
            :categories="sortedCategories"
            :slots="state.slots"
            :actions="actions"
            :active-category-id="activeId"
            @select="activeId = $event"
          />
        </section>
        <SceneResultPanel :prompt="prompt" />
      </div>
    </div>

    <!-- biome-ignore lint/a11y/noStaticElementInteractions: 原生 HTML5 拖放目标 -->
    <div
      class="absolute bottom-4 right-4 z-40 rounded-button border border-dashed px-4 py-2 text-xs"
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
</template>
