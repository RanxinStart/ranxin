<script setup lang="ts">
import { BookOpen, FilePlus2, Images, Layers, Plus, Settings, Tag } from "@lucide/vue";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { computed, inject, onMounted, ref } from "vue";
import { apiClient } from "@/composables/useApi";
import { appContextKey } from "@/desktop/types";
import ChildResultDetail from "@/popup/scene-manager/ChildResultDetail.vue";
import PrePromptManager from "@/popup/scene-manager/PrePromptManager.vue";
import ResultFormModal from "@/popup/scene-manager/ResultFormModal.vue";
import { createResultWithImages } from "@/popup/scene-manager/resultApi";
import SceneDialog from "@/popup/scene-manager/SceneDialog.vue";
import SceneLibraryDialog from "@/popup/scene-manager/SceneLibraryDialog.vue";
import TagManagerDialog from "@/popup/scene-manager/TagManagerDialog.vue";
import {
  type PrePromptManagerResult,
  type PromptImage,
  type PromptItem,
  type PromptItemPayload,
  type PromptResult,
  type PromptTag,
  type ResultFormModalResult,
  SCENE_CATEGORIES,
  type SceneCategory,
  type SceneLibraryResult,
  type TagManagerResult,
} from "@/popup/scene-manager/types";
import PromptItemDetail from "@/tools/SceneManager/components/PromptItemDetail.vue";

const props = withDefaults(defineProps<{ inlineActions?: boolean }>(), { inlineActions: false });
// 桌面 app 内把弹窗投到当前窗口宿主（局部遮罩）；legacy 路由走全局全屏
const desktopApp = inject(appContextKey, null);

const activeCategory = ref<SceneCategory>(SCENE_CATEGORIES[0].value);
const results = ref<PromptResult[]>([]);
const scenes = ref<PromptItem[]>([]);
const tags = ref<PromptTag[]>([]);
// 当前选中的标签筛选（null 表示不过滤）
const selectedTagId = ref<string | null>(null);
const loading = ref(true);

const activeIndex = computed(() =>
  SCENE_CATEGORIES.findIndex((c) => c.value === activeCategory.value),
);

const activeMeta = computed(() => SCENE_CATEGORIES[activeIndex.value]);

const filteredResults = computed(() =>
  results.value.filter((r) => {
    if (r.parent_category !== activeCategory.value) return false;
    if (!selectedTagId.value) return true;
    return (r.images || []).some((img) =>
      (img.tags || []).some((tag) => tag.id === selectedTagId.value),
    );
  }),
);

/** 当前分类下各标签命中的图片数量，用于筛选条 */
const tagCounts = computed(() => {
  const counts: Record<string, number> = {};
  for (const result of results.value) {
    if (result.parent_category !== activeCategory.value) continue;
    for (const img of result.images || []) {
      for (const tag of img.tags || []) {
        counts[tag.id] = (counts[tag.id] || 0) + 1;
      }
    }
  }
  return counts;
});

/** 当前分类下的场景，用于「新建结果」时选择归属 */
const activeScenes = computed(() =>
  scenes.value.filter((s) => (s.category || "text2image") === activeCategory.value),
);

const categoryCounts = computed(() => {
  const counts: Record<string, number> = {};
  for (const cat of SCENE_CATEGORIES) counts[cat.value] = 0;
  for (const result of results.value) {
    counts[result.parent_category] = (counts[result.parent_category] || 0) + 1;
  }
  return counts;
});

onMounted(async () => {
  await refreshAll();
});

async function refreshAll() {
  loading.value = true;
  try {
    const [resultList, sceneList, tagList] = (await Promise.all([
      apiClient.get("/prompt-items/results"),
      apiClient.get("/prompt-items"),
      apiClient.get("/prompt-tags"),
    ])) as unknown as [PromptResult[], PromptItem[], PromptTag[]];
    results.value = resultList || [];
    scenes.value = sceneList || [];
    tags.value = tagList || [];
    // 选中的标签被删除时自动回到「全部」
    if (selectedTagId.value && !tags.value.some((t) => t.id === selectedTagId.value)) {
      selectedTagId.value = null;
    }
  } catch (e) {
    console.error("Failed to load scene manager data", e);
  } finally {
    loading.value = false;
  }
}

function decodeHtmlEntities(raw: string | null | undefined): string {
  if (!raw) return "";
  const textarea = document.createElement("textarea");
  textarea.innerHTML = raw;
  return textarea.value;
}

function formatDate(raw?: string): string {
  if (!raw) return "";
  return new Date(raw).toLocaleDateString();
}

function getCoverImage(result: PromptResult): PromptImage | null {
  if (!result.images?.length) return null;
  return (
    result.images.find((img) => img.image_type === "output") ||
    result.images.find((img) => img.image_type === "input") ||
    result.images[0]
  );
}

/** 结果卡片上展示的标签：汇总该结果所有图片的标签并去重 */
function resultTags(result: PromptResult): PromptTag[] {
  const map = new Map<string, PromptTag>();
  for (const img of result.images || []) {
    for (const tag of img.tags || []) map.set(tag.id, tag);
  }
  return Array.from(map.values());
}

function toggleTagFilter(tagId: string) {
  selectedTagId.value = selectedTagId.value === tagId ? null : tagId;
}

async function openCreateScene() {
  const result = (await useFunctionComponent({
    component: SceneDialog,
    props: { category: activeCategory.value },
  })) as PromptItemPayload | null;
  if (!result) return;
  try {
    const created = (await apiClient.post("/prompt-items", result)) as PromptItem;
    await useFunctionComponent({
      component: PromptItemDetail,
      props: { item: created },
    });
    await refreshAll();
  } catch (e) {
    console.error("Failed to create prompt item", e);
  }
}

async function openSceneLibrary() {
  const result = (await useFunctionComponent({
    component: SceneLibraryDialog,
    props: { category: activeCategory.value },
  })) as SceneLibraryResult | null;
  if (result?.changed) {
    await refreshAll();
  }
}

/** 前置 Prompt 独立管理：仅增删改，不参与场景选择 */
async function openPrePromptLibrary() {
  (await useFunctionComponent({
    component: PrePromptManager,
    props: { mode: "manage" },
  })) as PrePromptManagerResult | null;
}

/** 标签管理：独立增删改，关闭后刷新标签与结果 */
async function openTagManager() {
  const result = (await useFunctionComponent({
    component: TagManagerDialog,
  })) as TagManagerResult | null;
  if (result?.changed) {
    await refreshAll();
  }
}

/** 新建结果：先在当前分类中选择归属场景 */
async function openCreateResult() {
  if (activeScenes.value.length === 0) {
    alert("当前分类还没有场景，请先新建场景");
    return;
  }
  const result = (await useFunctionComponent({
    component: ResultFormModal,
    props: {
      scenes: activeScenes.value,
      ...(desktopApp ? { local: true } : {}),
    },
    ...(desktopApp ? { viewId: desktopApp.appId } : {}),
  })) as ResultFormModalResult | null;
  if (!result?.parentId) return;
  try {
    await createResultWithImages(result.parentId, result);
    await refreshAll();
  } catch (e) {
    console.error("Failed to create result", e);
    alert("保存失败，请重试");
  }
}

async function openResultDetail(result: PromptResult) {
  const parentItem = {
    id: result.parent_id || "",
    name: result.parent_name,
  } as PromptItem;
  const detail = (await useFunctionComponent({
    component: ChildResultDetail,
    props: {
      child: result,
      parentItem,
      prePromptContent: result.pre_prompt || "",
      ...(desktopApp ? { local: true } : {}),
    },
    ...(desktopApp ? { viewId: desktopApp.appId } : {}),
  })) as { refresh?: boolean; deleted?: boolean } | null;
  if (detail?.refresh || detail?.deleted) {
    await refreshAll();
  }
}
</script>

<template>
  <div class="space-y-6">
    <!-- 标题栏操作按钮：通过 Teleport 放到 ToolWrapper 标题同一行 -->
    <Teleport to="#tool-header-actions" :disabled="props.inlineActions">
      <div class="flex items-center gap-2">
        <button
          type="button"
          @click="openPrePromptLibrary"
          class="flex items-center gap-1.5 px-3 py-1.5 bg-ink/[0.04] text-ink-dim font-medium rounded-[3px] hover:bg-ink/[0.08] transition-all text-sm focus:outline-none"
        >
          <BookOpen class="w-4 h-4" />
          前置 Prompt
        </button>
        <button
          type="button"
          @click="openSceneLibrary"
          class="flex items-center gap-1.5 px-3 py-1.5 bg-ink/[0.04] text-ink-dim font-medium rounded-[3px] hover:bg-ink/[0.08] transition-all text-sm focus:outline-none"
        >
          <Layers class="w-4 h-4" />
          场景模板
        </button>
        <button
          type="button"
          @click="openTagManager"
          class="flex items-center gap-1.5 px-3 py-1.5 bg-ink/[0.04] text-ink-dim font-medium rounded-[3px] hover:bg-ink/[0.08] transition-all text-sm focus:outline-none"
        >
          <Tag class="w-4 h-4" />
          标签管理
        </button>
        <button
          type="button"
          @click="openCreateScene"
          class="flex items-center gap-1.5 px-3 py-1.5 bg-ink/[0.04] text-ink-dim font-medium rounded-[3px] hover:bg-ink/[0.08] transition-all text-sm focus:outline-none"
        >
          <Plus class="w-4 h-4" />
          新建场景
        </button>
        <button
          type="button"
          @click="openCreateResult"
          class="flex items-center gap-1.5 px-3 py-1.5 bg-gold text-white font-semibold rounded-[3px] hover:bg-gold/85 transition-all text-sm focus:outline-none"
        >
          <FilePlus2 class="w-4 h-4" />
          新建结果
        </button>
      </div>
    </Teleport>

    <!-- 第一层：强分类 Tabs -->
    <nav class="flex flex-wrap items-end gap-x-8 gap-y-2 border-b border-gold-line pb-0">
      <button
        v-for="category in SCENE_CATEGORIES"
        :key="category.value"
        type="button"
        @click="activeCategory = category.value"
        class="group relative -mb-px flex items-baseline gap-2.5 pb-3 pr-1 transition-colors focus:outline-none"
        :class="activeCategory === category.value ? 'text-ink' : 'text-ink-mute hover:text-ink-dim'"
      >
        <span class="font-serif text-xl font-semibold tracking-[0.06em]">
          {{ category.label }}
        </span>
        <span
          class="text-[10px] tracking-[0.18em] uppercase"
          :class="activeCategory === category.value ? 'text-gold' : 'text-ink-mute/70'"
        >
          {{ category.caption }}
        </span>
        <span
          class="rounded-full px-1.5 py-0.5 text-[10px] font-mono leading-none"
          :class="
            activeCategory === category.value
              ? 'bg-gold/15 text-gold'
              : 'bg-ink/[0.04] text-ink-mute'
          "
        >
          {{ categoryCounts[category.value] || 0 }}
        </span>
        <span
          v-if="activeCategory === category.value"
          class="absolute inset-x-0 bottom-0 h-[2px] bg-gold"
        />
      </button>
    </nav>

    <!-- 当前分类说明 -->
    <div class="flex items-center justify-between">
      <p class="text-[11px] tracking-[0.16em] text-ink-mute">
        {{ activeMeta?.caption }} · 共 {{ filteredResults.length }} 个结果
      </p>
      <span class="text-[10px] tracking-[0.16em] text-ink-mute/70">
        结果来自各场景模板，点击卡片查看详情
      </span>
    </div>

    <!-- 标签筛选：点击切换，再次点击取消 -->
    <div v-if="tags.length" class="flex flex-wrap items-center gap-2">
      <span class="text-[10px] tracking-[0.16em] text-ink-mute uppercase">标签筛选</span>
      <button
        type="button"
        @click="selectedTagId = null"
        class="px-2.5 py-1 text-[11px] font-medium rounded-[2px] border transition-colors"
        :class="
          selectedTagId === null
            ? 'bg-gold text-white border-gold'
            : 'bg-white/60 text-ink-dim border-gold-line hover:border-gold/40'
        "
      >
        全部
      </button>
      <button
        v-for="tag in tags"
        :key="tag.id"
        type="button"
        @click="toggleTagFilter(tag.id)"
        class="px-2.5 py-1 text-[11px] font-medium rounded-[2px] border transition-colors"
        :class="
          selectedTagId === tag.id
            ? 'bg-gold text-white border-gold'
            : 'bg-white/60 text-ink-dim border-gold-line hover:border-gold/40'
        "
      >
        {{ tag.name }}
        <span v-if="tagCounts[tag.id]" class="font-mono opacity-70">
          · {{ tagCounts[tag.id] }}
        </span>
      </button>
    </div>

    <!-- 加载骨架屏 -->
    <div v-if="loading" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      <div
        v-for="i in 4"
        :key="i"
        class="animate-pulse bg-ink/[0.04] rounded-[3px] h-52 border border-gold-line"
      />
    </div>

    <!-- 空状态 -->
    <div v-else-if="filteredResults.length === 0" class="text-center py-16 animate-fade-in">
      <div
        class="w-16 h-16 mx-auto bg-ink/[0.04] rounded-full flex items-center justify-center mb-4 border border-gold-line"
      >
        <Settings class="w-8 h-8 text-ink-mute" />
      </div>
      <p class="text-ink-mute text-sm font-medium">
        这个分类还没有结果，可以直接新建结果并选择归属场景
      </p>
      <div class="mt-5 flex items-center justify-center gap-3">
        <button
          type="button"
          @click="openCreateResult"
          class="px-4 py-2 text-sm font-semibold bg-gold text-white rounded-[3px] hover:bg-gold/85 transition-colors"
        >
          新建结果
        </button>
        <button
          type="button"
          @click="openCreateScene"
          class="px-4 py-2 text-sm font-medium border border-gold-line rounded-[3px] text-ink-dim hover:border-gold/40 hover:text-ink transition-colors"
        >
          新建场景
        </button>
      </div>
    </div>

    <!-- 结果平铺网格 -->
    <div
      v-else
      class="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
    >
      <article
        v-for="result in filteredResults"
        :key="result.id"
        @click="openResultDetail(result)"
        @keydown.self.enter="openResultDetail(result)"
        @keydown.self.space.prevent="openResultDetail(result)"
        class="group relative flex flex-col bg-white/60 backdrop-blur-lg rounded-[3px] border border-gold-line hover:bg-white/80 hover:shadow-glass hover:-translate-y-0.5 transition-all duration-300 cursor-pointer overflow-hidden"
      >
        <!-- 封面图 / 无图时的 Prompt 预览 -->
        <div class="relative aspect-[4/3] bg-ink/[0.04] overflow-hidden">
          <img
            v-if="getCoverImage(result)"
            :src="getCoverImage(result)?.cos_url"
            alt=""
            loading="lazy"
            class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          >
          <div v-else class="w-full h-full p-4 flex items-center justify-center">
            <p class="text-xs text-ink-dim font-mono line-clamp-6 leading-relaxed">
              {{ decodeHtmlEntities(result.current_prompt) || "无 Prompt" }}
            </p>
          </div>
          <div
            class="absolute top-2 left-2 flex items-center gap-1 px-1.5 py-0.5 bg-ink/55 backdrop-blur-sm rounded-[2px]"
          >
            <Images class="w-2.5 h-2.5 text-white/90" />
            <span class="text-[9px] text-white/90 font-medium truncate max-w-[9rem]">
              {{ result.parent_name }}
            </span>
          </div>
          <!-- 标签：显示该结果图片上的标签 -->
          <div
            v-if="resultTags(result).length"
            class="absolute bottom-2 left-2 right-2 flex flex-wrap items-center gap-1"
          >
            <span
              v-for="tag in resultTags(result).slice(0, 3)"
              :key="tag.id"
              class="px-1.5 py-0.5 text-[9px] font-semibold bg-ink/55 text-white/90 backdrop-blur-sm rounded-[2px]"
            >
              {{ tag.name }}
            </span>
            <span
              v-if="resultTags(result).length > 3"
              class="px-1.5 py-0.5 text-[9px] font-semibold bg-ink/55 text-white/90 backdrop-blur-sm rounded-[2px]"
            >
              +{{ resultTags(result).length - 3 }}
            </span>
          </div>
        </div>

        <!-- 卡片信息 -->
        <div class="flex flex-col gap-2 p-4">
          <p
            class="text-sm text-ink leading-relaxed line-clamp-2"
            :title="decodeHtmlEntities(result.current_prompt)"
          >
            {{ decodeHtmlEntities(result.current_prompt) || "无 Prompt" }}
          </p>
          <div class="flex items-center justify-between pt-2 border-t border-gold-line">
            <span class="text-[10px] text-ink-mute">{{ formatDate(result.created_at) }}</span>
            <span v-if="result.images?.length" class="text-[10px] text-ink-mute font-mono">
              {{ result.images.length }}
              张图
            </span>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>
