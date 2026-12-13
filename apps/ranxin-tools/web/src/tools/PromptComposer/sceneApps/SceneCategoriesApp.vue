<script setup lang="ts">
import { FolderOpen, Pencil, Plus, Trash2 } from "@lucide/vue";
import { computed, ref } from "vue";
import { useToast } from "@/composables/useToast";
import type { SceneSession } from "@/tools/PromptComposer/sceneSession";
import type { SceneCategoryDef, SceneValueDef } from "@/tools/PromptComposer/types";
import SceneContentEditor from "../components/SceneContentEditor.vue";

const { session } = defineProps<{ session: SceneSession }>();

const categoryName = ref("");
const valueName = ref("");
const editingCategory = ref<string | null>(null);
const editedCategory = ref("");
const editingValue = ref<string | null>(null);
const editedValue = ref("");
const editingContent = ref<{ categoryId: string; valueId: string; text: string } | null>(null);
const toast = useToast();

const category = computed(() =>
  session.scene.state.value.categories.find((item) => item.id === session.activeId.value),
);
const editingText = computed({
  get: () => editingContent.value?.text ?? "",
  set: (value: string) => {
    if (editingContent.value) editingContent.value.text = value;
  },
});

function addCategory(): void {
  if (!categoryName.value.trim()) return;
  session.scene.addCategory(categoryName.value);
  categoryName.value = "";
}

function saveCategory(): void {
  if (editingCategory.value) {
    session.scene.renameCategory(editingCategory.value, editedCategory.value);
  }
  editingCategory.value = null;
}

function startCategoryEdit(item: SceneCategoryDef): void {
  editingCategory.value = item.id;
  editedCategory.value = item.name;
}

function addValue(): void {
  if (!category.value || !valueName.value.trim()) return;
  session.scene.addValue(category.value.id, valueName.value);
  valueName.value = "";
}

function saveValue(): void {
  if (category.value && editingValue.value) {
    session.scene.renameValue(category.value.id, editingValue.value, editedValue.value);
  }
  editingValue.value = null;
}

function startValueEdit(value: SceneValueDef): void {
  editingValue.value = value.id;
  editedValue.value = value.name;
}

function openContent(value: SceneValueDef): void {
  if (!category.value) return;
  editingContent.value = {
    categoryId: category.value.id,
    valueId: value.id,
    text: value.desc ?? "",
  };
}

function saveContent(): void {
  const current = editingContent.value;
  if (!current) return;
  session.scene.setValueDesc(current.categoryId, current.valueId, current.text);
  editingContent.value = null;
  toast.success("内容已保存");
}

function isPlaced(value: SceneValueDef): boolean {
  return session.scene.state.value.instances.some(
    (item) => item.categoryId === category.value?.id && item.valueId === value.id,
  );
}
</script>

<template>
  <main class="min-h-full bg-[#f3f5f9] px-5 pb-24 pt-7 text-slate-900 sm:px-8 sm:pt-9">
    <div class="mx-auto w-full max-w-none">
      <div class="flex items-start justify-between gap-4">
        <div>
          <p class="text-xs font-semibold uppercase tracking-[0.18em] text-amber-600">
            SCENE LIBRARY
          </p>
          <h1 class="mt-2 text-3xl font-bold tracking-tight">分类与具体值</h1>
          <p class="mt-2 text-sm leading-6 text-slate-500">
            用分类切换列表，把矩形卡片拖进预览或直接放入预览。
          </p>
        </div>
        <span
          class="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-700"
          ><FolderOpen :size="22" /></span
        >
      </div>

      <div class="mt-7 flex flex-wrap gap-2">
        <form
          class="flex min-w-[280px] flex-1 gap-2 rounded-2xl bg-white p-2 shadow-sm ring-1 ring-slate-900/5"
          @submit.prevent="addCategory"
        >
          <input
            v-model="categoryName"
            aria-label="新分类名称"
            maxlength="20"
            placeholder="新建分类，例如：背景"
            class="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm outline-none placeholder:text-slate-400"
          >
          <button
            type="submit"
            :disabled="!categoryName.trim()"
            class="flex h-10 items-center gap-1 rounded-xl bg-amber-500 px-4 text-sm font-semibold text-white disabled:opacity-40"
          >
            <Plus :size="16" />添加分类
          </button>
        </form>

        <form
          class="flex min-w-[280px] flex-1 gap-2 rounded-2xl bg-white p-2 shadow-sm ring-1 ring-slate-900/5"
          @submit.prevent="addValue"
        >
          <input
            v-model="valueName"
            aria-label="新标题名称"
            maxlength="30"
            :disabled="!category"
            :placeholder="category ? '添加标题（仅展示）' : '请先选择分类'"
            class="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm outline-none placeholder:text-slate-400 disabled:cursor-not-allowed"
          >
          <button
            type="submit"
            :disabled="!category || !valueName.trim()"
            class="flex h-10 items-center gap-1 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white disabled:opacity-40"
          >
            <Plus :size="16" />添加标题
          </button>
        </form>
      </div>

      <div class="mt-5 flex flex-wrap gap-2">
        <div
          v-for="item in session.scene.sortedCategories.value"
          :key="item.id"
          class="flex items-center gap-1 rounded-full bg-white px-2 py-1 shadow-sm ring-1 ring-slate-900/5"
          :class="item.id === category?.id ? 'ring-2 ring-amber-400' : ''"
        >
          <input
            v-if="editingCategory === item.id"
            v-model="editedCategory"
            aria-label="修改分类名称"
            maxlength="20"
            class="w-24 rounded-lg bg-white px-2 py-1 text-sm outline-none ring-1 ring-amber-400"
            @blur="saveCategory"
            @keydown.enter="saveCategory"
          >
          <button
            v-else
            type="button"
            class="px-2 py-1 text-sm font-medium"
            :class="item.id === category?.id ? 'text-amber-700' : 'text-slate-600'"
            @click="session.selectCategory(item.id)"
          >
            {{ item.name }}
            <span class="ml-1 text-xs text-slate-400">{{ item.values.length }}</span>
          </button>
          <button
            type="button"
            :aria-label="`重命名${item.name}`"
            class="text-slate-400 hover:text-slate-700"
            @click="startCategoryEdit(item)"
          >
            <Pencil :size="13" />
          </button>
          <button
            type="button"
            :aria-label="`删除${item.name}`"
            class="text-slate-400 hover:text-rose-600"
            @click="session.scene.removeCategory(item.id)"
          >
            <Trash2 :size="13" />
          </button>
        </div>
        <p v-if="!session.scene.sortedCategories.value.length" class="text-sm text-slate-400">
          还没有分类，先在上方添加。
        </p>
      </div>

      <template v-if="category">
        <div class="mb-3 mt-7 flex items-center justify-between px-1">
          <h2 class="text-sm font-semibold text-slate-700">{{ category.name }} · 标题</h2>
          <span class="text-xs text-slate-400">点击内容添加正文 · 拖动卡片放入预览</span>
        </div>

        <div
          v-if="!category.values.length"
          class="rounded-3xl bg-white px-6 py-12 text-center shadow-sm"
        >
          <p class="text-sm font-semibold">这里还没有具体值</p>
          <p class="mt-2 text-xs text-slate-400">在上方添加第一项，之后可编辑完整内容。</p>
        </div>

        <div v-else class="flex flex-wrap gap-3">
          <article
            v-for="value in category.values"
            :key="value.id"
            draggable="true"
            class="w-[320px] shrink-0 cursor-grab rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-900/5 active:cursor-grabbing"
            :class="isPlaced(value) ? 'ring-2 ring-emerald-400' : ''"
            @dragstart="
              session.scene.startValueDrag($event, { categoryId: category.id, valueId: value.id })
            "
          >
            <div class="flex items-center gap-2">
              <div class="min-w-0 flex-1">
                <input
                  v-if="editingValue === value.id"
                  v-model="editedValue"
                  aria-label="修改标题"
                  maxlength="30"
                  class="w-full rounded-lg bg-white px-2 py-1.5 text-sm font-semibold outline-none ring-1 ring-emerald-400"
                  @pointerdown.stop
                  @dragstart.prevent.stop
                  @blur="saveValue"
                  @keydown.enter="saveValue"
                >
                <h3 v-else class="truncate text-sm font-semibold text-slate-800">
                  {{ value.name }}
                </h3>
              </div>
              <button
                type="button"
                :aria-label="`重命名${value.name}`"
                class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-slate-400 shadow-sm ring-1 ring-slate-200 hover:text-slate-700 hover:ring-slate-300"
                @pointerdown.stop
                @dragstart.prevent.stop
                @click.stop="startValueEdit(value)"
              >
                <Pencil :size="16" />
              </button>
              <button
                type="button"
                :aria-label="`删除${value.name}`"
                class="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-slate-400 shadow-sm ring-1 ring-slate-200 hover:text-rose-600 hover:ring-rose-200"
                @pointerdown.stop
                @mousedown.stop
                @dragstart.prevent.stop
                @click.stop="session.scene.removeValue(category.id, value.id)"
              >
                <Trash2 :size="16" />
              </button>
            </div>

            <button
              type="button"
              class="mt-3 flex h-36 w-full flex-col items-start justify-start overflow-hidden rounded-2xl border border-dashed p-3 text-left transition"
              :class="
                value.desc?.trim()
                  ? 'border-transparent bg-slate-50/80 hover:bg-slate-100'
                  : 'border-slate-300 bg-slate-50/40 text-slate-400 hover:border-emerald-400 hover:text-emerald-600'
              "
              @pointerdown.stop
              @mousedown.stop
              @dragstart.prevent.stop
              @click.stop="openContent(value)"
            >
              <span
                v-if="value.desc?.trim()"
                class="line-clamp-5 block whitespace-pre-wrap break-all text-sm leading-6 text-slate-600"
                >{{
                  value.desc
                }}</span
              >
              <span v-else class="pt-1 text-left text-xs font-medium">点击添加内容</span>
            </button>
          </article>
        </div>
      </template>
    </div>

    <SceneContentEditor
      v-if="editingContent"
      v-model:text="editingText"
      @save="saveContent"
      @close="editingContent = null"
    />
  </main>
</template>
