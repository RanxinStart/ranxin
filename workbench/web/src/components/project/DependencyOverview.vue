<script setup lang="ts">
import {
  Boxes,
  ChevronDown,
  CircleAlert,
  Folder,
  Layers3,
  Link2,
  Package,
  RefreshCw,
  Search,
} from "@lucide/vue";
import type {
  DependencyLanguage,
  DependencyOverview,
  DependencyProject,
} from "@shared/dependency-overview";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { client, errorMessage } from "@/api";
import { useServices } from "@/components/services/api";
import CopyInstruction from "./CopyInstruction.vue";
import DependencyDetails from "./DependencyDetails.vue";

const overview = ref<DependencyOverview | null>(null);
const loading = ref(false);
const error = ref("");
const query = ref("");
const project = ref("");
const scopeFilter = ref<"all" | "workspace" | "standalone">("all");
const mode = ref<"all" | "catalog" | "literal">("all");
const language = ref<DependencyLanguage | "all">("javascript");
const languageOptions = [
  { id: "all", label: "全部语言" },
  { id: "javascript", label: "JS / TS" },
  { id: "rust", label: "Rust" },
  { id: "python", label: "Python" },
] as const;
const languageLabels: Record<DependencyLanguage, string> = {
  javascript: "JS / TS",
  rust: "Rust",
  python: "Python",
};
function directCount(dependencies: DependencyProject["dependencies"]) {
  return dependencies.filter((dep) => dep.section !== "transitive").length;
}
const selected = ref("");
const transitiveOpen = ref(false);
const directoryScroll = ref<HTMLElement | null>(null);
const detailScroll = ref<HTMLElement | null>(null);
const scrollTimers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
function onPanelScroll(event: Event) {
  const panel = event.currentTarget;
  if (!(panel instanceof HTMLElement)) return;
  const previous = scrollTimers.get(panel);
  if (previous) clearTimeout(previous);
  panel.classList.add("is-scrolling");
  scrollTimers.set(
    panel,
    setTimeout(() => {
      panel.classList.remove("is-scrolling");
      scrollTimers.delete(panel);
    }, 700),
  );
}
onUnmounted(() => {
  for (const timer of scrollTimers.values()) clearTimeout(timer);
  scrollTimers.clear();
});
const { data: services } = useServices();

async function refresh() {
  if (loading.value) return;
  loading.value = true;
  error.value = "";
  try {
    overview.value = (await client.get<DependencyOverview>("/dependencies")).data;
  } catch (caught) {
    error.value = errorMessage(caught);
  } finally {
    loading.value = false;
  }
}
onMounted(refresh);

const projects = computed(() => overview.value?.projects ?? []);
const workspaceProjects = computed(() => projects.value.filter((p) => p.scope === "workspace"));
const standaloneProjects = computed(() => projects.value.filter((p) => p.scope === "standalone"));
const visibleProjects = computed(() =>
  projects.value.filter((p) => language.value === "all" || p.language === language.value),
);
const visibleWorkspace = computed(() =>
  visibleProjects.value.filter((p) => p.scope === "workspace"),
);
const visibleStandalone = computed(() =>
  visibleProjects.value.filter((p) => p.scope === "standalone"),
);
const selectedProject = computed(() => projects.value.find((p) => p.path === project.value));
const missingGraphs = computed(() =>
  visibleProjects.value.filter(
    (p) => (!project.value || p.path === project.value) && !p.transitiveAvailable,
  ),
);
const uses = computed(() =>
  projects.value.flatMap((p) =>
    p.dependencies.map((dep) => ({
      ...dep,
      project: p.name,
      path: p.path,
      scope: p.scope,
      language: p.language,
      lockFile: p.lockFile,
    })),
  ),
);
const workspaceUses = computed(() =>
  uses.value.filter((use) => use.scope === "workspace" && use.section !== "transitive"),
);
const workspacePackageCount = computed(
  () => new Set(workspaceUses.value.map((use) => use.name)).size,
);
const catalogCount = computed(
  () => workspaceUses.value.filter((use) => use.catalog !== null).length,
);
const coverage = computed(() =>
  workspaceUses.value.length
    ? Math.round((catalogCount.value / workspaceUses.value.length) * 100)
    : 0,
);
const catalogSize = computed(() =>
  Object.values(overview.value?.catalogs ?? {}).reduce(
    (sum, catalog) => sum + Object.keys(catalog).length,
    0,
  ),
);
const groups = computed(() => {
  const map = new Map<string, typeof uses.value>();
  for (const use of uses.value) {
    const kind = use.section === "transitive" ? "transitive" : "direct";
    const key = `${use.language}:${kind}:${use.name}`;
    const rows = map.get(key) ?? [];
    rows.push(use);
    map.set(key, rows);
  }
  return [...map]
    .flatMap(([id, rows]) => {
      const first = rows[0];
      if (!first) return [];
      return [
        {
          id,
          name: first.name,
          language: first.language,
          rows,
          versions: [...new Set(rows.map((row) => row.requirement || row.locked || "未解析"))],
          locked: [...new Set(rows.flatMap((row) => (row.locked ? [row.locked] : [])))],
          catalog: rows
            .filter((row) => row.section !== "transitive")
            .every((row) => row.catalog !== null),
          unresolved: rows.some((row) => !row.requirement && !row.locked),
        },
      ];
    })
    .sort(
      (a, b) =>
        a.name
          .replace(/^@+/, "")
          .localeCompare(b.name.replace(/^@+/, ""), "en", { sensitivity: "base", numeric: true }) ||
        a.name.localeCompare(b.name, "en") ||
        a.language.localeCompare(b.language),
    );
});
const filtered = computed(() => {
  const term = query.value.trim().toLowerCase();
  return groups.value
    .map((group) => {
      const rows = group.rows.filter(
        (row) =>
          (!project.value || row.path === project.value) &&
          (language.value === "all" || row.language === language.value) &&
          (scopeFilter.value === "all" || row.scope === scopeFilter.value),
      );
      return {
        ...group,
        rows,
        versions: [...new Set(rows.map((row) => row.requirement || row.locked || "未解析"))],
        locked: [...new Set(rows.flatMap((row) => (row.locked ? [row.locked] : [])))],
        catalog: rows.some((row) => row.catalog !== null),
        unresolved: rows.some((row) => !row.requirement && !row.locked),
        kind: rows[0]?.section === "transitive" ? ("transitive" as const) : ("direct" as const),
      };
    })
    .filter((group) => {
      const rows = group.rows;
      if (!rows.length) return false;
      if (mode.value === "catalog" && !rows.some((row) => row.catalog !== null)) return false;
      if (
        mode.value === "literal" &&
        !rows.some((row) => row.section !== "transitive" && row.catalog === null)
      )
        return false;
      return (
        !term ||
        [
          group.name,
          ...rows.flatMap((row) => [row.requirement, row.locked ?? "", row.path, row.project]),
        ]
          .join(" ")
          .toLowerCase()
          .includes(term)
      );
    });
});
const directGroups = computed(() => filtered.value.filter((group) => group.kind === "direct"));
const transitiveGroups = computed(() =>
  filtered.value.filter((group) => group.kind === "transitive"),
);
const activeGroup = computed(
  () =>
    filtered.value.find((group) => group.id === selected.value) ??
    directGroups.value[0] ??
    transitiveGroups.value[0],
);
function instructionFor(name: string, ecosystem: DependencyLanguage | "all") {
  ecosystem = selectedProject.value?.language ?? ecosystem;
  const scope = project.value
    ? "项目 " + project.value
    : scopeFilter.value === "workspace"
      ? "所有 Bun Workspace 项目"
      : scopeFilter.value === "standalone"
        ? "所有列出的独立项目"
        : "工作区与列出的独立项目";
  const focus = name ? "重点检查依赖 " + name + "。" : "";
  const management =
    ecosystem === "rust"
      ? ["核对 Cargo.toml 的直接声明和 Cargo.lock 的解析结果，传递依赖通过上游依赖调整。"]
      : ecosystem === "python"
        ? ["核对 requirements.txt 的直接声明，未提供锁文件时说明解析范围。"]
        : [
            "以根 package.json 的 Catalog 为工作区版本来源，核对声明和根 bun.lock。",
            "独立项目按各自 package.json 和锁文件处理，使用原有包管理器更新锁文件。",
          ];
  return [
    services.value.repositoryRoot ? "仓库：" + services.value.repositoryRoot : "",
    "请处理 " + scope + " 的依赖版本一致性。",
    focus,
    ...(activeGroup.value?.kind === "transitive"
      ? ["该依赖由上游引入，请根据锁文件中的引入关系定位可调整的直接依赖。"]
      : []),
    ...(ecosystem !== "javascript" && ecosystem !== "all"
      ? management
      : selectedProject.value?.scope === "standalone" &&
          selectedProject.value.language === "javascript"
        ? [
            "该项目独立管理依赖。核对项目 package.json 与 " +
              (selectedProject.value.lockFile ?? "对应锁文件") +
              "，使用项目现有包管理器更新锁文件。",
          ]
        : scopeFilter.value === "standalone"
          ? ["各项目独立管理依赖。核对各项目 package.json，使用各自的包管理器更新对应锁文件。"]
          : ecosystem === "all"
            ? [...management, "Rust 和 Python 分别按其项目清单与锁文件处理。"]
            : management),
    "对照官方稳定版本及兼容要求更新版本，保留各项目实际使用的依赖。",
    "检查本地安装和 Docker 构建，报告无法统一的版本及原因。",
  ]
    .filter(Boolean)
    .join("\n");
}
const instruction = computed(() => {
  const group = filtered.value.find((item) => item.id === selected.value);
  return instructionFor(group?.name ?? "", group?.language ?? language.value);
});
const detailInstruction = computed(() =>
  instructionFor(activeGroup.value?.name ?? "", activeGroup.value?.language ?? language.value),
);
function selectGroup(name: string) {
  selected.value = name;
}
function selectProject(path: string) {
  project.value = project.value === path ? "" : path;
  scopeFilter.value = "all";
  selected.value = "";
}
function selectScope(scope: "all" | "workspace" | "standalone") {
  scopeFilter.value = scope;
  project.value = "";
  selected.value = "";
}
function selectLanguage(value: DependencyLanguage | "all") {
  language.value = value;
  project.value = "";
  scopeFilter.value = "all";
  mode.value = "all";
  selected.value = "";
}
function onLanguageChange(event: Event) {
  selectLanguage((event.target as HTMLSelectElement).value as DependencyLanguage | "all");
}
function onCategoryToggle(event: Event) {
  transitiveOpen.value = (event.currentTarget as HTMLDetailsElement).open;
}
watch([project, scopeFilter, language, mode, query], () => {
  selected.value = "";
  if (directoryScroll.value) directoryScroll.value.scrollTop = 0;
  if (detailScroll.value) detailScroll.value.scrollTop = 0;
});
watch(query, () => {
  transitiveOpen.value = Boolean(query.value.trim());
});
watch(
  () => activeGroup.value?.id,
  () => {
    if (detailScroll.value) detailScroll.value.scrollTop = 0;
  },
);
</script>

<template>
  <main class="dependency-page h-full min-h-0 overflow-hidden bg-paper">
    <div class="page-content mx-auto flex h-full min-h-0 flex-col gap-3 p-3 @min-[640px]/deps:p-5">
      <header class="page-header flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-xs font-semibold tracking-wide text-accent">WORKSPACE</p>
          <h1 class="mt-1 text-2xl font-semibold tracking-tight text-ink">统一依赖</h1>
          <p class="mt-1 text-xs text-ink-soft">从项目声明和各自锁文件读取 · 只读</p>
          <p v-if="overview" class="compact-summary text-xs text-ink-soft">
            {{ workspaceProjects.length }} 个工作区项目 · {{ standaloneProjects.length }} 个独立项目
            ·
            {{ workspacePackageCount }} 个工作区依赖 · {{ catalogSize }} 个目录条目 · Catalog
            {{ coverage }}%
          </p>
        </div>
        <button type="button" class="btn-quiet" :disabled="loading" @click="refresh">
          <RefreshCw :size="15" :class="{ 'motion-safe:animate-spin': loading }" />刷新
        </button>
      </header>
      <p v-if="error" role="alert" class="rounded-2xl bg-ochre/10 p-3 text-sm text-ochre">
        {{ error }} <button class="underline" type="button" @click="refresh">重试</button>
      </p>
      <p v-if="loading && !overview" role="status" class="p-4 text-sm text-ink-soft">
        正在读取依赖…
      </p>
      <template v-if="overview">
        <section
          class="hero grid shrink-0 items-center gap-4 rounded-[1.6rem] p-4 @min-[530px]/deps:grid-cols-[auto_1fr]"
        >
          <div
            class="relative grid size-28 shrink-0 place-items-center"
            :aria-label="'Catalog 引用率 ' + coverage + '%'"
          >
            <svg
              viewBox="0 0 100 100"
              class="absolute inset-0 size-full -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="currentColor"
                stroke-width="9"
                class="text-accent/15"
              />
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke="currentColor"
                stroke-width="9"
                stroke-linecap="round"
                stroke-dasharray="263.9"
                :stroke-dashoffset="263.9 * (1 - coverage / 100)"
                class="text-accent"
              />
            </svg>
            <div class="text-center">
              <strong class="block text-2xl font-semibold tabular-nums text-ink"
                >{{ coverage }}%</strong
              >
              <span class="text-[10px] text-ink-soft">引用率</span>
            </div>
          </div>
          <div class="hero-stats grid grid-cols-2 gap-2 @min-[760px]/deps:grid-cols-4">
            <div
              v-for="stat in [
                { label: '工作区项目', value: workspaceProjects.length },
                { label: '独立项目', value: standaloneProjects.length },
                { label: '工作区依赖包', value: workspacePackageCount },
                { label: 'Catalog 条目', value: catalogSize },
                { label: '工作区直接声明', value: workspaceUses.length - catalogCount },
              ]"
              :key="stat.label"
              class="stat-card rounded-2xl bg-surface/75 px-3 py-2.5"
            >
              <strong class="block text-xl font-semibold tabular-nums text-ink">{{
                stat.value
              }}</strong>
              <span class="text-[11px] text-ink-soft">{{ stat.label }}</span>
            </div>
          </div>
        </section>
        <p v-if="!overview.lockAvailable" class="flex items-center gap-2 text-xs text-ochre">
          <CircleAlert :size="15" />根 bun.lock 尚不可用，锁定版本暂不显示。
        </p>
        <div class="workspace-layout min-h-0 flex-1">
          <section
            class="project-panel rounded-[1.4rem] border border-line/60 bg-surface p-3 @min-[640px]/deps:p-4"
          >
            <div class="panel-heading mb-3 flex shrink-0 items-center gap-2">
              <Folder :size="17" class="text-accent" />
              <h2 class="font-semibold text-ink">项目范围</h2>
            </div>
            <section class="panel-scroll" aria-label="项目范围列表" @scroll.passive="onPanelScroll">
              <div class="mb-3 flex flex-wrap gap-2">
                <button
                  v-for="option in [
                    { id: 'all' as const, label: '全部范围' },
                    { id: 'workspace' as const, label: '工作区' },
                    { id: 'standalone' as const, label: '独立项目' },
                  ]"
                  :key="option.id"
                  type="button"
                  class="chip"
                  :class="{ selected: scopeFilter === option.id && !project }"
                  :aria-pressed="scopeFilter === option.id && !project"
                  @click="selectScope(option.id)"
                >
                  {{ option.label }}
                </button>
              </div>
              <p v-if="visibleWorkspace.length" class="mb-2 text-xs font-medium text-ink-soft">
                工作区 · 根 bun.lock
              </p>
              <div v-if="visibleWorkspace.length" class="project-list mb-3 flex flex-wrap gap-2">
                <button
                  v-for="p in visibleWorkspace"
                  :key="p.path"
                  type="button"
                  class="chip"
                  :class="{ selected: project === p.path }"
                  :aria-pressed="project === p.path"
                  :title="p.path"
                  @click="selectProject(p.path)"
                >
                  {{ p.name }}
                  <span class="tabular-nums opacity-65">{{ directCount(p.dependencies) }}</span>
                </button>
              </div>
              <p v-if="visibleStandalone.length" class="mb-2 text-xs font-medium text-ink-soft">
                独立项目 · 各自锁文件
              </p>
              <div class="project-list flex flex-wrap gap-2">
                <button
                  v-for="p in visibleStandalone"
                  :key="p.path"
                  type="button"
                  class="chip"
                  :class="{ selected: project === p.path }"
                  :aria-pressed="project === p.path"
                  :title="p.path"
                  @click="selectProject(p.path)"
                >
                  {{ p.name }}
                  <span class="tabular-nums opacity-65">{{ directCount(p.dependencies) }}</span>
                </button>
              </div>
            </section>
          </section>
          <section
            class="directory-panel min-w-0 rounded-[1.4rem] border border-line/60 bg-surface p-3 @min-[640px]/deps:p-4"
          >
            <div
              class="panel-heading mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2"
            >
              <div class="flex items-center gap-2">
                <Layers3 :size="18" class="text-accent" />
                <h2 class="font-semibold text-ink">依赖目录</h2>
                <span class="text-xs text-ink-soft">{{ filtered.length }} 项</span>
              </div>
              <select
                :value="language"
                aria-label="筛选依赖语言"
                class="rounded-lg border border-line bg-paper px-2 py-1 text-xs text-ink"
                @change="onLanguageChange"
              >
                <option v-for="option in languageOptions" :key="option.id" :value="option.id">
                  {{ option.label }}
                </option>
              </select>
            </div>
            <label
              class="mb-3 flex shrink-0 items-center gap-2 rounded-xl bg-paper px-3 py-2 text-ink-soft focus-within:ring-1 focus-within:ring-accent"
            >
              <Search :size="16" />
              <input
                v-model="query"
                type="search"
                aria-label="搜索依赖"
                placeholder="搜索包名、版本或项目"
                class="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none"
              >
            </label>
            <div class="directory-filters mb-3 flex shrink-0 gap-1 rounded-xl bg-paper p-1">
              <button
                v-for="option in [
                  { id: 'all' as const, label: '全部' },
                  { id: 'catalog' as const, label: 'Catalog 引用' },
                  { id: 'literal' as const, label: '直接写版本' },
                ]"
                :key="option.id"
                type="button"
                class="flex-1 rounded-lg px-2 py-1.5 text-xs"
                :class="
                  mode === option.id
                    ? 'bg-surface font-semibold text-accent shadow-sm'
                    : 'text-ink-soft'
                "
                :aria-pressed="mode === option.id"
                @click="mode = option.id"
              >
                {{ option.label }}
              </button>
            </div>
            <section
              ref="directoryScroll"
              class="panel-scroll"
              aria-label="依赖目录列表"
              @scroll.passive="onPanelScroll"
            >
              <p v-if="!filtered.length" class="py-6 text-center text-sm text-ink-soft">
                没有匹配的依赖
              </p>
              <p v-if="missingGraphs.length" class="mb-3 text-xs text-ink-soft">
                {{ missingGraphs.length }} 个项目缺少可读取的锁文件，传递依赖无法完整展示。
              </p>
              <details
                v-for="category in [
                  { id: 'direct', label: '直接声明', groups: directGroups },
                  { id: 'transitive', label: '传递依赖', groups: transitiveGroups },
                ]"
                v-show="category.groups.length"
                :key="category.id"
                :open="category.id === 'direct' || transitiveOpen"
                class="dependency-category"
                @toggle="category.id === 'transitive' && onCategoryToggle($event)"
              >
                <summary class="mb-2 cursor-pointer text-sm font-semibold text-ink">
                  {{ category.label }} · {{ category.groups.length }}
                </summary>
                <div v-if="category.id === 'direct' || transitiveOpen" class="directory-cards">
                  <div
                    v-for="group in category.groups"
                    :key="group.id"
                    class="dependency-card"
                    :class="{ 'is-selected': activeGroup?.id === group.id }"
                  >
                    <button
                      type="button"
                      class="flex w-full items-center gap-2 py-2.5 text-left"
                      :aria-pressed="activeGroup?.id === group.id"
                      @click="selectGroup(group.id)"
                    >
                      <span
                        class="grid size-8 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent"
                      >
                        <Package :size="16" />
                      </span>
                      <span class="min-w-0 flex-1">
                        <strong class="block break-all text-[13px] font-semibold text-ink">{{
                          group.name
                        }}</strong>
                        <span class="block text-[11px] text-ink-soft">
                          {{ languageLabels[group.language] }} · {{ group.rows.length }}
                          {{ category.id === "direct" ? "处声明" : "处锁定" }}
                          · {{ group.versions.join(" / ") }}
                        </span>
                      </span>
                      <span
                        v-if="group.unresolved || group.versions.length > 1"
                        class="text-[11px] text-ochre"
                      >
                        {{
                          group.unresolved
                            ? "待解析"
                            : category.id === "direct"
                              ? "声明不同"
                              : "版本不同"
                        }}
                      </span>
                      <Link2
                        v-else-if="group.catalog"
                        :size="15"
                        class="text-accent"
                        aria-label="Catalog 引用"
                      />
                      <ChevronDown :size="16" class="shrink-0 text-ink-soft -rotate-90" />
                    </button>
                  </div>
                </div>
              </details>
            </section>
          </section>
          <aside class="detail-panel rounded-[1.4rem] border border-line/60 bg-surface p-4">
            <h2 class="panel-heading mb-3 shrink-0 font-semibold text-ink">依赖详情</h2>
            <section
              ref="detailScroll"
              class="panel-scroll"
              aria-label="依赖详情内容"
              @scroll.passive="onPanelScroll"
            >
              <template v-if="activeGroup">
                <h3 class="mb-3 break-all text-lg font-semibold text-accent">
                  {{ activeGroup.name }}
                </h3>
                <DependencyDetails
                  :rows="activeGroup.rows"
                  :locked="activeGroup.locked"
                  :instruction="detailInstruction"
                />
              </template>
              <p v-else class="text-sm text-ink-soft">选择依赖查看详情</p>
            </section>
          </aside>
        </div>
        <section
          class="agent-footer flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-[1.4rem] border border-line/60 bg-surface p-3"
        >
          <div class="flex items-center gap-2">
            <Boxes :size="20" class="text-accent" />
            <div>
              <h2 class="font-semibold text-ink">交给 Agent 处理</h2>
              <p class="text-xs text-ink-soft">复制当前项目范围和选中的依赖，粘贴到对话中。</p>
            </div>
          </div>
          <CopyInstruction
            label="复制依赖管理指令"
            :instruction="instruction"
            :include-desktop-endpoint="false"
          />
        </section>
      </template>
    </div>
  </main>
</template>

<style scoped>
.dependency-page {
  container: deps / size;
}
.page-content {
  width: 100%;
  max-width: 1920px;
  overflow: hidden;
}
.workspace-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 0.8fr) minmax(0, 1.3fr) minmax(0, 1fr);
  gap: 0.75rem;
  min-width: 0;
}
.project-panel,
.directory-panel,
.detail-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.panel-scroll {
  --scroll-thumb: color-mix(in srgb, var(--color-ink-soft) 15%, transparent);
  flex: 1;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: var(--scroll-thumb) transparent;
  transition: scrollbar-color 200ms ease;
}
.panel-scroll:focus-within,
.panel-scroll.is-scrolling {
  --scroll-thumb: color-mix(in srgb, var(--color-ink-soft) 48%, transparent);
}
@media (hover: hover) {
  .panel-scroll:hover {
    --scroll-thumb: color-mix(in srgb, var(--color-ink-soft) 36%, transparent);
  }
  .panel-scroll.is-scrolling:hover {
    --scroll-thumb: color-mix(in srgb, var(--color-ink-soft) 48%, transparent);
  }
}
@supports not (scrollbar-color: auto) {
  .panel-scroll::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }
  .panel-scroll::-webkit-scrollbar-track {
    background: transparent;
  }
  .panel-scroll::-webkit-scrollbar-thumb {
    background: var(--scroll-thumb);
    border-radius: 999px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .panel-scroll {
    transition: none;
  }
}
@media (forced-colors: active) {
  .panel-scroll,
  .panel-scroll:hover,
  .panel-scroll:focus-within,
  .panel-scroll.is-scrolling {
    scrollbar-color: auto;
    scrollbar-width: auto;
  }
  .panel-scroll::-webkit-scrollbar-thumb {
    background: CanvasText;
  }
}
.panel-scroll:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: -2px;
}
.directory-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
  gap: 0.5rem;
  align-items: start;
}
.dependency-card {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--color-line);
  border-radius: 1rem;
  padding: 0 0.65rem;
}
.dependency-card > button {
  min-height: 4rem;
}
.dependency-card.is-selected {
  border-color: var(--color-accent);
  background: var(--color-accent-soft);
}
.agent-footer {
  max-height: 30%;
  overflow-y: auto;
}
.compact-summary {
  display: none;
}
@container deps (min-width: 760px) {
  .workspace-layout {
    grid-template-columns: 14rem minmax(0, 1fr);
    grid-template-rows: minmax(0, 1.25fr) minmax(0, 1fr);
  }
  .project-panel {
    grid-row: 1 / 3;
  }
  .directory-panel,
  .detail-panel {
    grid-column: 2;
  }
  .project-list {
    flex-direction: column;
    align-items: stretch;
  }
  .project-list .chip {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.25rem;
    text-align: left;
    overflow-wrap: anywhere;
  }
  .hero > div:nth-child(2) {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}
@container deps (min-width: 1300px) {
  .workspace-layout {
    grid-template-columns: 15rem minmax(0, 1fr) 20rem;
    grid-template-rows: minmax(0, 1fr);
  }
  .project-panel {
    grid-row: 1;
  }
  .detail-panel {
    grid-column: 3;
  }
}
@container deps (max-width: 529px) {
  .directory-cards {
    grid-template-columns: minmax(0, 1fr);
  }
  .hero > div:first-child {
    width: 5rem;
    height: 5rem;
    justify-self: center;
  }
}
@container deps (max-width: 759px) {
  .hero {
    display: none;
  }
  .page-header > div > p:not(.compact-summary) {
    display: none;
  }
  .page-header .compact-summary {
    display: block;
    margin-top: 0.25rem;
  }
}
@container deps (max-height: 600px) {
  .page-content {
    gap: 0.5rem;
    padding: 0.5rem;
  }
  .page-header > div > p {
    display: none;
  }
  .page-header .compact-summary {
    display: block;
  }
  .hero {
    display: none;
  }
  .workspace-layout {
    gap: 0.5rem;
  }
  .project-panel,
  .directory-panel,
  .detail-panel {
    padding: 0.65rem;
  }
  .panel-heading,
  .directory-filters {
    margin-bottom: 0.35rem;
  }
}
.hero {
  background: linear-gradient(
    125deg,
    color-mix(in srgb, var(--color-accent) 13%, var(--color-surface)),
    var(--color-surface)
  );
  border: 1px solid color-mix(in srgb, var(--color-accent) 19%, var(--color-line));
}
.chip {
  border: 1px solid var(--color-line);
  border-radius: 9999px;
  padding: 0.35rem 0.7rem;
  color: var(--color-ink-soft);
  font-size: 0.75rem;
}
.chip:hover,
.chip.selected {
  background: var(--color-accent-soft);
  color: var(--color-accent);
  border-color: var(--color-accent);
}
</style>
