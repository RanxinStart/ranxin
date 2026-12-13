<script setup lang="ts">
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { ref } from "vue";
import ValueContentDialog from "@/popup/prompt-composer/ValueContentDialog.vue";
import type { SceneActions, SceneCategoryDef, SceneValueDef } from "../types";

const props = defineProps<{
  category: SceneCategoryDef;
  actions: SceneActions;
}>();

const newName = ref("");
const editingId = ref<string | null>(null);
const editingText = ref("");

function addValue(): void {
  if (!newName.value.trim()) return;
  props.actions.addValue(props.category.id, newName.value);
  newName.value = "";
}

function startRename(value: SceneValueDef): void {
  editingId.value = value.id;
  editingText.value = value.name;
}

function commitRename(): void {
  const id = editingId.value;
  editingId.value = null;
  if (!id || !editingText.value.trim()) return;
  props.actions.renameValue(props.category.id, id, editingText.value);
}

function contentOf(value: SceneValueDef): string {
  return (value.desc ?? "").trim() || value.name;
}

async function editContent(value: SceneValueDef): Promise<void> {
  const result = (await useFunctionComponent({
    component: ValueContentDialog,
    props: { name: value.name, content: value.desc ?? "" },
  })) as string | null;
  if (typeof result === "string") props.actions.setValueDesc(props.category.id, value.id, result);
}
</script>

<template>
  <div class="flex h-full flex-col">
    <p class="mb-2 text-[11px] text-ink-mute">
      拖动值即可应用；内容可写上千字，在这里完整换行显示。
    </p>
    <div class="mb-2 flex gap-2">
      <input
        v-model="newName"
        class="min-w-0 flex-1 rounded-button border border-gold-line/60 bg-paper px-2 py-1 text-xs outline-none placeholder:text-ink-mute focus:border-gold"
        placeholder="新值，如：月色"
        maxlength="30"
        @keydown.enter="addValue"
      >
      <button
        type="button"
        class="rounded-button border border-gold-line/70 px-2 text-xs text-gold hover:bg-gold/10"
        @click="addValue"
      >
        添加
      </button>
    </div>

    <div class="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
      <!-- biome-ignore lint/a11y/noStaticElementInteractions: 原生 HTML5 拖拽源 -->
      <div
        v-for="value in category.values"
        :key="value.id"
        class="rounded-button border border-gold-line/50 bg-paper p-2"
        draggable="true"
        @dragstart="actions.startValueDrag($event, { categoryId: category.id, valueId: value.id })"
      >
        <div class="flex items-center gap-1.5">
          <span class="cursor-grab text-[10px] text-ink-mute active:cursor-grabbing">⋮⋮</span>
          <input
            v-if="editingId === value.id"
            v-model="editingText"
            class="min-w-0 flex-1 bg-transparent text-xs text-ink outline-none"
            @click.stop
            @dragstart.prevent
            @blur="commitRename"
            @keydown.enter="commitRename"
          >
          <span v-else class="min-w-0 flex-1 truncate text-xs font-semibold text-ink">
            {{ value.name }}
          </span>
          <span v-if="value.desc" class="font-mono text-[10px] text-ink-mute">
            {{ value.desc.length }}
            字
          </span>
          <button
            type="button"
            class="rounded-md bg-gold/10 px-2 py-1 text-[10px] text-gold hover:bg-gold/20"
            title="放入预览"
            @click.stop="actions.placeValue(category.id, value.id)"
            @dragstart.prevent
          >
            放入预览
          </button>
          <button
            type="button"
            class="text-[10px] text-ink-dim hover:text-gold"
            title="编辑内容"
            @click.stop="editContent(value)"
            @dragstart.prevent
          >
            内容
          </button>
          <button
            type="button"
            class="text-[10px] text-ink-dim hover:text-gold"
            title="改名"
            @click.stop="startRename(value)"
            @dragstart.prevent
          >
            ✎
          </button>
          <button
            type="button"
            class="text-[10px] text-ink-mute hover:text-sakura-deep"
            title="删除（需确认）"
            @click.stop="actions.removeValue(category.id, value.id)"
            @dragstart.prevent
          >
            ×
          </button>
        </div>
        <div
          class="mt-1.5 max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-button border border-gold-line/40 bg-paper-soft/60 p-2 text-xs leading-relaxed text-ink-dim"
        >
          {{ contentOf(value) }}
        </div>
      </div>
      <p v-if="category.values.length === 0" class="text-xs text-ink-mute">
        该分类暂无值，先在上方添加。
      </p>
    </div>
  </div>
</template>
