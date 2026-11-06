<script setup lang="ts">
import { Check, Copy, FileText, Plus, Tag, Trash2, X } from "@lucide/vue";
import { useFunctionComponent, usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { useClipboard } from "@vueuse/core";
import { computed, onMounted, ref } from "vue";
import { apiClient } from "@/composables/useApi";
import { useConfirm } from "@/composables/useConfirm";
import PrePromptManager from "./PrePromptManager.vue";
import type {
  PrePromptManagerResult,
  PromptChild,
  PromptImage,
  PromptItem,
  PromptTag,
} from "./types";

const props = defineProps<{
  child: PromptChild;
  parentItem: PromptItem;
  /** 该结果自带的前置 Prompt 文本（与父级独立） */
  prePromptContent?: string;
}>();

const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();

// 两个独立 clipboard 实例，各自维护 copied 状态
const { copy: copyCurrent, copied: copiedCurrent } = useClipboard();
const { copy: copyFull, copied: copiedFull } = useClipboard();

// 前置 Prompt 是否有变更（用于关闭时通知父组件刷新）
const prePromptChanged = ref(false);
// 图片标签是否有变更（用于关闭时通知父组件刷新）
const tagsChanged = ref(false);

// ===== 前置 Prompt（结果独立文本字段，与父级分开） =====
const prePromptDraft = ref(props.child?.pre_prompt || props.prePromptContent || "");

/** 完整 Prompt：该结果自己的前置 + 当前 Prompt（与父级独立） */
const fullPrompt = computed(() => {
  const pre = prePromptDraft.value || "";
  const cur = props.child?.current_prompt || "";
  return pre && cur ? `${pre}\n\n${cur}` : pre || cur;
});

/** 复制当前 Prompt（不含前置） */
function copyCurrentPrompt() {
  copyCurrent(props.child?.current_prompt || "");
}

/** 完整复制：前置 + 当前 Prompt */
function copyFullPrompt() {
  copyFull(fullPrompt.value);
}

/** 保存该结果自己的前置 Prompt 文本 */
async function savePrePrompt() {
  if (!props.parentItem?.id || !props.child?.id) return;
  try {
    await apiClient.put(`/prompt-items/${props.parentItem.id}/results/${props.child.id}`, {
      pre_prompt: prePromptDraft.value,
    });
    props.child.pre_prompt = prePromptDraft.value;
    prePromptChanged.value = true;
  } catch (e) {
    console.error("Failed to save pre-prompt", e);
  }
}

/** 从库中选择前置：只覆盖当前文本，点保存时写入该结果 */
async function openPrePromptManager() {
  const result = (await useFunctionComponent({
    component: PrePromptManager,
    props: { mode: "pick" },
  })) as PrePromptManagerResult | null;
  if (!result?.selectedId) return;
  const picked = result.prePrompts?.find((p) => p.id === result.selectedId);
  if (picked) prePromptDraft.value = picked.content;
}

function clearPrePrompt() {
  prePromptDraft.value = "";
}

function getImages(target: PromptItem | null | undefined, type: "input" | "output"): PromptImage[] {
  if (!target?.images) return [];
  return target.images.filter((img) => img.image_type === type);
}

function getChildCoverImage(child: PromptChild | null): PromptImage | null {
  if (!child?.images?.length) return null;
  const output = child.images.find((img) => img.image_type === "output");
  if (output) return output;
  const input = child.images.find((img) => img.image_type === "input");
  if (input) return input;
  return child.images[0];
}

const coverImage = computed(() => getChildCoverImage(props.child));

const outputImages = computed(() => getImages(props.child, "output"));
const inputImages = computed(() => getImages(props.child, "input"));

// ===== 标签：独立维护，贴到单张输出图 =====
const allTags = ref<PromptTag[]>([]);
// 当前展开标签选择器的图片 id
const tagPickerImageId = ref<string | null>(null);

onMounted(async () => {
  await loadTags();
});

async function loadTags() {
  try {
    allTags.value = ((await apiClient.get("/prompt-tags")) as PromptTag[]) || [];
  } catch (e) {
    console.error("Failed to load tags", e);
  }
}

function isTagSelected(img: PromptImage, tagId: string): boolean {
  return (img.tags || []).some((t) => t.id === tagId);
}

function toggleTagPicker(imageId: string) {
  tagPickerImageId.value = tagPickerImageId.value === imageId ? null : imageId;
}

/** 切换单张图片的某个标签：整组标签一起提交，返回最新标签列表 */
async function toggleTag(img: PromptImage, tag: PromptTag) {
  if (!img?.id) return;
  const currentIds = (img.tags || []).map((t) => t.id);
  const nextIds = currentIds.includes(tag.id)
    ? currentIds.filter((id) => id !== tag.id)
    : [...currentIds, tag.id];
  try {
    const updated = (await apiClient.put(`/prompt-tags/images/${img.id}/tags`, {
      tag_ids: nextIds,
    })) as PromptTag[];
    img.tags = updated;
    tagsChanged.value = true;
  } catch (e) {
    console.error("Failed to update image tags", e);
    alert("保存标签失败，请重试");
  }
}

/** 关闭弹窗：若有变更则通知父组件刷新 */
function handleClose() {
  if (prePromptChanged.value || tagsChanged.value) {
    confirm({ refresh: true });
  } else {
    close(undefined);
  }
}

function decodeHtmlEntities(raw: string): string {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = raw;
  return textarea.value;
}

const decodedPrompt = computed(() => decodeHtmlEntities(props.child.current_prompt || ""));

async function deleteChild() {
  if (!props.parentItem?.id) return;
  const ok = await useConfirm({
    title: "删除结果",
    message: "确定删除这个结果吗？此操作不可撤销。",
    confirmText: "删除",
    variant: "danger",
  });
  if (!ok) return;
  try {
    await apiClient.delete(`/prompt-items/${props.parentItem.id}/results/${props.child.id}`);
    confirm({ deleted: true });
  } catch (e) {
    console.error("Failed to delete child", e);
  }
}
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    class="fixed inset-0 z-50 bg-ink/30 backdrop-blur-md flex items-center justify-center p-6 animate-fade-in"
    @click.self="handleClose"
    @keydown.self.enter="handleClose"
    @keydown.self.space.prevent="handleClose"
  >
    <div
      class="w-full max-w-4xl h-[88vh] max-h-[92vh] bg-[rgba(253,250,244,0.95)] rounded-[3px] shadow-dialog border border-gold-line flex flex-col overflow-hidden relative"
    >
      <!-- 关闭按钮：右上角 -->
      <button
        type="button"
        @click="handleClose"
        class="absolute top-4 right-4 z-30 p-2 rounded-full bg-ink/55 hover:bg-ink/70 text-white transition-colors"
      >
        <X class="w-5 h-5" />
      </button>

      <!-- 主视图（样式保持不变）：左侧图片，右侧 Prompt -->
      <div class="h-[44vh] min-h-[260px] shrink-0 relative overflow-hidden">
        <img
          v-if="coverImage"
          :src="coverImage?.cos_url"
          alt=""
          class="absolute inset-y-0 left-0 w-[75%] h-full object-cover [mask-image:linear-gradient(to_right,black_0%,black_55%,transparent_100%)]"
        >
        <div
          v-else
          class="absolute inset-y-0 left-0 w-[75%] bg-gradient-to-br from-sakura/70 to-sky/70 [mask-image:linear-gradient(to_right,black_0%,black_55%,transparent_100%)]"
        ></div>

        <!-- 右侧：只放 Prompt -->
        <div
          class="absolute inset-y-0 right-0 w-[48%] bg-gradient-to-r from-paper/40 to-paper-soft/95 backdrop-blur-lg p-8 pl-12 shadow-dialog flex flex-col"
        >
          <div v-if="child.current_prompt" class="flex flex-col min-h-0 flex-1">
            <div class="flex items-center justify-between mb-2 shrink-0 pr-10">
              <div class="text-[10px] text-ink-mute font-semibold uppercase tracking-wider">
                Prompt
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  @click="copyCurrentPrompt"
                  class="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
                >
                  <Check v-if="copiedCurrent" class="w-3 h-3" />
                  <Copy v-else class="w-3 h-3" />
                  {{ copiedCurrent ? "已复制" : "复制" }}
                </button>
                <button
                  type="button"
                  @click="copyFullPrompt"
                  class="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
                  title="完整复制：该结果的前置 Prompt + 当前 Prompt"
                >
                  <Check v-if="copiedFull" class="w-3 h-3" />
                  <Copy v-else class="w-3 h-3" />
                  {{ copiedFull ? "已复制" : "完整复制" }}
                </button>
              </div>
            </div>
            <pre
              v-text="decodedPrompt"
              class="text-sm text-ink font-mono whitespace-pre-wrap leading-relaxed bg-white/60 rounded-[3px] p-4 overflow-y-auto custom-scrollbar break-words flex-1 min-h-0"
            ></pre>
          </div>
          <div v-else class="flex-1 flex items-center justify-center text-sm text-ink-mute">
            该结果没有 Prompt
          </div>
        </div>
      </div>

      <!-- 输出图片：直接展示，两列网格，可贴标签（不再打开弹窗） -->
      <div class="flex-1 min-h-0 overflow-y-auto custom-scrollbar border-t border-gold-line">
        <div class="px-6 py-4">
          <div class="flex items-center justify-between mb-3">
            <span class="text-[10px] font-semibold uppercase tracking-wider text-ink-mute">
              输出图片 · {{ outputImages.length }} 张
            </span>
            <span class="text-[10px] text-ink-mute/70"> 点击「贴标签」为图片添加或移除标签 </span>
          </div>

          <div v-if="outputImages.length" class="grid grid-cols-2 gap-4">
            <article
              v-for="img in outputImages"
              :key="img.id"
              class="relative bg-white/60 border border-gold-line rounded-[3px]"
            >
              <div class="aspect-[4/3] overflow-hidden rounded-t-[3px] bg-ink/[0.04]">
                <img :src="img.cos_url" alt="" loading="lazy" class="w-full h-full object-cover">
              </div>

              <div class="flex flex-wrap items-center gap-1.5 px-2 py-2 border-t border-gold-line">
                <span
                  v-for="tag in img.tags || []"
                  :key="tag.id"
                  class="px-1.5 py-0.5 text-[10px] font-semibold bg-gold/15 text-gold rounded-[2px]"
                >
                  {{ tag.name }}
                </span>
                <span v-if="!img.tags?.length" class="text-[10px] text-ink-mute/70">
                  暂无标签
                </span>
                <button
                  type="button"
                  @click="toggleTagPicker(img.id)"
                  class="ml-auto flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
                >
                  <Tag class="w-3 h-3" />
                  贴标签
                </button>
              </div>

              <!-- 标签选择器（卡片内嵌，非弹窗） -->
              <div
                v-if="tagPickerImageId === img.id"
                class="absolute inset-x-0 bottom-0 z-20 bg-paper-soft/95 backdrop-blur-md border-t border-gold-line p-3 shadow-glass"
              >
                <div class="flex items-center justify-between mb-2">
                  <span class="text-[10px] font-semibold uppercase tracking-wider text-ink-dim">
                    选择标签
                  </span>
                  <button
                    type="button"
                    @click="tagPickerImageId = null"
                    class="text-ink-mute hover:text-ink transition-colors"
                  >
                    <X class="w-3.5 h-3.5" />
                  </button>
                </div>
                <div
                  v-if="allTags.length"
                  class="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto custom-scrollbar"
                >
                  <button
                    v-for="tag in allTags"
                    :key="tag.id"
                    type="button"
                    @click="toggleTag(img, tag)"
                    class="px-2 py-1 text-[11px] font-medium rounded-[2px] border transition-colors"
                    :class="
                      isTagSelected(img, tag.id)
                        ? 'bg-gold text-white border-gold'
                        : 'bg-white/70 text-ink-dim border-gold-line hover:border-gold/40'
                    "
                  >
                    {{ tag.name }}
                  </button>
                </div>
                <div v-else class="text-[11px] text-ink-mute">
                  还没有标签，请先在首页「标签管理」中创建
                </div>
              </div>
            </article>
          </div>

          <div
            v-else
            class="py-10 text-center text-sm text-ink-mute border border-dashed border-gold-line rounded-[3px]"
          >
            该结果还没有输出图片
          </div>
        </div>
      </div>

      <!-- 底部：输入参考图 + 前置 Prompt 与删除 -->
      <div
        class="shrink-0 bg-[rgba(253,250,244,0.95)] backdrop-blur-lg border-t border-gold-line flex"
      >
        <!-- 左侧：输入参考图缩略 -->
        <div
          class="flex-1 min-w-0 flex items-center gap-3 px-6 py-4 overflow-x-auto custom-scrollbar"
        >
          <div v-if="inputImages.length" class="flex flex-col gap-1 shrink-0">
            <span
              class="px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider bg-ink/[0.04] text-ink-mute rounded-[2px] backdrop-blur-sm w-fit"
              >{{ inputImages.length }}
              张参考图</span
            >
            <div class="flex gap-3">
              <div
                v-for="img in inputImages"
                :key="img.id"
                class="w-20 h-20 rounded-[3px] overflow-hidden border border-gold-line"
              >
                <img :src="img.cos_url" alt="" class="w-full h-full object-cover">
              </div>
            </div>
          </div>
          <div v-else class="flex items-center justify-center w-full h-full text-sm text-ink-mute">
            暂无参考图
          </div>
        </div>

        <!-- 右侧：时间 + 前置 Prompt 编辑 + 删除 -->
        <div class="w-96 shrink-0 border-l border-gold-line px-6 py-4 flex flex-col gap-2">
          <div class="flex items-center justify-between shrink-0">
            <span class="text-[10px] text-ink-mute">
              {{ new Date(child.created_at).toLocaleString() }}
            </span>
            <button
              type="button"
              @click="deleteChild"
              class="flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-rose-500/10 text-rose-700 hover:bg-rose-500/15 rounded-[3px] transition-colors"
              title="删除该结果"
            >
              <Trash2 class="w-3.5 h-3.5" />
              删除
            </button>
          </div>

          <div class="flex flex-col gap-1.5 min-h-0 flex-1">
            <div class="flex items-center gap-1.5 shrink-0">
              <FileText class="w-3.5 h-3.5 text-sky" />
              <span class="text-[10px] font-semibold uppercase tracking-wider text-ink-dim"
                >前置 Prompt</span
              >
              <div class="ml-auto flex items-center gap-1.5">
                <button
                  type="button"
                  @click="openPrePromptManager"
                  class="flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
                >
                  <Plus class="w-3 h-3" />
                  选择
                </button>
                <button
                  v-if="prePromptDraft"
                  type="button"
                  @click="clearPrePrompt"
                  class="px-1.5 py-0.5 text-[10px] text-ink-mute hover:text-rose-700 transition-colors"
                >
                  清除
                </button>
                <button
                  type="button"
                  @click="savePrePrompt"
                  class="px-1.5 py-0.5 text-[10px] font-semibold bg-green-500/10 text-emerald-700 hover:bg-green-500/20 rounded-[2px] transition-colors"
                >
                  保存
                </button>
              </div>
            </div>
            <textarea
              v-model="prePromptDraft"
              placeholder="选择库中的前置会覆盖这里的内容..."
              class="w-full flex-1 min-h-16 px-2 py-1.5 bg-white/70 border border-gold-line rounded-[2px] text-xs text-ink font-mono leading-relaxed focus:border-gold focus:outline-none resize-none"
            ></textarea>
          </div>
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
