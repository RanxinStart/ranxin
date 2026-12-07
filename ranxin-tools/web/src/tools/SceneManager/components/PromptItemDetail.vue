<script setup lang="ts">
import {
  Check,
  ChevronDown,
  ClipboardCopy,
  Copy,
  FileText,
  Image as ImageIcon,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "@lucide/vue";
import { useFunctionComponent, usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { useClipboard } from "@vueuse/core";
import { computed, inject, onMounted, ref } from "vue";
import { apiClient } from "@/composables/useApi";
import { useConfirm } from "@/composables/useConfirm";
import { appContextKey } from "@/desktop/types";
import ChildResultDetail from "@/popup/scene-manager/ChildResultDetail.vue";
import ImagePreview from "@/popup/scene-manager/ImagePreview.vue";
import PrePromptManager from "@/popup/scene-manager/PrePromptManager.vue";
import ResultFormModal from "@/popup/scene-manager/ResultFormModal.vue";
import { createResultWithImages } from "@/popup/scene-manager/resultApi";
import type {
  ChildResultDetailResult,
  PrePromptManagerResult,
  PromptChild,
  PromptImage,
  PromptItem,
  ResultFormModalResult,
} from "@/popup/scene-manager/types";

const props = defineProps<{
  item: PromptItem;
}>();

const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();
// 两个独立 clipboard 实例，各自维护 copied 状态，避免两个复制按钮互相干扰
const { copy: copyCurrent, copied: copiedCurrent } = useClipboard();
const { copy: copyFull, copied: copiedFull } = useClipboard();

// ===== 详情数据 =====
const promptItem = ref<PromptItem | null>(null);
const loading = ref(true);
const saving = ref(false);
const saved = ref(false);

// ===== 前置 Prompt（独立文本字段，随保存一起提交） =====
const editablePrePrompt = ref("");

// ===== 当前 Prompt 编辑 =====
const editableCurrentPrompt = ref("");

// 正文 / 前置 Prompt 切换：默认展示正文
const activePromptTab = ref<"current" | "pre">("current");

/** 当前切换到的 Prompt 文本，textarea 双向绑定到对应字段 */
const activePromptText = computed({
  get: () =>
    activePromptTab.value === "current" ? editableCurrentPrompt.value : editablePrePrompt.value,
  set: (value: string) => {
    if (activePromptTab.value === "current") {
      editableCurrentPrompt.value = value;
    } else {
      editablePrePrompt.value = value;
    }
  },
});

// ===== 子结果列表 =====
const children = ref<PromptChild[]>([]);

// ===== 当前 Item 图片展示 =====
const showCurrentImages = ref(false);

const effectivePrompt = computed(() => {
  const pre = editablePrePrompt.value || "";
  const cur = editableCurrentPrompt.value || "";
  return pre && cur ? `${pre}\n\n${cur}` : pre || cur;
});

const inputImages = computed(() => getImages(promptItem.value, "input"));
const outputImages = computed(() => getImages(promptItem.value, "output"));

function imageUrls(list: PromptImage[]): string[] {
  return list.map((image) => image.cos_url);
}

onMounted(async () => {
  await fetchItem();
});

function initFromProps() {
  editableCurrentPrompt.value =
    promptItem.value?.current_prompt || props.item?.current_prompt || "";
  editablePrePrompt.value = promptItem.value?.pre_prompt || props.item?.pre_prompt || "";
}

async function fetchItem() {
  if (!props.item?.id) return;
  loading.value = true;
  try {
    promptItem.value = (await apiClient.get(`/prompt-items/${props.item.id}`)) as PromptItem;
    initFromProps();
    children.value = promptItem.value?.children || [];
  } catch (e) {
    console.error("Failed to fetch prompt item", e);
  } finally {
    loading.value = false;
  }
}

// ===== 保存 Prompt（前置 + 当前一起提交） =====
async function savePrompts() {
  if (!props.item?.id) return;
  saving.value = true;
  try {
    await apiClient.put(`/prompt-items/${props.item.id}`, {
      current_prompt: editableCurrentPrompt.value,
      pre_prompt: editablePrePrompt.value,
    });
    saved.value = true;
    setTimeout(() => {
      saved.value = false;
    }, 2000);
  } catch (e) {
    console.error("Failed to save prompt item", e);
    alert("保存失败，请重试");
  } finally {
    saving.value = false;
  }
}

/** 复制当前展示的 Prompt（正文或前置） */
function copyActivePrompt() {
  copyCurrent(activePromptText.value || "");
}

/** 完整复制：前置 + 当前 Prompt（拼接后的可用版本） */
function copyFullPrompt() {
  copyFull(effectivePrompt.value);
}

// 纯前端：将子结果的 current_prompt 填入左栏编辑框，不调 API
function overwriteCurrentPrompt(child: PromptChild) {
  if (!child.current_prompt) {
    alert("该结果没有 Prompt");
    return;
  }
  editableCurrentPrompt.value = child.current_prompt;
}

// 基于子结果的 prompt 迭代：关闭当前详情并通知父级打开新建弹窗
function forkFromChild(child: PromptChild) {
  if (!child.id) return;
  confirm({ refresh: true, forkFrom: child });
}

function clearPrePrompt() {
  editablePrePrompt.value = "";
}

// ===== 函数式弹框 =====
/** 从库中选择前置：覆盖当前前置文本，点保存时一起提交 */
async function openPrePromptManager() {
  const result = (await useFunctionComponent({
    component: PrePromptManager,
    props: { mode: "pick", selectedPrePromptId: null },
  })) as PrePromptManagerResult | null;
  if (!result) return;
  if (!result.selectedId) {
    editablePrePrompt.value = "";
    return;
  }
  const picked = result.prePrompts?.find((p) => p.id === result.selectedId);
  if (picked) editablePrePrompt.value = picked.content;
}

const desktopApp = inject(appContextKey, null);

async function openResultModal() {
  const result = (await useFunctionComponent({
    component: ResultFormModal,
    props: {
      initialPrompt: editableCurrentPrompt.value,
      ...(desktopApp ? { local: true } : {}),
    },
    ...(desktopApp ? { viewId: desktopApp.appId } : {}),
  })) as ResultFormModalResult | null;
  if (!result || !props.item?.id) return;

  try {
    await createResultWithImages(props.item.id, result);
    await fetchItem();
  } catch (e) {
    console.error("Failed to create result", e);
    alert("保存失败，请重试");
  }
}

async function deleteChild(child: PromptChild) {
  if (!props.item?.id) return;
  const ok = await useConfirm({
    title: "删除结果",
    message: "确定删除这个结果吗？此操作不可撤销。",
    confirmText: "删除",
    variant: "danger",
  });
  if (!ok) return;
  try {
    await apiClient.delete(`/prompt-items/${props.item.id}/results/${child.id}`);
    await fetchItem();
  } catch (e) {
    console.error("Failed to delete child", e);
  }
}

async function openChildDetail(child: PromptChild) {
  // 子结果自带的前置 Prompt 文本（与父级独立）
  const childPreContent = child.pre_prompt || "";
  const result = (await useFunctionComponent({
    component: ChildResultDetail,
    props: {
      child,
      parentItem: promptItem.value || props.item,
      prePromptContent: childPreContent,
      ...(desktopApp ? { local: true } : {}),
    },
    ...(desktopApp ? { viewId: desktopApp.appId } : {}),
  })) as ChildResultDetailResult | null;
  if (result?.overwrite) {
    overwriteCurrentPrompt(child);
  }
  if (result?.forkFrom) {
    forkFromChild(result.forkFrom);
  }
  if (result?.deleted || result?.refresh) {
    await fetchItem();
  }
}

/** 多图预览：从第 index 张开始，可左右循环切换 */
function openImagePreview(urls: string[], index: number) {
  useFunctionComponent({
    component: ImagePreview,
    props: { urls, initialIndex: index },
  });
}

// 获取指定对象中指定类型的图片
function getImages(target: PromptItem | null | undefined, type: "input" | "output"): PromptImage[] {
  if (!target?.images) return [];
  return target.images.filter((img) => img.image_type === type);
}

// 获取子结果封面图：优先输出图，其次输入图
function getChildCoverImage(child: PromptChild): PromptImage | null {
  if (!child.images?.length) return null;
  const output = child.images.find((img) => img.image_type === "output");
  if (output) return output;
  const input = child.images.find((img) => img.image_type === "input");
  if (input) return input;
  return child.images[0];
}

function openInputImage(index: number) {
  openImagePreview(imageUrls(inputImages.value), index);
}

function openOutputImage(index: number) {
  openImagePreview(imageUrls(outputImages.value), index);
}
</script>

<template>
  <div
    v-if="visible"
    class="fixed inset-0 z-50 flex items-center justify-center py-12 px-4 bg-ink/30 backdrop-blur-md animate-fade-in"
  >
    <div
      class="w-full max-w-[90rem] relative animate-slide-up flex flex-col h-[calc(100vh-6rem)] bg-[rgba(253,250,244,0.95)] backdrop-blur-3xl rounded-[3px] shadow-dialog border border-gold-line overflow-hidden"
    >
      <!-- 头部 -->
      <div
        class="flex items-center justify-between px-8 py-5 border-b border-gold-line shrink-0 bg-ink/[0.04]"
      >
        <div class="min-w-0">
          <h3 class="text-xl font-bold text-ink font-serif tracking-tight truncate">
            {{ promptItem?.name || props.item?.name || "Prompt Item 详情" }}
          </h3>
          <p class="text-xs text-ink-mute font-medium mt-1 truncate">
            {{ promptItem?.description || props.item?.description || "暂无描述" }}
          </p>
        </div>
        <button
          type="button"
          @click="close(undefined)"
          class="p-2 bg-ink/[0.04] hover:bg-ink/[0.08] text-ink-dim rounded-full transition-colors focus:outline-none shrink-0"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div v-if="loading" class="flex-1 flex items-center justify-center">
        <div class="animate-spin rounded-full h-10 w-10 border-3 border-gold-line border-t-gold" />
      </div>

      <div v-else class="flex-1 flex overflow-hidden">
        <!-- ===== 左栏：当前 Prompt & 操作 ===== -->
        <div
          class="w-[520px] shrink-0 border-r border-gold-line p-6 bg-ink/[0.04] flex flex-col min-h-0 gap-5 overflow-y-auto custom-scrollbar"
        >
          <!-- Prompt：正文 / 前置 按钮切换，默认展示正文 -->
          <section class="flex-1 flex flex-col min-h-0">
            <div class="flex items-center justify-between mb-3 shrink-0 gap-2">
              <div
                class="flex items-center gap-1 p-1 bg-ink/[0.04] border border-gold-line rounded-[3px]"
              >
                <button
                  type="button"
                  @click="activePromptTab = 'current'"
                  class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[2px] transition-colors"
                  :class="
                    activePromptTab === 'current'
                      ? 'bg-gold text-white'
                      : 'text-ink-dim hover:text-ink'
                  "
                >
                  <FileText class="w-3.5 h-3.5" />
                  正文 Prompt
                </button>
                <button
                  type="button"
                  @click="activePromptTab = 'pre'"
                  class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[2px] transition-colors"
                  :class="
                    activePromptTab === 'pre' ? 'bg-gold text-white' : 'text-ink-dim hover:text-ink'
                  "
                >
                  <Layers class="w-3.5 h-3.5" />
                  前置 Prompt
                  <span
                    v-if="editablePrePrompt"
                    class="w-1.5 h-1.5 rounded-full"
                    :class="activePromptTab === 'pre' ? 'bg-white/80' : 'bg-sky'"
                  ></span>
                </button>
              </div>
              <button
                type="button"
                @click="savePrompts"
                :disabled="saving"
                class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-green-500/10 text-emerald-700 hover:bg-green-500/20 rounded-[2px] transition-colors disabled:opacity-50 shrink-0"
              >
                <Check v-if="saved" class="w-3.5 h-3.5" />
                <div
                  v-else-if="saving"
                  class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-emerald-700/30 border-t-emerald-700"
                />
                {{ saved ? "已保存" : "保存" }}
              </button>
            </div>
            <div
              class="bg-ink/[0.04] border border-gold-line rounded-[3px] p-4 flex-1 min-h-0 overflow-hidden flex flex-col gap-2"
            >
              <div class="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  @click="copyActivePrompt"
                  class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
                >
                  <Check v-if="copiedCurrent" class="w-3.5 h-3.5" />
                  <Copy v-else class="w-3.5 h-3.5" />
                  {{ copiedCurrent ? "已复制" : "复制" }}
                </button>
                <button
                  type="button"
                  @click="copyFullPrompt"
                  class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
                  :title="`完整复制：前置 Prompt + 正文 Prompt`"
                >
                  <Check v-if="copiedFull" class="w-3.5 h-3.5" />
                  <Copy v-else class="w-3.5 h-3.5" />
                  {{ copiedFull ? "已复制" : "完整复制" }}
                </button>
                <template v-if="activePromptTab === 'pre'">
                  <button
                    type="button"
                    @click="openPrePromptManager"
                    class="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
                  >
                    <Layers class="w-3.5 h-3.5" />
                    从库中选择
                  </button>
                  <button
                    v-if="editablePrePrompt"
                    type="button"
                    @click="clearPrePrompt"
                    class="px-2.5 py-1 text-xs font-medium text-ink-mute hover:text-ink transition-colors"
                  >
                    清空
                  </button>
                </template>
              </div>
              <textarea
                :key="activePromptTab"
                v-model="activePromptText"
                :placeholder="
                  activePromptTab === 'current'
                    ? '输入正文 Prompt...'
                    : '选择库中的前置会覆盖这里的内容，点保存时一并提交...'
                "
                class="w-full flex-1 min-h-0 px-3 py-2 bg-white/70 border border-gold-line rounded-[2px] text-sm text-ink focus:border-gold focus:outline-none transition-colors resize-none font-mono leading-relaxed"
              ></textarea>
            </div>
          </section>

          <!-- 当前 Item 参考/结果图片 -->
          <section v-if="promptItem?.images?.length" class="shrink-0">
            <button
              type="button"
              @click="showCurrentImages = !showCurrentImages"
              class="w-full flex items-center gap-2.5 px-4 py-2.5 bg-white/60 border border-gold-line hover:border-sakura/40 rounded-[3px] transition-colors group"
            >
              <ImageIcon
                class="w-4 h-4 text-ink-mute group-hover:text-sakura transition-colors shrink-0"
              />
              <div class="flex-1 text-left min-w-0">
                <div class="text-[10px] text-ink-mute font-semibold uppercase tracking-wider">
                  参考与结果图片
                </div>
                <div class="text-sm font-medium truncate text-ink">
                  共 {{ promptItem.images.length }} 张
                </div>
              </div>
              <ChevronDown
                class="w-4 h-4 text-ink-mute group-hover:text-sakura transition-colors shrink-0"
                :class="showCurrentImages ? '' : '-rotate-90'"
              />
            </button>
            <div v-if="showCurrentImages" class="mt-3 space-y-3">
              <div v-if="inputImages.length">
                <div class="text-[10px] text-ink-mute font-semibold uppercase tracking-wider mb-1">
                  输入参考图
                </div>
                <div class="grid grid-cols-4 gap-2">
                  <button
                    v-for="(img, idx) in inputImages"
                    :key="img.id"
                    type="button"
                    class="aspect-square rounded-[3px] overflow-hidden border border-gold-line cursor-pointer"
                    @click="openInputImage(idx)"
                  >
                    <img
                      :src="img.cos_url"
                      alt=""
                      class="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                    >
                  </button>
                </div>
              </div>
              <div v-if="outputImages.length">
                <div class="text-[10px] text-ink-mute font-semibold uppercase tracking-wider mb-1">
                  输出图片
                </div>
                <div class="grid grid-cols-4 gap-2">
                  <button
                    v-for="(img, idx) in outputImages"
                    :key="img.id"
                    type="button"
                    class="aspect-square rounded-[3px] overflow-hidden border border-gold-line cursor-pointer"
                    @click="openOutputImage(idx)"
                  >
                    <img
                      :src="img.cos_url"
                      alt=""
                      class="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                    >
                  </button>
                </div>
              </div>
            </div>
          </section>

          <!-- 新建结果按钮 -->
          <section class="shrink-0">
            <button
              type="button"
              @click="openResultModal"
              class="w-full flex items-center justify-center gap-2 px-4 py-3 bg-sky/10 text-sky hover:bg-sky/20 rounded-[3px] transition-colors text-sm font-semibold border border-gold-line/60"
            >
              <Plus class="w-4 h-4" />
              新建结果
            </button>
          </section>
        </div>

        <!-- ===== 右栏：结果列表（children） ===== -->
        <div class="flex-1 flex flex-col overflow-hidden">
          <!-- 顶部标题栏 -->
          <div
            class="px-6 py-4 border-b border-gold-line bg-ink/[0.04] shrink-0 flex items-center gap-3"
          >
            <span
              class="flex items-center gap-2 px-4 py-2 rounded-[3px] text-sm font-semibold bg-sky/10 text-sky"
            >
              <ImageIcon class="w-4 h-4" />
              结果列表 ({{ children.length }})
            </span>
          </div>

          <!-- 内容区 -->
          <div class="flex-1 overflow-y-auto custom-scrollbar p-6">
            <div
              v-if="children.length === 0"
              class="h-full flex flex-col items-center justify-center text-ink-mute py-16"
            >
              <ImageIcon class="w-16 h-16 mb-4 opacity-30" />
              <p class="text-sm">还没有任何结果</p>
              <p class="text-xs mt-1">点击左侧「新建结果」创建</p>
            </div>

            <div v-else class="grid grid-cols-2 gap-4">
              <div
                v-for="child in children"
                :key="child.id"
                class="relative group bg-white/60 border border-gold-line rounded-[3px] overflow-hidden aspect-[3/4] hover:shadow-glass transition-all"
              >
                <!-- 顶部操作按钮 -->
                <div
                  class="absolute top-2 right-2 z-20 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <button
                    v-if="child.current_prompt"
                    type="button"
                    @click.stop="overwriteCurrentPrompt(child)"
                    class="p-1.5 bg-ink/55 hover:bg-gold/85 text-white rounded-[2px] transition-colors"
                    title="覆盖到当前 prompt"
                  >
                    <ClipboardCopy class="w-3.5 h-3.5" />
                  </button>
                  <button
                    v-if="child.current_prompt"
                    type="button"
                    @click.stop="forkFromChild(child)"
                    class="p-1.5 bg-ink/55 hover:bg-sakura/85 text-white rounded-[2px] transition-colors"
                    title="基于此 prompt 迭代"
                  >
                    <Sparkles class="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    @click.stop="deleteChild(child)"
                    class="p-1.5 bg-ink/55 hover:bg-rose-600/85 text-white rounded-[2px] transition-colors"
                    title="删除"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>

                <!-- 中间可点击区域：有图显示单图，无图显示文字 -->
                <button
                  type="button"
                  @click="openChildDetail(child)"
                  class="absolute inset-0 cursor-pointer text-left"
                >
                  <img
                    v-if="getChildCoverImage(child)"
                    :src="getChildCoverImage(child)?.cos_url"
                    alt=""
                    class="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                  >
                  <div v-else class="w-full h-full p-5 flex items-center justify-center">
                    <p class="text-xs text-ink-dim font-mono line-clamp-6 leading-relaxed">
                      {{ child.current_prompt || "无 Prompt" }}
                    </p>
                  </div>
                </button>

                <!-- 底部信息栏：日期 -->
                <div
                  class="absolute bottom-0 left-0 right-0 p-2.5 bg-gradient-to-t from-black/70 via-black/40 to-transparent"
                >
                  <span class="text-[10px] text-white/90 font-medium">{{
                    new Date(child.created_at).toLocaleDateString()
                  }}</span>
                </div>
              </div>
            </div>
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
