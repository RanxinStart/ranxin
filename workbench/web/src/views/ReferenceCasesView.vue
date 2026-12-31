<script setup lang="ts">
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Copy,
  FolderPlus,
  RefreshCw,
  Search,
  X,
} from "@lucide/vue";
import {
  caseImageUrl,
  caseInstruction,
  collectCaseInstruction,
  filterCases,
  type ReferenceCase,
} from "@shared/reference-cases";
import { computed, nextTick, onMounted, ref } from "vue";
import { client } from "@/api";
import AppButton from "@/components/base/AppButton.vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import { findWindowApp } from "@/components/desktop/desktopApps";
import CopyInstruction from "@/components/project/CopyInstruction.vue";
import CasePreview from "@/components/reference-cases/CasePreview.vue";
import CaseThumbnail from "@/components/reference-cases/CaseThumbnail.vue";
import { useWindowCommands } from "@/composables/useWindowCommands";
import { requestPreview } from "@/lib/webTargets";

const items = ref<ReferenceCase[]>([]);
const search = ref("");
const category = ref("");
const selected = ref("");
const loading = ref(false);
const error = ref("");
const requestWindow = useWindowCommands();
const categories = computed(() => [...new Set(items.value.map((item) => item.category))]);
const filtered = computed(() => filterCases(items.value, search.value, category.value));
const galleryGroups = computed(() =>
  [
    { title: "开发参考", items: filtered.value.filter((item) => item.category !== "画风参考") },
    { title: "画风参考", items: filtered.value.filter((item) => item.category === "画风参考") },
  ].filter((group) => group.items.length),
);
const current = computed(() => filtered.value.find((item) => item.id === selected.value));
const preview = computed(() => {
  const path = current.value?.preview;
  return path && findWindowApp(path) ? path : undefined;
});

async function load() {
  if (loading.value) return;
  loading.value = true;
  error.value = "";
  try {
    items.value = (await client.get<ReferenceCase[]>("/reference-cases")).data;
    if (!categories.value.includes(category.value)) category.value = "";
  } catch {
    error.value = "无法读取案例库，请检查登记文件或重试。";
  } finally {
    loading.value = false;
  }
}

function openHtml() {
  const artifact = current.value?.htmlPreview;
  if (!artifact) return;
  const entry = requestPreview(new URL(caseImageUrl(artifact), location.origin), location.origin);
  if (entry) requestWindow({ type: "open", target: entry.path });
}

function openPreview() {
  if (preview.value) requestWindow({ type: "open", target: preview.value });
}
const copyControl = ref<InstanceType<typeof CopyInstruction>>();
function menu(item: ReferenceCase) {
  return [
    {
      id: "details",
      label: "查看案例",
      icon: Bookmark,
      select: () => {
        selected.value = item.id;
      },
    },
    {
      id: "copy",
      label: "我想要这个",
      icon: Copy,
      select: async () => {
        selected.value = item.id;
        await nextTick();
        if (current.value?.id === item.id) void copyControl.value?.copy();
      },
    },
  ];
}
onMounted(load);
</script>

<template>
  <AppWorkspace label="我想要这个" :scroll="false">
    <template #toolbar>
      <div class="flex min-w-0 flex-1 items-center gap-2">
        <Bookmark :size="19" class="shrink-0 text-accent" />
        <h2 class="truncate text-sm font-semibold">案例收藏</h2>
        <span class="shrink-0 text-xs text-ink-soft">{{ items.length }} 个</span>
      </div>
      <CopyInstruction
        label="收录案例"
        :instruction="collectCaseInstruction"
        :include-desktop-endpoint="false"
      />
      <AppButton size="sm" variant="ghost" icon-label="刷新案例" :busy="loading" @click="load"
        ><RefreshCw :size="15" /></AppButton
      >
    </template>
    <div :class="['case-workspace', { browsing: !current }]">
      <aside class="case-list">
        <div v-if="current" class="case-back">
          <AppButton size="sm" variant="ghost" @click="selected = ''"
            ><ArrowLeft :size="15" /> 浏览全部案例</AppButton
          >
        </div>
        <div class="case-list-tools">
          <label class="case-search">
            <Search :size="15" class="shrink-0 text-ink-soft" />
            <input v-model="search" placeholder="搜索案例、功能、关键词…" aria-label="搜索案例">
            <button v-if="search" type="button" aria-label="清除搜索" @click="search = ''">
              <X :size="14" />
            </button>
          </label>
          <section class="case-filters" aria-label="案例分类">
            <button
              v-for="tag in ['', ...categories]"
              :key="tag"
              type="button"
              :aria-pressed="category === tag"
              @click="category = tag"
            >
              {{ tag || "全部" }}
            </button>
          </section>
          <p v-if="error" role="alert" class="text-xs text-ochre">{{ error }}</p>
        </div>
        <section v-if="current" class="case-items" aria-label="案例列表">
          <p v-if="loading && !items.length" class="p-4 text-sm text-ink-soft" role="status">
            正在读取案例…
          </p>
          <p v-else-if="!filtered.length" class="p-4 text-sm text-ink-soft">
            {{ items.length ? "没有符合条件的案例" : "尚无案例，使用「收录案例」添加。" }}
          </p>
          <AppContextMenu
            v-for="item in filtered"
            :key="item.id"
            :label="item.title"
            :items="menu(item)"
          >
            <button
              type="button"
              class="case-row"
              :aria-pressed="current?.id === item.id"
              @click="selected = item.id"
            >
              <span class="case-row-icon"><Bookmark :size="18" /></span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium">{{ item.title }}</span>
                <span class="mt-1 block truncate text-xs text-ink-soft">{{ item.summary }}</span>
              </span>
              <span class="case-tag">{{ item.category }}</span>
            </button>
          </AppContextMenu>
        </section>
      </aside>
      <section v-if="!current" class="case-gallery" aria-label="案例浏览">
        <p v-if="loading && !items.length" class="p-4 text-sm text-ink-soft" role="status">
          正在读取案例…
        </p>
        <p v-else-if="!filtered.length" class="p-4 text-sm text-ink-soft">
          {{ items.length ? "没有符合条件的案例" : "尚无案例，使用「收录案例」添加。" }}
        </p>
        <template v-else>
          <section v-for="group in galleryGroups" :key="group.title" class="case-gallery-group">
            <h3>
              {{ group.title }}
              <span>{{ group.items.length }}</span>
            </h3>
            <div class="case-gallery-grid">
              <AppContextMenu
                v-for="item in group.items"
                :key="item.id"
                :label="item.title"
                :items="menu(item)"
              >
                <button type="button" class="case-gallery-card" @click="selected = item.id">
                  <CaseThumbnail :item="item" />
                  <div class="case-gallery-caption">
                    <strong>{{ item.title }}</strong>
                    <span class="case-card-category">{{ item.category }}</span>
                    <p>{{ item.summary }}</p>
                    <div class="case-tags">
                      <span v-for="tag in item.tags ?? []" :key="tag">{{ tag }}</span>
                    </div>
                  </div>
                </button>
              </AppContextMenu>
            </div>
          </section>
        </template>
      </section>
      <section v-else class="case-detail" aria-label="案例详情">
        <div v-if="current" class="case-detail-inner">
          <div class="case-detail-heading">
            <span class="case-tag">{{ current.category }}</span>
            <h3>{{ current.title }}</h3>
            <p>{{ current.summary }}</p>
          </div>
          <div class="case-actions">
            <CopyInstruction
              ref="copyControl"
              label="我想要这个"
              :instruction="caseInstruction(current)"
              :include-desktop-endpoint="false"
              button-class="btn"
            />
            <AppButton v-if="current.htmlPreview" @click="openHtml"
              ><ArrowUpRight :size="15" /> 渲染 HTML 案例</AppButton
            >
            <AppButton v-if="preview" @click="openPreview"
              ><ArrowUpRight :size="15" /> 打开参考应用</AppButton
            >
          </div>
          <CasePreview :key="current.id" :item="current" />
          <div v-if="current.tags?.length" class="case-tags">
            <span v-for="tag in current.tags" :key="tag">{{ tag }}</span>
          </div>
          <div class="case-section">
            <h4>{{ current.category === "画风参考" ? "画风特征" : "值得复用的细节" }}</h4>
            <ul>
              <li v-for="quality in current.qualities" :key="quality">{{ quality }}</li>
            </ul>
          </div>
          <div class="case-section">
            <h4>{{ current.category === "画风参考" ? "参考资料来源" : "真实实现来源" }}</h4>
            <div v-for="source in current.sources" :key="source" class="case-source">
              {{ source }}
            </div>
          </div>
          <p class="text-xs leading-relaxed text-ink-soft">
            只复制参考指令。粘贴后补充你准备修改的页面或功能即可，不会自动执行或照搬整页。
          </p>
        </div>
        <div v-else class="case-empty">
          <FolderPlus :size="32" />
          <p>选择一个案例，开始复用你的想法。</p>
        </div>
      </section>
    </div>
    <template #status
      ><span>{{ filtered.length }} 个案例符合当前筛选</span
      ><span>个人参考 · 非强制规则</span></template
    >
  </AppWorkspace>
</template>

<style scoped>
.case-workspace {
  display: flex;
  height: 100%;
  min-height: 0;
  min-width: 0;
}
.case-list {
  display: flex;
  flex-direction: column;
  width: min(43%, 410px);
  min-width: 220px;
  flex-shrink: 0;
  border-right: 1px solid var(--color-line);
  background: var(--color-paper);
}
.browsing {
  flex-direction: column;
}
.browsing .case-list {
  width: 100%;
  min-width: 0;
  height: auto;
  border-right: 0;
  border-bottom: 1px solid var(--color-line);
}
.browsing .case-list-tools {
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
}
.browsing .case-search {
  flex: 1 1 210px;
  max-width: 440px;
}
.case-back {
  padding: 7px 8px 0;
}
.case-gallery {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 18px clamp(12px, 3cqw, 30px);
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.case-gallery-group {
  display: grid;
  gap: 10px;
}
.case-gallery-group h3 {
  font-size: 14px;
  font-weight: 650;
  display: flex;
  gap: 8px;
  align-items: center;
}
.case-gallery-group h3 span {
  font-weight: 400;
  color: var(--color-ink-soft);
  font-size: 11px;
}
.case-gallery-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 245px), 1fr));
  gap: 12px;
}
.case-gallery-card {
  display: block;
  width: 100%;
  min-width: 0;
  height: 100%;
  text-align: left;
  background: var(--color-surface);
  border: 1px solid var(--color-line);
  border-radius: 12px;
  overflow: hidden;
}
.case-gallery-card:hover,
.case-gallery-card:focus-visible {
  border-color: var(--color-accent);
}
.case-gallery-caption {
  display: grid;
  gap: 6px;
  padding: 11px;
}
.case-card-category {
  font-size: 10px;
  color: var(--color-accent);
}
.case-gallery-caption strong {
  font-size: 13px;
  font-weight: 650;
}
.case-gallery-caption p {
  font-size: 12px;
  color: var(--color-ink-soft);
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.case-tags {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
}
.case-tags span {
  font-size: 10px;
  border-radius: 5px;
  background: var(--color-paper);
  color: var(--color-ink-soft);
  padding: 3px 6px;
}
.case-list-tools {
  flex-shrink: 0;
  padding: 14px 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.case-search {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid var(--color-line);
  border-radius: 8px;
  padding: 8px;
  background: var(--color-surface);
}
.case-search:focus-within {
  border-color: var(--color-accent);
}
.case-search input {
  flex: 1;
  width: 0;
  min-width: 0;
  outline: none;
  font-size: 12px;
  background: transparent;
}
.case-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.case-filters button {
  font-size: 12px;
  color: var(--color-ink-soft);
  padding: 4px 9px;
  border-radius: 7px;
}
.case-filters button[aria-pressed="true"] {
  background: var(--color-surface);
  color: var(--color-ink);
  box-shadow: inset 0 0 0 1px var(--color-line);
}
.case-items {
  overflow: auto;
  flex: 1;
  min-height: 0;
  padding: 0 8px 12px;
}
.case-row {
  display: flex;
  width: 100%;
  min-width: 0;
  gap: 9px;
  align-items: center;
  padding: 10px 8px;
  border-radius: 10px;
  text-align: left;
  border: 1px solid transparent;
}
.case-row:hover {
  background: var(--color-surface);
}
.case-row[aria-pressed="true"] {
  background: var(--color-surface);
  border-color: var(--color-accent);
}
.case-row-icon {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: color-mix(in srgb, var(--color-accent) 13%, transparent);
  color: var(--color-accent);
}
.case-tag {
  flex-shrink: 0;
  display: inline-block;
  font-size: 11px;
  color: var(--color-ink-soft);
  border: 1px solid var(--color-line);
  border-radius: 6px;
  padding: 2px 6px;
  white-space: nowrap;
}
.case-detail {
  flex: 1;
  min-width: 0;
  overflow: auto;
}
.case-detail-inner {
  max-width: 1040px;
  margin: 0 auto;
  padding: 24px clamp(14px, 4cqw, 40px);
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.case-detail-heading h3 {
  font-size: clamp(20px, 3cqw, 27px);
  font-weight: 650;
  margin: 10px 0 7px;
  line-height: 1.25;
}
.case-detail-heading p {
  color: var(--color-ink-soft);
  font-size: 13px;
  line-height: 1.7;
}
.case-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: flex-start;
}
.case-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 14px;
  border-top: 1px solid var(--color-line);
}
.case-section h4 {
  font-size: 13px;
  font-weight: 600;
}
.case-section ul {
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin: 0;
  padding-left: 18px;
  list-style: disc;
  font-size: 13px;
  line-height: 1.55;
}
.case-source {
  font-size: 11px;
  line-height: 1.6;
  word-break: break-all;
  padding: 8px 10px;
  border-radius: 7px;
  background: var(--color-paper);
}
.case-empty {
  height: 100%;
  min-height: 94px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--color-ink-soft);
  font-size: 13px;
  text-align: center;
}
@container app (max-width: 640px) {
  .case-workspace {
    flex-direction: column;
  }
  .case-list {
    width: 100%;
    min-width: 0;
    height: min(42%, 245px);
    border-right: 0;
    border-bottom: 1px solid var(--color-line);
  }
  .case-list-tools {
    padding: 8px;
    gap: 6px;
  }
  .case-workspace:not(.browsing) .case-list {
    height: auto;
    max-height: 160px;
  }
  .case-workspace:not(.browsing) .case-items {
    display: none;
  }
  .case-row {
    padding: 6px;
  }
  .case-detail-inner {
    padding: 14px;
    gap: 12px;
  }
}
</style>
