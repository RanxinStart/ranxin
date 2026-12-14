<script setup lang="ts">
import { GitBranch, RefreshCw } from "@lucide/vue";
import type { InsightNode, Location } from "@shared/insights";
import { onKeyStroke } from "@vueuse/core";
import { computed, inject, type Ref, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import MapBoard from "@/components/map/MapBoard.vue";
import MapCatalog from "@/components/map/MapCatalog.vue";
import MapHealth from "@/components/map/MapHealth.vue";
import MapSource from "@/components/map/MapSource.vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { useMapData } from "@/composables/useMapData";
import { infrastructure, type Lens, lenses, projectRule } from "@/lib/mapModel";
import { canonicalPath } from "../../../../scripts/layout.mjs";

const windowActive = inject<Ref<boolean>>("v5WindowActive", ref(true));
const route = useRoute(),
  router = useRouter();
const { data, registry, changes, base, head, busy, refresh, failures } = useMapData();
const history = computed(() => ({ base: base.value || undefined, head: head.value || undefined }));
const project = computed(() => canonicalPath(String(route.query.project ?? "")));
const info = computed(() => registry.value?.nodes.find((n) => n.dir === project.value));
const health = computed(() => route.path === "/health");
const fullscreen = ref(false);
const source = ref<Location>();
const selected = ref("");
const tabs = {
  graph: "关系图",
  files: "文件树",
  deps: "依赖版本",
  page: "页面",
  api: "API 接口",
  mcp: "MCP 工具",
  table: "数据表",
  migration: "迁移历史",
};
const mode = computed(() =>
  Object.hasOwn(tabs, String(route.query.view)) ? String(route.query.view) : "graph",
);
const choices = computed(() => {
  const list = new Map(registry.value?.nodes.map((n) => [n.dir, `${n.name} · ${n.dir}`]));
  for (const p of data.value?.projects ?? []) if (!list.has(p.dir)) list.set(p.dir, p.dir);
  return list;
});
const layer = computed<Lens>(() => {
  const chosen = String(route.query.layer ?? "") as Lens;
  if (lenses.includes(chosen)) return chosen;
  if (!project.value) return "route";
  const nodes = data.value?.nodes.filter((n) => n.project === project.value) ?? [];
  return nodes.some((n) => infrastructure(n)) ? "route" : "import";
});
const messages = computed(() => [...failures.value, ...(registry.value?.errors ?? [])]);
watch(
  () => route.fullPath,
  () => {
    source.value = undefined;
    selected.value = String(route.query.node ?? "");
    if (health.value) fullscreen.value = false;
  },
  { immediate: true },
);
function selectNode(id: string) {
  selected.value = id;
  if (id !== route.query.node)
    void router.replace({ path: route.path, query: { ...route.query, node: id } });
}
function navigate(dir: string, view?: string, lens?: Lens, node?: string) {
  void router.push({
    path: route.path,
    query: { ...history.value, project: dir || undefined, view, layer: lens, node },
  });
}
function locate(n: InsightNode) {
  const layers: Partial<Record<InsightNode["kind"], Lens>> = {
    table: "foreign-key",
    api: "api",
    mcp: "mcp",
    page: "page",
    migration: "migration",
  };
  navigate(n.project, undefined, layers[n.kind] ?? "import", n.id);
}
onKeyStroke("Escape", () => {
  if (!windowActive.value) return;
  if (source.value) source.value = undefined;
  else fullscreen.value = false;
});
</script>
<template>
  <div
    class="flex h-full min-h-0 flex-col bg-paper"
    :class="{ 'fixed inset-0 z-40': fullscreen, '@container': true }"
  >
    <header class="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-2.5">
      <h1 class="mr-1 text-xl font-semibold tracking-tight">
        {{ health ? "架构诊断" : "项目地图" }}
      </h1>
      <SearchSelect
        :model-value="project"
        aria-label="项目范围"
        class="max-w-72"
        :options="[
          { value: '', label: '全仓库' },
          ...Array.from(choices, ([value, label]) => ({ value, label })),
        ]"
        @change="navigate($event)"
      />
      <RouterLink
        :to="{ path: '/git', query: { project: project || undefined, ...history } }"
        class="inline-flex max-w-60 items-center gap-1.5 rounded-md bg-accent-soft px-2 py-1 font-mono text-xs text-accent"
      >
        <GitBranch :size="14" />
        <span class="truncate">{{
          base || head ? `${base || "HEAD"} → ${head || "工作区"}` : registry?.branch || "Git"
        }}</span>
      </RouterLink>
      <RouterLink
        v-if="base || head"
        :to="{ path: route.path, query: { ...route.query, base: undefined, head: undefined } }"
        class="text-xs text-accent"
        >清除对比</RouterLink
      >
      <span class="ml-auto text-xs text-ink-soft" v-if="data"
        >{{ new Date(data.coverage.generatedAt).toLocaleTimeString("zh-CN") }}
        · 每分钟刷新</span
      >
      <button type="button" class="btn-quiet" :disabled="busy" @click="refresh">
        <RefreshCw :size="14" :class="{ 'motion-safe:animate-spin': busy }" />
        {{ busy ? "扫描中" : "刷新" }}
      </button>
    </header>
    <div
      v-if="info && !health"
      class="flex items-center overflow-x-auto whitespace-nowrap shrink-0 gap-3 border-b border-line bg-paper px-5 py-2 text-xs text-ink-soft"
    >
      <strong>P{{ info.priority }} · {{ info.category }}</strong>
      <span>{{ info.stack.join(" · ") }}</span>
      <span v-if="info.state === 'archived'">已归档</span>
      <RouterLink
        class="ml-auto text-accent"
        :to="{ name: 'rules', params: { id: projectRule(info.dir) } }"
        >项目规则 ↗</RouterLink
      >
      <RouterLink
        v-if="info.dir !== '.' && info.state !== 'archived'"
        class="text-accent"
        :to="{ path: '/services', query: { project: info.dir } }"
        >本地服务 ↗</RouterLink
      >
      <RouterLink class="text-accent" :to="{ path: '/jobs', query: { project: info.dir } }"
        >工程任务 ↗</RouterLink
      >
      <RouterLink
        class="text-accent"
        :to="{ path: '/git', query: { project: info.dir, ...history } }"
        >变更 {{ changes.counts.get(info.dir) ?? 0 }} ↗</RouterLink
      >
    </div>
    <p
      v-for="message in messages"
      :key="message"
      class="border-b border-line px-5 py-2 text-xs text-ochre"
      role="alert"
    >
      {{ message }}
    </p>
    <template v-if="data">
      <MapSource v-if="source" class="min-h-0 flex-1" :where="source" @close="source = undefined" />
      <div v-show="!source" class="flex min-h-0 flex-1 flex-col">
        <MapHealth v-if="health" :project="project" :data="data" @source="source = $event" />
        <template v-else>
          <nav
            class="flex shrink-0 items-center gap-5 overflow-x-auto border-b border-line bg-surface px-5 text-sm whitespace-nowrap"
            aria-label="项目详情"
          >
            <button
              v-for="(name, value) in tabs"
              :key="value"
              type="button"
              class="border-b-2 py-3 hover:text-accent"
              :class="
                mode === value
                  ? 'border-accent font-semibold text-accent'
                  : 'border-transparent text-ink-soft'
              "
              @click="navigate(project, value)"
            >
              {{ name }}
            </button>
            <RouterLink
              :to="{ path: '/health', query: { project: project || undefined } }"
              class="ml-auto text-accent"
              >诊断 ↗</RouterLink
            >
          </nav>
          <MapBoard
            v-if="mode === 'graph'"
            :data="data"
            :project="project"
            :registry="registry"
            :layer="layer"
            :target="selected"
            :changes="changes"
            :history="history"
            :fullscreen="fullscreen"
            @select="selectNode"
            @open="navigate($event)"
            @lens="navigate(project, undefined, $event)"
            @fullscreen="fullscreen = !fullscreen"
            @source="source = $event"
          />
          <MapCatalog
            v-else
            :mode="mode"
            :data="data"
            :project="project"
            :changed="changes.paths"
            @source="source = $event"
            @locate="locate"
            @chain="navigate($event.project, undefined, 'call', $event.id)"
          />
        </template>
      </div>
    </template>
    <p v-else class="m-auto text-ink-soft">
      {{ busy ? "正在分析仓库…" : "数据暂不可用，请重试。" }}
    </p>
  </div>
</template>
