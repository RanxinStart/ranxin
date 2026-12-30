<script setup lang="ts">
import { BookOpen, Copy, PanelLeft } from "@lucide/vue";
import { useElementSize } from "@vueuse/core";
import { computed, nextTick, onMounted, ref, shallowRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { errorMessage, fetchRuleCatalog, fetchRuleDocument } from "@/api";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import RuleCatalogFilters from "@/components/rules/RuleCatalogFilters.vue";
import RuleCatalogHome from "@/components/rules/RuleCatalogHome.vue";
import RuleDocumentView from "@/components/rules/RuleDocumentView.vue";
import RuleReadGraph from "@/components/rules/RuleReadGraph.vue";
import { useRuleFilter } from "@/components/rules/useRuleFilter";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { useDesktopClipboard } from "@/composables/useDesktopClipboard";

import type { RuleCatalog, RuleDocumentDetail, RuleDocumentSummary } from "@/types/rules";

const route = useRoute();
const router = useRouter();
const host = ref<HTMLElement>();
const { width } = useElementSize(host);
const narrow = computed(() => width.value < 810);
const drawer = ref(false);
const wide = computed(() => !!detail.value && width.value >= 1210);
function jump(hash: string) {
  drawer.value = false;
  if (hash) void router.push({ path: route.path, hash: "#" + hash });
}

const catalog = ref<RuleCatalog | null>(null);
const detail = shallowRef<RuleDocumentDetail | null>(null);
const catalogError = ref("");
const pageError = ref("");
const catalogLoading = ref(true);
const pageLoading = ref(false);
const filter = useRuleFilter(catalog);
const { search, activeCategory, docs, filteredDocs, groups, chooseCategory } = filter;
const sections = computed(() => [
  ...(detail.value?.visual.sections ?? []),
  { id: "source", title: "Markdown 原文" },
]);
const selectedId = computed(() => (typeof route.params.id === "string" ? route.params.id : ""));
const graphMode = computed(() => !selectedId.value && route.query.view !== "list");

const content = ref<HTMLElement>();
const { copy } = useDesktopClipboard();
function ruleMenu(doc: RuleDocumentSummary) {
  return [
    {
      id: "open",
      label: "查看规则",
      icon: BookOpen,
      select: () => {
        drawer.value = false;
        void router.push("/rules/" + doc.id);
      },
    },
    {
      id: "copy-source",
      label: "复制源文件路径",
      icon: Copy,
      disabled: !doc.source,
      select: () => {
        void copy(doc.source);
      },
    },
  ];
}

function browse(id: string) {
  chooseCategory(id);
  content.value?.scrollTo({ top: 0 });
}
function reset() {
  search.value = "";
  activeCategory.value = "";
  content.value?.scrollTo({ top: 0 });
}

async function loadCatalog(): Promise<void> {
  catalogLoading.value = true;
  catalogError.value = "";
  try {
    catalog.value = await fetchRuleCatalog();
  } catch (caught) {
    catalogError.value = errorMessage(caught);
  } finally {
    catalogLoading.value = false;
  }
}

let pageRequest = 0;

async function loadPage(): Promise<void> {
  const request = ++pageRequest;
  const id = selectedId.value;
  detail.value = null;
  pageError.value = "";
  pageLoading.value = Boolean(id && catalog.value);
  if (!id || !catalog.value) return;

  try {
    // Old version links still open the current document and its section.
    const rule = await fetchRuleDocument(id);
    if (request === pageRequest) detail.value = rule;
  } catch (caught) {
    if (request === pageRequest) pageError.value = errorMessage(caught);
  } finally {
    if (request === pageRequest) pageLoading.value = false;
  }
  if (request === pageRequest && detail.value) {
    await nextTick();
    scrollToHash();
  }
}

function scrollToHash(): void {
  let id = route.hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    return;
  }
  if (id === "source") {
    const item = host.value?.querySelector("#source");
    if (item instanceof HTMLDetailsElement) item.open = true;
  }
  if (id)
    host.value
      ?.querySelector("#" + CSS.escape(id))
      ?.scrollIntoView({ block: "start", behavior: "instant" });
}

watch(search, () => {
  if (!selectedId.value) content.value?.scrollTo({ top: 0 });
});
onMounted(loadCatalog);
watch([selectedId, catalog], loadPage, { immediate: true });
watch(() => route.hash, scrollToHash);
watch(narrow, () => {
  drawer.value = false;
});
watch(selectedId, () => {
  content.value?.scrollTo({ top: 0 });
  drawer.value = false;
});
</script>

<template>
  <AppWorkspace label="规则库" :scroll="false">
    <template #toolbar>
      <button
        v-if="narrow && !graphMode"
        type="button"
        class="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-xs hover:bg-accent-soft aria-expanded:bg-accent-soft"
        :aria-expanded="drawer"
        @click="drawer = !drawer"
      >
        <PanelLeft :size="14" aria-hidden="true" />{{ drawer ? "收起目录" : "规则目录" }}
      </button>
      <RouterLink
        v-if="selectedId"
        to="/rules"
        class="shrink-0 text-xs text-accent hover:underline"
        @click="reset"
        >首页</RouterLink
      >
      <h1 v-else-if="!narrow || graphMode" class="flex items-center gap-1.5 text-sm font-medium">
        <BookOpen :size="15" class="text-accent" aria-hidden="true" />规则目录
      </h1>
      <span
        v-if="detail"
        class="hidden min-w-0 flex-1 truncate text-sm font-medium @min-[630px]/app:block"
        >{{
          detail.document.title
        }}</span
      >
      <span v-else-if="catalog && !graphMode" class="text-xs text-ink-soft"
        >{{ filteredDocs.length }}
        / {{ docs.length }} 份文档</span
      >
      <nav v-if="!selectedId" class="flex shrink-0 items-center gap-1" aria-label="规则目录视图">
        <RouterLink
          v-for="mode in [
            { label: '关系图', graph: true },
            { label: '列表', graph: false },
          ]"
          :key="mode.label"
          :to="{ path: '/rules', query: mode.graph ? {} : { view: 'list' } }"
          :aria-current="mode.graph === graphMode ? 'page' : undefined"
          class="rounded px-2 py-1 text-xs hover:bg-accent-soft aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent"
          @click="drawer = false"
          >{{
            mode.label
          }}</RouterLink
        >
      </nav>
      <RouterLink
        to="/rules/rule-exploration"
        class="ml-auto shrink-0 text-xs text-accent hover:underline"
        @click="drawer = false"
        >拓展指引</RouterLink
      >
      <SearchSelect
        v-if="detail && !wide"
        size="compact"
        aria-label="跳至章节"
        class="max-w-[36%]"
        :model-value="route.hash.slice(1)"
        placeholder="本页大纲"
        :options="sections.map((s) => ({ value: s.id, label: s.title }))"
        @change="jump"
      />
    </template>
    <div
      ref="host"
      class="relative grid h-full min-h-0 min-w-0 grid-rows-1"
      :class="
        narrow || graphMode
          ? 'grid-cols-1'
          : wide
            ? 'grid-cols-[17rem_minmax(0,1fr)_13rem]'
            : 'grid-cols-[17rem_minmax(0,1fr)]'
      "
    >
      <aside
        v-show="!graphMode && (!narrow || drawer)"
        @keydown.esc="drawer = false"
        class="flex min-w-0 min-h-0 flex-col border-line"
        :class="narrow ? 'absolute inset-0 z-10 bg-surface' : 'border-r bg-paper/50'"
      >
        <div class="min-w-0 shrink-0 space-y-2 border-b border-line p-2.5">
          <input
            v-model="search"
            class="field py-1.5"
            aria-label="搜索规则"
            type="search"
            placeholder="搜索标题、用途或路径"
          >
          <RuleCatalogFilters
            v-if="selectedId || narrow"
            :filter="filter"
            @browse="browse"
            @reset="reset"
          />
        </div>
        <nav class="min-h-0 flex-1 overflow-y-auto px-2 py-2" aria-label="规则文档">
          <section
            v-for="group in groups"
            :key="group.id"
            class="mb-2"
            :data-rules-nav-group="group.id"
          >
            <h2 class="sticky top-0 bg-paper px-2 py-1.5 text-[11px] font-semibold text-ink-soft">
              {{ group.title }} · {{ group.documents.length }}
            </h2>
            <AppContextMenu
              v-for="doc in group.documents"
              :key="doc.id"
              label="规则文档操作"
              :items="ruleMenu(doc)"
            >
              <RouterLink
                :to="'/rules/' + doc.id"
                @click="drawer = false"
                class="block rounded-md px-2 py-1.5 transition-colors hover:bg-accent-soft/70"
                :class="selectedId === doc.id ? 'bg-accent-soft text-accent' : ''"
                :aria-current="selectedId === doc.id ? 'page' : undefined"
              >
                <span class="flex items-center justify-between gap-2">
                  <span class="min-w-0 truncate text-xs font-medium" :title="doc.title">{{
                    doc.title
                  }}</span>
                  <span class="shrink-0 font-mono text-[10px] text-ink-soft"
                    >v{{ doc.version }}</span
                  >
                </span>
              </RouterLink>
            </AppContextMenu>
          </section>
          <p
            v-if="!catalogLoading && !catalogError && !filteredDocs.length"
            class="px-3 py-5 text-xs text-ink-soft"
          >
            没有匹配的规则。
          </p>
        </nav>
      </aside>

      <div
        ref="content"
        class="@container min-h-0 min-w-0 overflow-y-auto"
        :inert="narrow && drawer"
      >
        <div v-if="catalogLoading || pageLoading" class="p-8 text-sm text-ink-soft" role="status">
          正在读取规则……
        </div>
        <div
          v-else-if="catalogError || pageError"
          class="m-5 rounded-lg border border-rose-300 bg-surface p-5 text-sm text-rose-700"
          role="alert"
        >
          {{ catalogError || pageError }}
          <button
            class="btn-quiet ml-2"
            type="button"
            @click="catalogError ? loadCatalog() : loadPage()"
          >
            重试
          </button>
        </div>
        <RuleDocumentView v-else-if="detail && catalog" :detail="detail" :catalog="catalog" />
        <RuleReadGraph v-else-if="graphMode && catalog?.readGraph" :catalog="catalog" />
        <p v-else-if="graphMode && catalog" class="m-4 text-sm text-ink-soft" role="status">
          当前后端未提供文档引用数据。刷新工作台后即可查看关系图，列表仍可使用。
        </p>
        <RuleCatalogHome v-else-if="catalog" :filter="filter" @browse="browse" @reset="reset" />
      </div>
      <nav
        v-if="wide"
        class="space-y-1 overflow-auto border-l border-line bg-paper/40 p-3"
        aria-label="本页大纲"
      >
        <h2 class="mb-4 px-2 text-sm font-semibold">本页大纲</h2>
        <RouterLink
          v-for="s in sections"
          :key="s.id"
          :to="{ path: route.path, hash: '#' + s.id }"
          class="block rounded-md p-2 text-xs leading-5 hover:bg-accent-soft"
          :class="route.hash === '#' + s.id ? 'bg-accent-soft text-accent' : 'text-ink-soft'"
          >{{
            s.title
          }}</RouterLink
        >
      </nav>
    </div>
  </AppWorkspace>
</template>
