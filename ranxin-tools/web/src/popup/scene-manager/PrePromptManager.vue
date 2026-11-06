<script setup lang="ts">
import { Check, ChevronDown, Layers, Pencil, Plus, Trash2, X } from "@lucide/vue";
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { computed, onMounted, ref } from "vue";
import { apiClient } from "@/composables/useApi";
import { useConfirm } from "@/composables/useConfirm";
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
const loading = ref(true);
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
  loading.value = true;
  try {
    prePrompts.value = ((await apiClient.get("/pre-prompts")) as PrePrompt[]) || [];
    // 选中项已不存在时清空选择
    if (selectedId.value && !prePrompts.value.some((p) => p.id === selectedId.value)) {
      selectedId.value = null;
    }
  } catch (e) {
    console.error("Failed to load pre-prompts", e);
    prePrompts.value = [];
  } finally {
    loading.value = false;
  }
}

function decodeHtmlEntities(raw: string): string {
  if (!raw) return "";
  const textarea = document.createElement("textarea");
  textarea.innerHTML = raw;
  return textarea.value;
}

function startCreate() {
  editingId.value = null;
  form.value = { title: "", content: "" };
  showForm.value = true;
}

function startEdit(item: PrePrompt) {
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
  const title = form.value.title.trim();
  if (!title || saving.value) return;
  saving.value = true;
  try {
    if (editingId.value) {
      await apiClient.put(`/pre-prompts/${editingId.value}`, {
        title,
        content: form.value.content,
      });
      editingId.value = null;
    } else {
      const created = (await apiClient.post("/pre-prompts", {
        title,
        content: form.value.content,
      })) as PrePrompt;
      // 选择模式下新建后直接选中，便于确认使用
      if (isPick.value) selectedId.value = created.id;
    }
    cancelForm();
    await loadPrePrompts();
  } catch (e) {
    console.error("Failed to save pre-prompt", e);
    alert("保存失败，请重试");
  } finally {
    saving.value = false;
  }
}

async function deletePrePrompt(item: PrePrompt) {
  const ok = await useConfirm({
    title: "删除前置 Prompt",
    message: `确定删除「${item.title}」吗？已引用该前置的场景不会自动变更。`,
    confirmText: "删除",
    variant: "danger",
  });
  if (!ok) return;
  deletingId.value = item.id;
  try {
    await apiClient.delete(`/pre-prompts/${item.id}`);
    if (selectedId.value === item.id) selectedId.value = null;
    if (editingId.value === item.id) cancelForm();
    await loadPrePrompts();
  } catch (e) {
    console.error("Failed to delete pre-prompt", e);
    alert("删除失败，请重试");
  } finally {
    deletingId.value = null;
  }
}

/** 选择模式：点击卡片选中（展开内容供确认），不影响管理模式的展开状态 */
function selectPrePrompt(id: string) {
  if (!isPick.value) {
    toggleExpand(id);
    return;
  }
  selectedId.value = id;
}

function toggleExpand(id: string) {
  const next = new Set(expandedIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  expandedIds.value = next;
}

function isExpanded(item: PrePrompt): boolean {
  return isPick.value ? selectedId.value === item.id : expandedIds.value.has(item.id);
}

/** 确认使用选中项：由调用方读取内容并写入草稿 */
function confirmSelection() {
  if (!selectedId.value) return;
  confirm({ selectedId: selectedId.value, prePrompts: prePrompts.value });
}

/** 明确不使用前置 */
function clearSelection() {
  confirm({ selectedId: null, prePrompts: prePrompts.value });
}

function handleClose() {
  close(undefined);
}
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    class="fixed inset-0 z-50 bg-ink/30 backdrop-blur-md flex items-center justify-center p-8 animate-fade-in"
    @click.self="handleClose"
    @keydown.self.enter="handleClose"
    @keydown.self.space.prevent="handleClose"
  >
    <div
      class="w-full max-w-2xl max-h-[80vh] bg-[rgba(253,250,244,0.95)] rounded-[3px] shadow-dialog border border-gold-line flex flex-col overflow-hidden"
    >
      <!-- 固定头部 -->
      <div class="flex items-center justify-between px-6 py-4 border-b border-gold-line shrink-0">
        <div class="min-w-0">
          <h5 class="font-serif font-bold text-ink">
            {{ isPick ? "选择前置 Prompt" : "前置 Prompt 管理" }}
          </h5>
          <p class="text-[11px] text-ink-mute mt-0.5">
            {{
              isPick
                ? "点击卡片选择，确认后覆盖当前前置内容"
                : "前置 Prompt 独立维护，供场景与结果选用"
            }}
          </p>
        </div>
        <button
          type="button"
          @click="handleClose"
          class="p-2 bg-ink/[0.04] hover:bg-ink/[0.08] text-ink-dim rounded-full transition-colors shrink-0"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- 独立滚动主体 -->
      <div class="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-6">
        <!-- 新增 / 编辑表单 -->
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
              placeholder="标题，例如：写实摄影风格约束"
              class="w-full px-3 py-2 bg-white/70 border border-gold-line rounded-[2px] text-sm text-ink focus:border-gold/50 focus:outline-none"
            >
            <textarea
              v-model="form.content"
              rows="6"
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

        <div v-if="loading" class="py-10 flex justify-center">
          <div class="animate-spin rounded-full h-8 w-8 border-2 border-gold-line border-t-gold" />
        </div>

        <div
          v-else-if="prePrompts.length === 0 && !showForm"
          class="h-40 flex flex-col items-center justify-center text-ink-mute"
        >
          <Layers class="w-10 h-10 mb-2 opacity-30" />
          <p class="text-sm">还没有前置 Prompt</p>
          <p class="text-xs mt-1">点击底部「新增」创建常用前置</p>
        </div>

        <div v-else class="space-y-2">
          <article
            v-for="item in prePrompts"
            :key="item.id"
            class="rounded-[3px] border transition-all cursor-pointer group"
            :class="
              isPick && selectedId === item.id
                ? 'border-gold/60 bg-gold/10'
                : 'border-gold-line hover:border-gold/40 bg-white/60'
            "
            @click="selectPrePrompt(item.id)"
            @keydown.self.enter="selectPrePrompt(item.id)"
            @keydown.self.space.prevent="selectPrePrompt(item.id)"
          >
            <div class="flex items-start gap-3 p-3.5">
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-2">
                  <span class="text-sm font-semibold text-ink truncate">{{ item.title }}</span>
                  <span
                    v-if="isPick && selectedId === item.id"
                    class="px-1 py-0.5 text-[9px] font-semibold bg-gold text-white rounded-[2px] shrink-0"
                    >已选</span
                  >
                </div>
                <p class="text-xs text-ink-mute mt-1 line-clamp-2 break-words">
                  {{ decodeHtmlEntities(item.content) || "空内容" }}
                </p>
              </div>

              <div class="flex items-center gap-1 shrink-0">
                <Check v-if="isPick && selectedId === item.id" class="w-4 h-4 text-gold" />
                <button
                  type="button"
                  @click.stop="startEdit(item)"
                  class="p-1.5 hover:bg-ink/[0.06] rounded-[2px] text-ink-mute hover:text-sky transition-colors"
                  title="编辑"
                >
                  <Pencil class="w-4 h-4" />
                </button>
                <ChevronDown
                  v-if="!isPick"
                  class="w-4 h-4 text-ink-mute transition-transform"
                  :class="isExpanded(item) ? 'rotate-180' : ''"
                />
                <button
                  type="button"
                  @click.stop="deletePrePrompt(item)"
                  :disabled="deletingId === item.id"
                  class="p-1.5 hover:bg-rose-500/10 hover:text-rose-700 rounded-[2px] text-ink-mute transition-colors disabled:opacity-50"
                  title="删除"
                >
                  <div
                    v-if="deletingId === item.id"
                    class="animate-spin rounded-full h-4 w-4 border-2 border-gold-line border-t-gold"
                  />
                  <Trash2 v-else class="w-4 h-4" />
                </button>
              </div>
            </div>

            <div v-if="isExpanded(item)" class="px-3.5 pb-3.5">
              <pre
                v-text="decodeHtmlEntities(item.content) || '空内容'"
                class="text-xs text-ink-dim font-mono whitespace-pre-wrap leading-relaxed bg-ink/[0.04] rounded-[3px] p-3 max-h-56 overflow-y-auto custom-scrollbar"
              ></pre>
            </div>
          </article>
        </div>
      </div>

      <!-- 固定底部 -->
      <div
        class="px-6 py-3.5 border-t border-gold-line shrink-0 flex items-center justify-between gap-3"
      >
        <div class="flex items-center gap-3 min-w-0">
          <span class="text-[11px] text-ink-mute">{{ prePrompts.length }} 条前置 Prompt</span>
          <button
            v-if="isPick && selectedId"
            type="button"
            @click="clearSelection"
            class="text-[11px] text-ink-mute hover:text-rose-700 transition-colors"
          >
            不使用前置
          </button>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            @click="startCreate"
            class="flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
          >
            <Plus class="w-4 h-4" />
            新增
          </button>
          <button
            v-if="isPick"
            type="button"
            @click="confirmSelection"
            :disabled="!selectedId"
            class="px-4 py-2 text-sm font-semibold bg-gold text-white rounded-[2px] hover:bg-gold/85 transition-colors disabled:opacity-50"
          >
            使用此前置
          </button>
        </div>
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
