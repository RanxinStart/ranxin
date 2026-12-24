<script setup lang="ts">
import { ArrowLeft, ArrowUpRight, Folder, Layers3, RefreshCw, Search } from "@lucide/vue";
import type { Registry } from "@shared/registry";
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { errorMessage } from "@/api";
import { loadRegistry } from "@/apiRegistry";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import CopyInstruction from "@/components/project/CopyInstruction.vue";
import DependencyOverview from "@/components/project/DependencyOverview.vue";
import { managementRequest, useServices } from "@/components/services/api";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { renderPrompt } from "@/lib/promptTemplates";

const route = useRoute(),
  router = useRouter();
const catalog = ref<Registry>();
const loading = ref(false),
  error = ref(""),
  query = ref("");
const dependenciesOpen = ref(route.query.dependencies === "1");
const filter = ref(route.query.filter === "todos" ? "todos" : "");
const states = { active: "维护中", paused: "已暂停", archived: "已归档" };
const links = { map: "地图", git: "变更", jobs: "任务", services: "服务" };
const entries = computed(() => catalog.value?.entries ?? []);
const pending = computed(() =>
  entries.value.reduce((n, e) => n + (e.state === "archived" ? 0 : e.todos.length), 0),
);
const filters = computed(() =>
  [
    { value: "", label: "全部项目" },
    { value: "todos", label: "有待办" },
    ...Object.entries(states).map(([value, label]) => ({ value, label })),
    ...new Set(entries.value.map((e) => e.category)),
  ].map((item) => (typeof item === "string" ? { value: "category:" + item, label: item } : item)),
);
const groups = computed(() => {
  const map = new Map<string, Registry["entries"]>();
  for (const e of entries.value) {
    const f = filter.value;
    if (
      f &&
      !(f === "todos"
        ? e.todos.length && e.state !== "archived"
        : f === e.state || f === "category:" + e.category)
    )
      continue;
    if (
      ![e.name, e.dir, e.category, ...e.todos]
        .join(" ")
        .toLowerCase()
        .includes(query.value.trim().toLowerCase())
    )
      continue;
    if (!map.has(e.category)) map.set(e.category, []);
    map.get(e.category)?.push(e);
  }
  return Array.from(map, ([name, items]) => ({ name, items }));
});
const showDetail = ref(Boolean(route.query.project));
const candidatesOpen = ref(false);
const current = computed(() =>
  route.query.project
    ? groups.value.flatMap((group) => group.items).find((e) => e.dir === route.query.project)
    : groups.value[0]?.items[0],
);
watch(
  () => route.query.project,
  (path) => {
    candidatesOpen.value = false;
    showDetail.value = Boolean(path);
  },
);
watch(
  () => route.query.dependencies,
  (value) => {
    dependenciesOpen.value = value === "1";
  },
);
function closeDependencies() {
  dependenciesOpen.value = false;
  if (route.query.dependencies) {
    const { dependencies: _dependencies, ...query } = route.query;
    void router.replace({ query });
  }
}
function showList() {
  candidatesOpen.value = false;
  showDetail.value = false;
}
const attributes = computed(() => {
  const e = current.value;
  return e
    ? {
        分类: e.category,
        状态: states[e.state],
        优先级: "P" + e.priority,
        主域名: e.domain || "未设置",
        部署标记: e.deployable ? "支持部署" : "未开启",
      }
    : {};
});
const { data: servicesData } = useServices();
const request = (action: string) => managementRequest(action, servicesData.value.repositoryRoot);
const prompt = computed(() => {
  const item = current.value;
  if (!item) return { edit: "", state: "", todo: "" };
  const id = JSON.stringify(item.dir);
  return {
    edit: request(renderPrompt("project-edit", { 项目目录: id })),
    state: request(
      item.state === "archived"
        ? renderPrompt("project-restore", { 项目目录: id })
        : renderPrompt("project-archive", { 项目目录: id }),
    ),
    todo: request(renderPrompt("project-todo", { 项目目录: id })),
  };
});
function pick(dir: string) {
  candidatesOpen.value = false;
  showDetail.value = true;
  void router.push({
    path: "/registry",
    query: { project: dir, filter: filter.value === "todos" ? "todos" : undefined },
  });
}
async function refresh() {
  if (loading.value) return;
  loading.value = true;
  try {
    catalog.value = await loadRegistry();
    error.value = "";
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}
onMounted(refresh);
</script>
<template>
  <AppWorkspace label="项目管理" :scroll="false">
    <template #toolbar>
      <template v-if="!dependenciesOpen">
        <label
          class="flex h-8 min-w-0 flex-[1_1_10rem] items-center gap-1.5 rounded-lg border border-line bg-surface px-2 focus-within:border-accent"
        >
          <Search :size="15" class="shrink-0 text-ink-soft" />
          <input
            v-model="query"
            type="search"
            aria-label="筛选项目"
            placeholder="项目、路径或待办"
            class="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
            @focus="showList"
          >
        </label>
        <SearchSelect
          v-model="filter"
          size="compact"
          class="max-w-36"
          aria-label="管理筛选"
          :options="filters"
          @change="showList"
        />
        <button
          type="button"
          title="刷新项目"
          aria-label="刷新项目"
          class="ml-auto grid size-8 shrink-0 place-items-center rounded-md hover:bg-accent-soft hover:text-accent"
          :disabled="loading"
          @click="refresh"
        >
          <RefreshCw :size="15" :class="{ 'motion-safe:animate-spin': loading }" />
        </button>
        <CopyInstruction
          label="复制新建指令"
          :instruction="request(renderPrompt('project-create'))"
        />
        <button type="button" class="btn-quiet" @click="dependenciesOpen = true">
          <Layers3 :size="16" aria-hidden="true" />依赖总览
        </button>
      </template>
      <button v-else type="button" class="btn-quiet" @click="closeDependencies">
        <ArrowLeft :size="16" aria-hidden="true" />返回项目管理
      </button>
    </template>
    <DependencyOverview v-if="dependenciesOpen" />
    <div v-else class="flex h-full min-h-0 flex-col">
      <div
        v-if="error"
        role="alert"
        class="max-h-[40%] shrink-0 overflow-auto border-b border-line px-3 py-2 text-xs text-ochre [overflow-wrap:anywhere]"
      >
        {{ error }}
        <button
          type="button"
          class="text-accent hover:underline"
          :disabled="loading"
          @click="refresh"
        >
          重试
        </button>
      </div>
      <p v-if="loading && !catalog" role="status" class="p-4 text-sm text-ink-soft">
        正在读取项目清单…
      </p>
      <div
        v-if="catalog"
        class="grid min-h-0 flex-1 grid-cols-1 grid-rows-1 @min-[680px]/app:grid-cols-[clamp(15rem,32%,24rem)_minmax(0,1fr)]"
      >
        <aside
          aria-label="项目列表"
          class="min-w-0 overflow-y-auto overscroll-contain bg-paper/50 @min-[680px]/app:block @min-[680px]/app:border-r @min-[680px]/app:border-line"
          :class="{ hidden: showDetail }"
        >
          <section v-for="g in groups" :key="g.name">
            <h2
              class="sticky top-0 truncate bg-paper px-3 py-1.5 text-xs font-medium text-ink-soft"
            >
              {{ g.name }} · {{ g.items.length }}
            </h2>
            <button
              v-for="e in g.items"
              :key="e.dir"
              type="button"
              :aria-pressed="!candidatesOpen && current?.dir === e.dir"
              class="block w-full border-b border-line/70 px-3 py-2 text-left hover:bg-accent-soft/70"
              :class="{ 'bg-accent-soft text-accent': !candidatesOpen && current?.dir === e.dir }"
              @click="pick(e.dir)"
            >
              <span class="flex items-center gap-2">
                <strong class="truncate text-[13px] font-medium" :title="e.name">{{
                  e.name
                }}</strong>
                <span v-if="e.todos.length" class="shrink-0 text-xs text-ochre"
                  >{{ e.todos.length }}
                  待办</span
                >
                <small class="ml-auto shrink-0 text-ink-soft"
                  >{{ states[e.state] }}
                  · P{{ e.priority }}</small
                >
              </span>
              <code class="block truncate text-[11px] text-ink-soft" :title="e.dir">{{
                e.dir
              }}</code>
            </button>
          </section>
          <p v-if="!groups.length" class="p-4 text-sm text-ink-soft">
            {{ entries.length ? "没有匹配的项目" : "暂无登记项目" }}
          </p>
        </aside>
        <section
          :key="candidatesOpen ? 'candidates' : current?.dir"
          aria-label="项目检查器"
          class="min-w-0 overflow-y-auto overscroll-contain text-[13px] @min-[680px]/app:block"
          :class="{ hidden: !showDetail }"
        >
          <button
            type="button"
            class="sticky top-0 flex w-full items-center gap-1 border-b border-line bg-surface px-3 py-2 text-xs text-accent @min-[680px]/app:hidden"
            @click="showList"
          >
            <ArrowLeft :size="14" />返回项目列表
          </button>
          <section v-if="candidatesOpen">
            <h2
              class="flex items-center justify-between border-b border-line px-4 py-3 font-semibold"
            >
              可登记目录 · {{ catalog.candidates.length }}
              <button
                type="button"
                class="hidden text-xs font-normal text-accent hover:underline @min-[680px]/app:block"
                @click="showList"
              >
                返回项目资料
              </button>
            </h2>
            <p v-if="!catalog.candidates.length" class="p-4 text-ink-soft">暂无可登记目录</p>
            <div
              v-for="dir in catalog.candidates"
              :key="dir"
              class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2"
            >
              <code class="break-all text-xs">{{ dir }}</code>
              <CopyInstruction
                label="复制登记指令"
                :instruction="
                  request(renderPrompt('project-register', { 项目目录: JSON.stringify(dir) }))
                "
              />
            </div>
          </section>
          <article v-else-if="current">
            <header class="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
              <Folder :size="22" class="shrink-0 fill-accent-soft text-accent" />
              <div class="min-w-0 flex-[1_1_10rem]">
                <h2 class="break-all text-sm font-semibold">{{ current.name }}</h2>
                <code class="block break-all text-xs text-ink-soft">{{ current.dir }}</code>
              </div>
              <nav class="flex flex-wrap gap-1" aria-label="项目关联应用">
                <RouterLink
                  v-for="(label, path) in links"
                  :key="path"
                  class="flex items-center gap-1 rounded-md px-1.5 py-1.5 text-xs text-accent hover:bg-accent-soft"
                  :to="{ path: '/' + path, query: { project: current.dir } }"
                >
                  {{ label }}<ArrowUpRight :size="12" />
                </RouterLink>
              </nav>
            </header>
            <dl
              class="grid grid-cols-1 gap-x-6 gap-y-2 border-b border-line px-4 py-3 @min-[420px]/app:grid-cols-2 @min-[1150px]/app:grid-cols-3"
            >
              <div v-for="(v, k) in attributes" :key="k" class="flex items-baseline gap-3">
                <dt class="w-14 shrink-0 text-xs text-ink-soft">{{ k }}</dt>
                <dd class="break-all">{{ v }}</dd>
              </div>
              <div class="col-span-full flex items-baseline gap-3">
                <dt class="w-14 shrink-0 text-xs text-ink-soft">项目介绍</dt>
                <dd class="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {{ current.description || "暂无介绍" }}
                </dd>
              </div>
            </dl>
            <section class="border-b border-line px-4 py-3">
              <h3 class="mb-2 font-semibold">待办 · {{ current.todos.length }}</h3>
              <ul class="list-disc space-y-1 pl-4 marker:text-accent">
                <li v-for="(item, index) in current.todos" :key="item + index" class="break-all">
                  {{ item }}
                </li>
              </ul>
              <p v-if="!current.todos.length" class="text-xs text-ink-soft">暂无待办</p>
            </section>
            <section class="px-4 py-3">
              <h3 class="font-semibold">复制 AI 指令</h3>
              <p class="my-2 text-xs leading-5 text-ink-soft">
                此处只读。复制后请粘贴到 AI 对话中，工作台不会发送消息或修改文件。
              </p>
              <div class="flex flex-wrap gap-2">
                <CopyInstruction label="编辑资料" :instruction="prompt.edit" />
                <CopyInstruction label="更新待办" :instruction="prompt.todo" />
                <CopyInstruction
                  :label="current.state === 'archived' ? '恢复项目' : '归档项目'"
                  :instruction="prompt.state"
                />
              </div>
            </section>
          </article>
          <p v-else class="p-4 text-sm text-ink-soft">
            {{
              route.query.project && !entries.some((e) => e.dir === route.query.project)
                ? "项目未登记或已移出清单，请选择其他项目。"
                : "请从目录选择项目。"
            }}
          </p>
        </section>
      </div>
    </div>
    <template v-if="!dependenciesOpen" #status>
      <span v-if="catalog">{{ entries.length }} 个项目 · {{ pending }} 项待办</span>
      <button
        v-if="catalog"
        type="button"
        class="ml-auto text-accent hover:underline"
        :aria-pressed="candidatesOpen"
        @click="
          candidatesOpen = !candidatesOpen;
          showDetail = candidatesOpen;
        "
      >
        {{ catalog.candidates.length }} 个可登记目录
      </button>
    </template>
  </AppWorkspace>
</template>
