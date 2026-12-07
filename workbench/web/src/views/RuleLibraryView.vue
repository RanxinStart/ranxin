<script setup lang="ts">
import { refDebounced } from "@vueuse/core";
import { computed, nextTick, onMounted, ref, shallowRef, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { errorMessage, fetchRuleCatalog, fetchRuleDocument } from "@/api";
import RuleDocumentView from "@/components/rules/RuleDocumentView.vue";
import type {
  RuleCatalog,
  RuleCategory,
  RuleDocumentDetail,
  RuleDocumentSummary,
} from "@/types/rules";

interface CategoryOption {
  id: string;
  title: string;
  description: string;
  depth: number;
  pathIds: string[];
}

const route = useRoute();
const catalog = ref<RuleCatalog | null>(null);
const detail = shallowRef<RuleDocumentDetail | null>(null);
const catalogError = ref("");
const pageError = ref("");
const catalogLoading = ref(true);
const pageLoading = ref(false);
const search = ref("");
const debouncedSearch = refDebounced(search, 160);
const activeCategory = ref("");
const docs = computed(() => catalog.value?.documents ?? []);
const categoryOptions = computed(() => {
  const result: CategoryOption[] = [];
  function visit(nodes: RuleCategory[], parents: string[] = []): void {
    for (const node of nodes) {
      const pathIds = [...parents, node.id];
      result.push({
        id: node.id,
        title: node.title,
        description: node.description,
        depth: parents.length,
        pathIds,
      });
      if (node.children) visit(node.children, pathIds);
    }
  }
  visit(catalog.value?.categories ?? []);
  return result;
});
const categoryPathById = computed(() => {
  const paths = new Map<string, CategoryOption>();
  for (const option of categoryOptions.value) paths.set(option.id, option);
  return paths;
});
const filteredDocs = computed(() => {
  const query = debouncedSearch.value.trim().toLocaleLowerCase();
  return docs.value.filter((doc) => {
    const category = doc.categoryId ? categoryPathById.value.get(doc.categoryId) : undefined;
    const matchesCategory =
      !activeCategory.value || category?.pathIds.includes(activeCategory.value) === true;
    const matchesSearch =
      !query ||
      [doc.title, doc.source, doc.purpose, doc.status, doc.category, category?.title]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query);
    return matchesCategory && matchesSearch;
  });
});
const selectedId = computed(() => (typeof route.params.id === "string" ? route.params.id : ""));
const categoriesForDisplay = computed(() =>
  categoryOptions.value.filter(
    (category) =>
      !activeCategory.value ||
      category.pathIds.includes(activeCategory.value) ||
      category.id === activeCategory.value,
  ),
);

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
  const id = decodeURIComponent(route.hash.slice(1));
  if (id) document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "instant" });
}

function chooseCategory(id: string): void {
  activeCategory.value = activeCategory.value === id ? "" : id;
}

function categoryLabel(doc: RuleDocumentSummary): string {
  if (doc.categoryId) return categoryPathById.value.get(doc.categoryId)?.title ?? doc.category;
  return doc.category;
}

onMounted(loadCatalog);
watch([selectedId, catalog], loadPage, { immediate: true });
watch(() => route.hash, scrollToHash);
</script>

<template>
  <div
    class="grid h-full min-h-0 min-w-0 w-full grid-rows-[auto_1fr] lg:grid-cols-[19rem_minmax(0,1fr)] lg:grid-rows-1"
  >
    <aside
      class="flex min-w-0 max-h-[42dvh] min-h-0 flex-col border-b border-line bg-surface/70 lg:max-h-none lg:border-r lg:border-b-0"
    >
      <div class="min-w-0 shrink-0 border-b border-line p-4">
        <div class="flex items-center justify-between gap-2">
          <div>
            <p class="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
              Rule library
            </p>
            <h1 class="mt-1 text-lg font-semibold">规则目录</h1>
          </div>
          <RouterLink to="/rules/rule-exploration" class="text-xs text-accent hover:underline">
            拓展指引
          </RouterLink>
        </div>
        <label class="mt-3 block">
          <span class="sr-only">搜索规则</span>
          <input v-model="search" class="field" type="search" placeholder="搜索标题、用途或路径">
        </label>
        <div class="mt-3 flex w-full min-w-0 gap-1.5 overflow-x-auto pb-1 lg:flex-wrap">
          <button
            type="button"
            class="shrink-0 rounded-full border px-2.5 py-1 text-[11px]"
            :class="
              !activeCategory
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-line text-ink-soft'
            "
            @click="activeCategory = ''"
          >
            全部 {{ docs.length }}
          </button>
          <button
            v-for="category in categoriesForDisplay"
            :key="category.id"
            type="button"
            class="shrink-0 rounded-full border px-2.5 py-1 text-[11px]"
            :class="
              activeCategory === category.id
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-line text-ink-soft'
            "
            :style="{ marginLeft: `${category.depth * 4}px` }"
            :title="category.description"
            @click="chooseCategory(category.id)"
          >
            {{ category.title }}
          </button>
        </div>
      </div>
      <nav class="min-h-0 flex-1 space-y-1 overflow-y-auto p-2" aria-label="规则文档">
        <RouterLink
          v-for="doc in filteredDocs"
          :key="doc.id"
          :to="`/rules/${doc.id}`"
          class="block rounded-lg px-3 py-2.5 transition-colors hover:bg-accent-soft/70"
          :class="selectedId === doc.id ? 'bg-accent-soft text-accent' : ''"
          :aria-current="selectedId === doc.id ? 'page' : undefined"
        >
          <span class="flex items-start justify-between gap-2">
            <span class="min-w-0">
              <span class="block truncate text-sm font-medium">{{ doc.title }}</span>
              <span class="mt-1 block truncate text-[10px] text-ink-soft">{{
                categoryLabel(doc)
              }}</span>
            </span>
            <span class="shrink-0 font-mono text-[10px] text-ink-soft">v{{ doc.version }}</span>
          </span>
        </RouterLink>
        <p
          v-if="!catalogLoading && !catalogError && !filteredDocs.length"
          class="px-3 py-5 text-xs text-ink-soft"
        >
          没有匹配的规则。
        </p>
      </nav>
      <p class="shrink-0 border-t border-line px-4 py-2 text-[10px] text-ink-soft">
        {{ filteredDocs.length }} / {{ docs.length }} 份文档
      </p>
    </aside>

    <div class="min-h-0 min-w-0 overflow-y-auto">
      <div v-if="catalogLoading || pageLoading" class="p-8 text-sm text-ink-soft" role="status">
        正在读取规则……
      </div>
      <div
        v-else-if="catalogError || pageError"
        class="m-5 rounded-lg border border-rose-300 bg-surface p-5 text-sm text-rose-700"
        role="alert"
      >
        {{ catalogError || pageError }}
      </div>
      <RuleDocumentView v-else-if="detail && catalog" :detail="detail" :catalog="catalog" />
      <section v-else-if="catalog" class="mx-auto max-w-6xl px-5 py-8 sm:px-9 sm:py-12">
        <p class="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">Ranxin / Rules</p>
        <h2 class="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">规则有自己的样子。</h2>
        <p class="mt-3 max-w-2xl text-sm leading-7 text-ink-soft">
          选择左侧文档阅读其语义图示、设计样张、版本和原文。规则正文仍以 Markdown 为准。
        </p>
        <div class="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <RouterLink
            v-for="doc in filteredDocs.slice(0, 12)"
            :key="doc.id"
            :to="`/rules/${doc.id}`"
            class="panel p-4 transition-colors hover:border-accent"
          >
            <p class="text-[10px] text-ink-soft">{{ categoryLabel(doc) }} · {{ doc.status }}</p>
            <h3 class="mt-2 font-semibold">{{ doc.title }}</h3>
            <p class="mt-2 line-clamp-2 text-xs leading-5 text-ink-soft">{{ doc.purpose }}</p>
          </RouterLink>
        </div>
      </section>
    </div>
  </div>
</template>
