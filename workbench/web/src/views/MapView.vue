<script setup lang="ts">
import {
  Braces,
  Database,
  Files,
  GitBranch,
  History,
  Layers3,
  LoaderCircle,
  Network,
  Package,
  PanelsTopLeft,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from "@lucide/vue";
import type { InsightNode, Location } from "@shared/insights";
import { onKeyStroke } from "@vueuse/core";
import { computed, inject, type Ref, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import WorkspaceSectionNav from "@/components/desktop/WorkspaceSectionNav.vue";
import MapBoard from "@/components/map/MapBoard.vue";
import MapCatalog from "@/components/map/MapCatalog.vue";
import MapHealth from "@/components/map/MapHealth.vue";
import MapSource from "@/components/map/MapSource.vue";
import DependencyOverview from "@/components/project/DependencyOverview.vue";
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
  dependencies: "全仓依赖",
  page: "页面",
  api: "API 接口",
  mcp: "MCP 工具",
  table: "数据表",
  migration: "迁移历史",
};
const tabIcons = {
  graph: Network,
  files: Files,
  deps: Package,
  dependencies: Layers3,
  page: PanelsTopLeft,
  api: Braces,
  mcp: Wrench,
  table: Database,
  migration: History,
};
const tabOptions = (Object.keys(tabs) as (keyof typeof tabs)[]).map((value) => ({
  value,
  label: tabs[value],
  icon: tabIcons[value],
}));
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
  <AppWorkspace
    :label="health ? '架构诊断' : '项目地图'"
    :scroll="false"
    :class="{ 'fixed inset-0 z-40': fullscreen }"
  >
    <template #toolbar>
      <template v-if="!health && mode === 'dependencies'">
        <RouterLink
          :to="{ path: '/map', query: { ...history, project: project || undefined } }"
          class="btn-quiet"
        >
          <Network :size="15" />返回地图
        </RouterLink>
        <span class="text-xs text-ink-soft">全仓依赖 · 使用面板内的项目与语言筛选</span>
      </template>
      <template v-else>
        <SearchSelect
          :model-value="project"
          aria-label="项目范围"
          size="compact"
          class="max-w-[min(38cqw,19rem)]"
          :options="[
            { value: '', label: '全仓库' },
            ...Array.from(choices, ([value, label]) => ({ value, label })),
          ]"
          @change="navigate($event)"
        />
        <div v-if="!source && !health" class="@min-[760px]/app:hidden">
          <SearchSelect
            size="compact"
            :model-value="mode"
            :options="tabOptions"
            aria-label="项目视图"
            @change="navigate(project, $event)"
          />
        </div>
        <RouterLink
          :to="{ path: '/git', query: { project: project || undefined, ...history } }"
          class="inline-flex min-w-0 max-w-[min(20cqw,15rem)] items-center gap-1.5 rounded-md bg-accent-soft px-2 py-1 font-mono text-xs text-accent"
        >
          <GitBranch class="shrink-0" :size="14" />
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
        <RouterLink
          v-if="!health"
          :to="{
            path: '/map',
            query: {
              ...history,
              view: 'dependencies',
            },
          }"
          class="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-accent hover:bg-accent-soft"
          ><Layers3 :size="14" />依赖总览</RouterLink
        >
        <RouterLink
          :to="{
            path: health ? '/map' : '/health',
            query: { project: project || undefined, ...history },
          }"
          class="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-accent hover:bg-accent-soft"
        >
          <component :is="health ? Network : ShieldCheck" :size="14" />{{
            health ? "地图" : "诊断"
          }}
        </RouterLink>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs hover:bg-paper disabled:opacity-60"
          :disabled="busy"
          @click="refresh"
        >
          <RefreshCw :size="14" :class="{ 'motion-safe:animate-spin': busy }" />
          {{ busy ? "扫描中" : "刷新" }}
        </button>
      </template>
    </template>
    <div class="flex h-full min-h-0 min-w-0 flex-col">
      <div
        v-if="(health || mode !== 'dependencies') && messages.length"
        class="max-h-16 shrink-0 overflow-auto border-b border-line px-3 py-1 text-xs text-ochre"
        role="alert"
      >
        <p v-for="message in messages" :key="message">{{ message }}</p>
      </div>
      <DependencyOverview v-if="!health && mode === 'dependencies'" />
      <template v-else-if="data">
        <MapSource
          v-if="source"
          class="min-h-0 flex-1"
          :where="source"
          @close="source = undefined"
        />
        <div
          v-show="!source"
          class="flex min-h-0 min-w-0 flex-1 flex-col @min-[760px]/app:flex-row"
        >
          <MapHealth v-if="health" :project="project" :data="data" @source="source = $event" />
          <template v-else>
            <WorkspaceSectionNav
              label="项目详情"
              :active="mode"
              :items="tabOptions"
              @change="navigate(project, $event)"
            />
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
      <p v-else class="m-auto flex items-center gap-2 text-sm text-ink-soft" role="status">
        <LoaderCircle v-if="busy" :size="16" class="motion-safe:animate-spin" />
        {{ busy ? "正在分析仓库…" : "数据暂不可用，请重试。" }}
      </p>
    </div>
    <template #status>
      <div
        v-if="data && (health || mode !== 'dependencies')"
        class="flex w-full min-w-0 items-center gap-3 overflow-x-auto text-xs whitespace-nowrap text-ink-soft [&>*]:shrink-0"
      >
        <template v-if="info && !health">
          <strong>P{{ info.priority }} · {{ info.category }}</strong>
          <span class="max-w-44 truncate" :title="info.stack.join(' · ')">{{
            info.stack.join(" · ")
          }}</span>
          <span v-if="info.state === 'archived'">已归档</span>
          <RouterLink
            class="text-accent"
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
        </template>
        <span class="ml-auto"
          >{{ new Date(data.coverage.generatedAt).toLocaleTimeString("zh-CN") }}
          · 每分钟刷新</span
        >
      </div>
    </template>
  </AppWorkspace>
</template>
