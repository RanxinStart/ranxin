<script setup lang="ts">
import { Check, ChevronRight, Layers, Plus, Trash2, X } from "@lucide/vue";
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { onMounted, ref } from "vue";
import { apiClient } from "@/composables/useApi";
import type { PrePrompt } from "./types";

const props = defineProps<{
  selectedPrePromptId?: string | null;
}>();

const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();

const prePrompts = ref<PrePrompt[]>([]);
const selectedId = ref<string | null>(props.selectedPrePromptId || null);
const showAddForm = ref(false);
const addForm = ref({ title: "", content: "" });
const adding = ref(false);
const deletingId = ref<string | null>(null);
const expandedIds = ref<Set<string>>(new Set());

onMounted(async () => {
  await loadPrePrompts();
});

async function loadPrePrompts() {
  try {
    prePrompts.value = ((await apiClient.get("/pre-prompts")) as PrePrompt[]) || [];
  } catch (e) {
    console.error("Failed to load pre-prompts", e);
    prePrompts.value = [];
  }
}

async function addPrePrompt() {
  if (!addForm.value.title.trim()) return;
  adding.value = true;
  try {
    const item = (await apiClient.post("/pre-prompts", {
      title: addForm.value.title,
      content: addForm.value.content,
    })) as PrePrompt;
    prePrompts.value.push(item);
    selectedId.value = item.id;
    addForm.value = { title: "", content: "" };
    showAddForm.value = false;
    confirm({ selectedId: selectedId.value, prePrompts: prePrompts.value });
  } catch (e) {
    console.error("Failed to create pre-prompt", e);
    alert("创建失败，请重试");
  } finally {
    adding.value = false;
  }
}

async function deletePrePrompt(id: string) {
  deletingId.value = id;
  try {
    await apiClient.delete(`/pre-prompts/${id}`);
    prePrompts.value = prePrompts.value.filter((p) => p.id !== id);
    if (selectedId.value === id) {
      selectedId.value = null;
    }
    confirm({ selectedId: selectedId.value, prePrompts: prePrompts.value });
  } catch (e) {
    console.error("Failed to delete pre-prompt", e);
  } finally {
    deletingId.value = null;
  }
}

function selectPrePrompt(id: string) {
  selectedId.value = id;
  confirm({ selectedId: id, prePrompts: prePrompts.value });
}

function clearPrePrompt() {
  selectedId.value = null;
  confirm({ selectedId: null, prePrompts: prePrompts.value });
}

function toggleExpand(id: string) {
  const next = new Set(expandedIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  expandedIds.value = next;
}
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-8 animate-fade-in"
    @click.self="close(undefined)"
    @keydown.self.enter="close(undefined)"
    @keydown.self.space.prevent="close(undefined)"
  >
    <div
      class="w-full max-w-2xl max-h-[80vh] bg-white dark:bg-[#0b1020] rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden"
    >
      <div
        class="flex items-center justify-between px-6 py-4 border-b border-gray-200/50 dark:border-white/10 shrink-0"
      >
        <h5 class="font-bold text-gray-800 dark:text-gray-100">前置 Prompt 管理</h5>
        <button
          type="button"
          @click="close(undefined)"
          class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
        >
          <X class="w-5 h-5" />
        </button>
      </div>
      <div class="flex-1 overflow-y-auto custom-scrollbar p-6">
        <div
          v-if="showAddForm"
          class="mb-4 p-4 bg-blue-50 dark:bg-blue-500/10 border border-blue-200/50 dark:border-blue-500/30 rounded-xl"
        >
          <div class="flex items-center justify-between mb-3">
            <span class="text-sm font-bold text-gray-700 dark:text-gray-200">新增前置 Prompt</span>
            <button
              type="button"
              @click="showAddForm = false"
              class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
            >
              <X class="w-4 h-4" />
            </button>
          </div>
          <div class="space-y-3">
            <input
              v-model="addForm.title"
              type="text"
              placeholder="标题"
              class="w-full px-3 py-2 bg-white dark:bg-[#0b1020] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none"
            >
            <textarea
              v-model="addForm.content"
              rows="5"
              placeholder="前置 Prompt 内容..."
              class="w-full px-3 py-2 bg-white dark:bg-[#0b1020] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none resize-y font-mono"
            ></textarea>
            <div class="flex justify-end gap-2">
              <button
                type="button"
                @click="showAddForm = false"
                class="px-3 py-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              >
                取消
              </button>
              <button
                type="button"
                @click="addPrePrompt"
                :disabled="!addForm.title.trim() || adding"
                class="px-4 py-1.5 text-sm font-semibold bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 flex items-center gap-1.5"
              >
                <div
                  v-if="adding"
                  class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white"
                />
                添加
              </button>
            </div>
          </div>
        </div>

        <div
          v-if="prePrompts.length === 0 && !showAddForm"
          class="h-40 flex flex-col items-center justify-center text-gray-400"
        >
          <Layers class="w-10 h-10 mb-2 opacity-30" />
          <p class="text-sm">还没有前置 Prompt</p>
        </div>

        <div v-else class="space-y-2">
          <article
            v-for="item in prePrompts"
            :key="item.id"
            class="rounded-xl border transition-all cursor-pointer group"
            :class="
              selectedId === item.id
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/10'
                : 'border-gray-200/50 dark:border-white/10 hover:border-gray-300 dark:hover:border-white/20 bg-white dark:bg-[#12132b]'
            "
            @click="selectPrePrompt(item.id)"
            @keydown.self.enter="selectPrePrompt(item.id)"
            @keydown.self.space.prevent="selectPrePrompt(item.id)"
          >
            <div class="flex items-center gap-3 p-3">
              <div class="flex-1 min-w-0">
                <div class="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">
                  {{ item.title }}
                </div>
                <div class="text-xs text-gray-400 truncate mt-0.5">
                  {{ item.content.slice(0, 80) || "空内容" }}
                  {{ item.content.length > 80 ? "..." : "" }}
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  @click.stop="toggleExpand(item.id)"
                  class="p-1.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg text-gray-400 transition-colors"
                  title="展开/收起"
                >
                  <ChevronRight
                    class="w-4 h-4 transition-transform"
                    :class="expandedIds.has(item.id) ? 'rotate-90' : ''"
                  />
                </button>
                <Check v-if="selectedId === item.id" class="w-4 h-4 text-blue-500" />
                <button
                  type="button"
                  @click.stop="deletePrePrompt(item.id)"
                  :disabled="deletingId === item.id"
                  class="p-1.5 hover:bg-red-500/10 hover:text-red-500 rounded-lg text-gray-400 transition-colors disabled:opacity-50"
                >
                  <div
                    v-if="deletingId === item.id"
                    class="animate-spin rounded-full h-4 w-4 border-2 border-gray-300 border-t-gray-500"
                  />
                  <Trash2 v-else class="w-4 h-4" />
                </button>
              </div>
            </div>
            <div v-if="expandedIds.has(item.id)" class="px-3 pb-3">
              <pre
                v-text="item.content || '空内容'"
                class="text-xs text-gray-600 dark:text-gray-300 font-mono whitespace-pre-wrap leading-relaxed bg-gray-100/50 dark:bg-black/30 rounded-lg p-3"
              ></pre>
            </div>
          </article>
        </div>
      </div>
      <div
        class="px-6 py-4 border-t border-gray-200/50 dark:border-white/10 shrink-0 flex justify-between items-center"
      >
        <button
          v-if="selectedId"
          type="button"
          @click="clearPrePrompt"
          class="text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
        >
          不使用前置 Prompt
        </button>
        <span v-else></span>
        <button
          type="button"
          @click="showAddForm = !showAddForm"
          class="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
        >
          <Plus class="w-4 h-4" />
          新增
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.custom-scrollbar::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(156, 163, 175, 0.4);
  border-radius: 10px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: rgba(107, 114, 128, 0.6);
}
</style>
