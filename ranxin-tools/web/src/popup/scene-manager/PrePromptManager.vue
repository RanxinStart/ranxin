<script setup lang="ts">
import { Check, ChevronRight, Layers, Pencil, Plus, Trash2, X } from "@lucide/vue";
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { computed, onMounted, ref } from "vue";
import { apiClient } from "@/composables/useApi";
import type { PrePrompt } from "./types";

const props = defineProps<{
  selectedPrePromptId?: string | null;
  /** pick：选择前置并返回内容；manage：仅独立管理（增删改），不返回值 */
  mode?: "pick" | "manage";
}>();

const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();

const isPick = computed(() => (props.mode ?? "pick") === "pick");

const prePrompts = ref<PrePrompt[]>([]);
const selectedId = ref<string | null>(props.selectedPrePromptId || null);
const editingId = ref<string | null>(null);
const showForm = ref(false);
const form = ref({ title: "", content: "" });
const saving = ref(false);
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

function openCreateForm() {
  editingId.value = null;
  form.value = { title: "", content: "" };
  showForm.value = true;
}

function openEditForm(item: PrePrompt) {
  editingId.value = item.id;
  form.value = { title: item.title, content: item.content };
  showForm.value = true;
}

function cancelForm() {
  showForm.value = false;
  editingId.value = null;
  form.value = { title: "", content: "" };
}

async function saveForm() {
  if (!form.value.title.trim()) return;
  saving.value = true;
  try {
    if (editingId.value) {
      const updated = (await apiClient.put(`/pre-prompts/${editingId.value}`, {
        title: form.value.title,
        content: form.value.content,
      })) as PrePrompt;
      const index = prePrompts.value.findIndex((p) => p.id === editingId.value);
      if (index >= 0) prePrompts.value[index] = updated;
      cancelForm();
    } else {
      const item = (await apiClient.post("/pre-prompts", {
        title: form.value.title,
        content: form.value.content,
      })) as PrePrompt;
      prePrompts.value.push(item);
      // 选择模式下，新建后直接选中并返回内容
      if (isPick.value) {
        selectedId.value = item.id;
        confirm({ selectedId: item.id, prePrompts: prePrompts.value });
        return;
      }
      cancelForm();
    }
  } catch (e) {
    console.error("Failed to save pre-prompt", e);
    alert("保存失败，请重试");
  } finally {
    saving.value = false;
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
    if (editingId.value === id) cancelForm();
  } catch (e) {
    console.error("Failed to delete pre-prompt", e);
  } finally {
    deletingId.value = null;
  }
}

function selectPrePrompt(id: string) {
  if (!isPick.value) return;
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
    class="fixed inset-0 z-50 bg-ink/30 backdrop-blur-md flex items-center justify-center p-8 animate-fade-in"
    @click.self="close(undefined)"
    @keydown.self.enter="close(undefined)"
    @keydown.self.space.prevent="close(undefined)"
  >
    <div
      class="w-full max-w-2xl max-h-[80vh] bg-[rgba(253,250,244,0.95)] rounded-[3px] shadow-dialog border border-gold-line flex flex-col overflow-hidden"
    >
      <div class="flex items-center justify-between px-6 py-4 border-b border-gold-line shrink-0">
        <div>
          <h5 class="font-serif font-bold text-ink">
            {{ isPick ? "选择前置 Prompt" : "前置 Prompt 管理" }}
          </h5>
          <p class="text-[11px] text-ink-mute mt-0.5">
            {{
              isPick
                ? "选择后会覆盖当前前置内容，保存场景时一并提交"
                : "前置 Prompt 独立维护，供场景与结果选用"
            }}
          </p>
        </div>
        <button
          type="button"
          @click="close(undefined)"
          class="text-ink-mute hover:text-ink transition-colors"
        >
          <X class="w-5 h-5" />
        </button>
      </div>
      <div class="flex-1 overflow-y-auto custom-scrollbar p-6">
        <div v-if="showForm" class="mb-4 p-4 bg-sky/10 border border-gold-line rounded-[3px]">
          <div class="flex items-center justify-between mb-3">
            <span class="text-sm font-bold text-ink">
              {{ editingId ? "编辑前置 Prompt" : "新增前置 Prompt" }}
            </span>
            <button type="button" @click="cancelForm" class="text-ink-mute hover:text-ink">
              <X class="w-4 h-4" />
            </button>
          </div>
          <div class="space-y-3">
            <input
              v-model="form.title"
              type="text"
              placeholder="标题"
              class="w-full px-3 py-2 bg-white/70 border border-gold-line rounded-[2px] text-sm text-ink focus:border-gold/50 focus:outline-none"
            >
            <textarea
              v-model="form.content"
              rows="5"
              placeholder="前置 Prompt 内容..."
              class="w-full px-3 py-2 bg-white/70 border border-gold-line rounded-[2px] text-sm text-ink focus:border-gold/50 focus:outline-none resize-y font-mono"
            ></textarea>
            <div class="flex justify-end gap-2">
              <button
                type="button"
                @click="cancelForm"
                class="px-3 py-1.5 text-sm text-ink-dim hover:text-ink"
              >
                取消
              </button>
              <button
                type="button"
                @click="saveForm"
                :disabled="!form.title.trim() || saving"
                class="px-4 py-1.5 text-sm font-semibold bg-gold text-white rounded-[2px] hover:bg-gold/85 transition-colors disabled:opacity-50 flex items-center gap-1.5"
              >
                <div
                  v-if="saving"
                  class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white"
                />
                {{ editingId ? "保存" : "添加" }}
              </button>
            </div>
          </div>
        </div>

        <div
          v-if="prePrompts.length === 0 && !showForm"
          class="h-40 flex flex-col items-center justify-center text-ink-mute"
        >
          <Layers class="w-10 h-10 mb-2 opacity-30" />
          <p class="text-sm">还没有前置 Prompt</p>
        </div>

        <div v-else class="space-y-2">
          <article
            v-for="item in prePrompts"
            :key="item.id"
            class="rounded-[3px] border transition-all cursor-pointer group"
            :class="
              isPick && selectedId === item.id
                ? 'border-gold/50 bg-gold/10'
                : 'border-gold-line hover:border-gold/40 bg-white/60'
            "
            @click="isPick ? selectPrePrompt(item.id) : toggleExpand(item.id)"
            @keydown.self.enter="isPick ? selectPrePrompt(item.id) : toggleExpand(item.id)"
            @keydown.self.space.prevent="isPick ? selectPrePrompt(item.id) : toggleExpand(item.id)"
          >
            <div class="flex items-center gap-3 p-3">
              <div class="flex-1 min-w-0">
                <div class="text-sm font-semibold text-ink truncate">
                  {{ item.title }}
                </div>
                <div class="text-xs text-ink-mute truncate mt-0.5">
                  {{ item.content.slice(0, 80) || "空内容" }}
                  {{ item.content.length > 80 ? "..." : "" }}
                </div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  @click.stop="openEditForm(item)"
                  class="p-1.5 hover:bg-ink/[0.06] rounded-[2px] text-ink-mute hover:text-sky transition-colors"
                  title="编辑"
                >
                  <Pencil class="w-4 h-4" />
                </button>
                <button
                  type="button"
                  @click.stop="toggleExpand(item.id)"
                  class="p-1.5 hover:bg-ink/[0.06] rounded-[2px] text-ink-mute transition-colors"
                  title="展开/收起"
                >
                  <ChevronRight
                    class="w-4 h-4 transition-transform"
                    :class="expandedIds.has(item.id) ? 'rotate-90' : ''"
                  />
                </button>
                <Check v-if="isPick && selectedId === item.id" class="w-4 h-4 text-gold" />
                <button
                  type="button"
                  @click.stop="deletePrePrompt(item.id)"
                  :disabled="deletingId === item.id"
                  class="p-1.5 hover:bg-rose-500/10 hover:text-rose-700 rounded-[2px] text-ink-mute transition-colors disabled:opacity-50"
                >
                  <div
                    v-if="deletingId === item.id"
                    class="animate-spin rounded-full h-4 w-4 border-2 border-gold-line border-t-gold"
                  />
                  <Trash2 v-else class="w-4 h-4" />
                </button>
              </div>
            </div>
            <div v-if="expandedIds.has(item.id)" class="px-3 pb-3">
              <pre
                v-text="item.content || '空内容'"
                class="text-xs text-ink-dim font-mono whitespace-pre-wrap leading-relaxed bg-ink/[0.04] rounded-[3px] p-3"
              ></pre>
            </div>
          </article>
        </div>
      </div>
      <div class="px-6 py-4 border-t border-gold-line shrink-0 flex justify-between items-center">
        <button
          v-if="isPick && selectedId"
          type="button"
          @click="clearPrePrompt"
          class="text-sm text-ink-dim hover:text-ink transition-colors"
        >
          不使用前置 Prompt
        </button>
        <span v-else></span>
        <button
          type="button"
          @click="showForm ? cancelForm() : openCreateForm()"
          class="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
        >
          <Plus class="w-4 h-4" />
          {{ showForm ? "收起表单" : "新增" }}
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
