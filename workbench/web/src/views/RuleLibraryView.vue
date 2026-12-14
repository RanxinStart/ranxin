<script setup lang="ts">
import { useElementSize } from "@vueuse/core";
import { computed, nextTick, onMounted, ref, shallowRef, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { errorMessage, fetchRuleCatalog, fetchRuleDocument } from "@/api";
import RuleDocumentView from "@/components/rules/RuleDocumentView.vue";
import { useRuleFilter } from "@/components/rules/useRuleFilter";
import SearchSelect from "@/components/ui/SearchSelect.vue";

import type { RuleCatalog, RuleDocumentDetail } from "@/types/rules";

const route = useRoute();
const router = useRouter();
const host = ref<HTMLElement>();
const { width } = useElementSize(host);
const narrow = computed(() => width.value < 960);
const drawer = ref(false);
const compactOutline = computed(() => !narrow.value && !wide.value && detail.value);
const wide = computed(() => !!detail.value && width.value >= 1360);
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
const {
  search,
  activeCategory,
  docs,
  filteredDocs,
  categoriesForDisplay,
  chooseCategory,
  categoryLabel,
} = useRuleFilter(catalog);
const sections = computed(() => [
  ...(detail.value?.visual.sections ?? []),
  { id: "source", title: "Markdown 原文" },
]);
const selectedId = computed(() => (typeof route.params.id === "string" ? route.params.id : ""));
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

onMounted(loadCatalog);
watch([selectedId, catalog], loadPage, { immediate: true });
watch(() => route.hash, scrollToHash);
watch(selectedId, () => {
  drawer.value = false;
});
</script>

<template>
  <div
    ref="host"
    class="@container relative grid h-full min-h-0 min-w-0 w-full"
    :class="
      narrow
        ? 'grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]'
        : wide
          ? 'grid-cols-[19rem_minmax(0,1fr)_14rem] grid-rows-1'
          : 'grid-cols-[19rem_minmax(0,1fr)] grid-rows-1'
    "
  >
    <div
      v-if="narrow"
      class="flex items-center justify-between gap-3 border-b border-line bg-surface p-2"
    >
      <button
        type="button"
        class="btn-quiet shrink-0"
        :aria-expanded="drawer"
        @click="drawer = !drawer"
      >
        {{ drawer ? "收起目录" : "规则目录" }}
      </button>
      <SearchSelect
        v-if="detail"
        aria-label="跳至章节"
        class="max-w-[60%]"
        :model-value="route.hash.slice(1)"
        placeholder="本页大纲"
        :options="sections.map((s) => ({ value: s.id, label: s.title }))"
        @change="jump"
      />
    </div>
    <aside
      v-show="!narrow || drawer"
      @keydown.esc="drawer = false"
      class="flex min-w-0 min-h-0 flex-col border-line"
      :class="
        narrow ? 'absolute inset-x-0 top-14 bottom-0 z-10 bg-surface' : 'border-r bg-surface/70'
      "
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
        <div class="mt-3 flex w-full min-w-0 gap-1.5 overflow-x-auto pb-1 @min-[960px]:flex-wrap">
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
          @click="drawer = false"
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

    <div class="min-h-0 min-w-0 overflow-y-auto" :inert="narrow && drawer">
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
      <template v-else-if="detail && catalog">
        <SearchSelect
          v-if="compactOutline"
          aria-label="本页大纲"
          class="mt-4 ml-8 max-w-[80%]"
          :model-value="route.hash.slice(1)"
          placeholder="本页大纲"
          :options="sections.map((s) => ({ value: s.id, label: s.title }))"
          @change="jump"
        />
        <RuleDocumentView :detail="detail" :catalog="catalog" />
      </template>
      <section v-else-if="catalog" class="px-5 py-8 @min-[640px]:px-9 @min-[640px]:py-12">
        <p class="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">Ranxin / Rules</p>
        <h2 class="mt-3 text-3xl font-bold tracking-tight @min-[640px]:text-4xl">
          规则有自己的样子。
        </h2>
        <p class="mt-3 max-w-2xl text-sm leading-7 text-ink-soft">
          从目录选择文档阅读其语义图示、设计样张、版本和原文。规则正文仍以 Markdown 为准。
        </p>
        <div class="mt-7 grid gap-3 @min-[640px]:grid-cols-2 @min-[1280px]:grid-cols-3">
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
    <nav
      v-if="wide"
      class="space-y-1 overflow-auto border-l border-line px-4 py-7"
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
</template>
