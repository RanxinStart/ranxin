<script setup lang="ts">
import { ref } from "vue";
import type { SceneCategoryDef } from "../types";

defineProps<{ categories: SceneCategoryDef[] }>();

const emit = defineEmits<{
  (e: "add", name: string): void;
  (e: "rename", id: string, name: string): void;
  (e: "remove", id: string): void;
}>();

const newName = ref("");
const editingId = ref<string | null>(null);
const editingText = ref("");

function add(): void {
  if (!newName.value.trim()) return;
  emit("add", newName.value);
  newName.value = "";
}

function startRename(category: SceneCategoryDef): void {
  editingId.value = category.id;
  editingText.value = category.name;
}

function commitRename(): void {
  const id = editingId.value;
  editingId.value = null;
  if (!id || !editingText.value.trim()) return;
  emit("rename", id, editingText.value);
}
</script>

<template>
  <div class="flex h-full flex-col">
    <p class="mb-2 text-[11px] text-ink-mute">大分类可任意增删；输出要求也只是一个分类。</p>
    <div class="mb-2 flex gap-2">
      <input
        v-model="newName"
        class="min-w-0 flex-1 rounded-button border border-gold-line/60 bg-paper px-2 py-1 text-xs outline-none placeholder:text-ink-mute focus:border-gold"
        placeholder="新分类，如：背景"
        maxlength="20"
        @keydown.enter="add"
      >
      <button
        type="button"
        class="rounded-button border border-gold-line/70 px-2 text-xs text-gold hover:bg-gold/10"
        @click="add"
      >
        新建
      </button>
    </div>
    <div class="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
      <div
        v-for="category in categories"
        :key="category.id"
        class="flex items-center gap-2 rounded-button border border-gold-line/50 bg-paper px-2 py-1.5 text-xs text-ink"
      >
        <input
          v-if="editingId === category.id"
          v-model="editingText"
          class="min-w-0 flex-1 bg-transparent text-xs outline-none"
          @blur="commitRename"
          @keydown.enter="commitRename"
        >
        <span v-else class="min-w-0 flex-1 truncate">{{ category.name }}</span>
        <span class="font-mono text-[10px] text-ink-mute">{{ category.values.length }}</span>
        <button
          type="button"
          class="text-[10px] text-ink-dim hover:text-gold"
          title="改名"
          @click="startRename(category)"
        >
          ✎
        </button>
        <button
          type="button"
          class="text-[10px] text-ink-mute hover:text-sakura-deep"
          title="删除（需确认）"
          @click="emit('remove', category.id)"
        >
          ×
        </button>
      </div>
      <p v-if="categories.length === 0" class="text-xs text-ink-mute">还没有分类。</p>
    </div>
  </div>
</template>
