<script setup lang="ts">
import { ArrowUpRight, Folder, RefreshCw, Search } from "@lucide/vue";
import type { Registry } from "@shared/registry";
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { errorMessage } from "@/api";
import { loadRegistry } from "@/apiRegistry";
import CopyInstruction from "@/components/project/CopyInstruction.vue";
import { useServices } from "@/components/services/api";
import SearchSelect from "@/components/ui/SearchSelect.vue";

const route = useRoute(),
  router = useRouter();
const catalog = ref<Registry>();
const loading = ref(false),
  error = ref(""),
  query = ref("");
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
const current = computed(() =>
  route.query.project
    ? entries.value.find((e) => e.dir === route.query.project)
    : groups.value[0]?.items[0],
);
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
const prompt = computed(() => {
  const e = current.value;
  const id = JSON.stringify(e?.dir);
  const home = servicesData.value.repositoryRoot;
  const at = home ? "请在 " + home + " 目录" : "请先读取当前工作目录（pwd）下的工作台目录";
  return {
    edit:
      at +
      "核对项目 " +
      id +
      " 的登记资料，先询问我要调整的字段和新值，确认后仅更新该项目并核验，保留其余项目及待办。",
    state:
      at +
      (e?.state === "archived" ? "恢复" : "逻辑归档") +
      "项目 " +
      id +
      "，仅变更登记状态，不删除或移动任何源文件。核验并报告变更。",
    todo:
      "请先询问我希望添加或完成的待办，" +
      at +
      "核对项目 " +
      id +
      " 当前待办后按我的说明更新，保留其余记录。",
  };
});
function pick(dir: string) {
  void router.push({ path: "/registry", query: { project: dir } });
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
  <div class="@container flex h-full min-h-0 min-w-0 flex-col overflow-auto">
    <header
      class="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-3"
    >
      <div class="mr-auto">
        <h1 class="text-xl font-semibold">项目管理</h1>
        <p v-if="catalog" class="mt-1 text-xs text-ink-soft">
          {{ entries.length }} 个项目 · {{ pending }} 项待办 ·
          {{ catalog.candidates.length }} 个可登记目录
        </p>
      </div>
      <button
        type="button"
        title="刷新项目"
        aria-label="刷新项目"
        class="btn-quiet"
        :disabled="loading"
        @click="refresh"
      >
        <RefreshCw :size="15" :class="{ 'motion-safe:animate-spin': loading }" />
      </button>
      <CopyInstruction
        label="复制新建指令"
        :instruction="
          (servicesData.repositoryRoot
            ? '请在 ' + servicesData.repositoryRoot + ' 目录'
            : '请先读取当前工作目录（pwd）下的工作台目录') +
          '新建并登记一个项目。先向我确认名称、用途和所在分组，检查目录是否重复，仅建立约定的基础目录与说明文件，登记后核验结果。'
        "
      />
    </header>
    <div v-if="error" role="alert" class="p-4 text-ochre">{{ error }}</div>
    <p v-if="loading && !catalog" class="p-4 text-ink-soft">正在读取项目清单…</p>
    <div
      v-if="catalog"
      class="grid min-h-[25rem] flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(10rem,36%)_minmax(0,1fr)] @min-[760px]:grid-cols-[minmax(300px,33%)_minmax(0,1fr)] @min-[760px]:grid-rows-1"
    >
      <aside class="flex min-h-0 flex-col border-r border-b border-line bg-surface/75">
        <div class="flex shrink-0 items-center gap-2 border-b border-line p-3">
          <label class="flex min-w-0 flex-1 items-center gap-1.5"
            ><Search :size="15" class="shrink-0 text-ink-soft" />
            <input
              v-model="query"
              type="search"
              aria-label="筛选项目"
              placeholder="项目、路径或待办"
              class="min-w-0 flex-1 bg-transparent text-[13px]"
            ></label
          >
          <SearchSelect
            v-model="filter"
            class="max-w-[48%]"
            aria-label="管理筛选"
            :options="filters"
          />
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto">
          <section v-for="g in groups" :key="g.name">
            <h2 class="sticky top-0 bg-paper px-4 py-1.5 text-xs font-medium text-ink-soft">
              {{ g.name }} · {{ g.items.length }}
            </h2>
            <button
              v-for="e in g.items"
              :key="e.dir"
              type="button"
              :aria-pressed="current?.dir === e.dir"
              class="block w-full border-b border-line/70 px-4 py-2 text-left hover:bg-accent-soft/70"
              :class="{ 'bg-accent-soft text-accent': current?.dir === e.dir }"
              @click="pick(e.dir)"
            >
              <span class="flex items-center gap-2"
                ><strong class="truncate text-[13px] font-medium">{{ e.name }}</strong
                ><span v-if="e.todos.length" class="shrink-0 text-xs text-ochre"
                  >{{ e.todos.length }}
                  待办</span
                ><small class="ml-auto shrink-0 text-ink-soft"
                  >{{ states[e.state] }}
                  · P{{ e.priority }}</small
                ></span
              >
              <code class="block truncate text-[11px] text-ink-soft">{{ e.dir }}</code>
            </button>
          </section>
          <p v-if="!groups.length" class="p-4 text-sm text-ink-soft">没有匹配的项目</p>
        </div>
      </aside>
      <div class="min-h-0 overflow-y-auto p-4 @min-[850px]:p-6">
        <article v-if="current" :key="current.dir" class="space-y-5">
          <header class="flex items-center gap-3">
            <span
              class="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent"
              ><Folder :size="20" /></span
            >
            <div class="min-w-0">
              <h2 class="break-all text-lg font-semibold">{{ current.name }}</h2>
              <code class="block break-all text-xs text-ink-soft">{{ current.dir }}</code>
            </div>
          </header>
          <nav class="flex flex-wrap gap-2" aria-label="项目关联应用">
            <RouterLink
              v-for="(label, path) in links"
              :key="path"
              class="btn-quiet"
              :to="{ path: '/' + path, query: { project: current.dir } }"
              >{{ label }}<ArrowUpRight :size="13" /></RouterLink
            >
          </nav>
          <dl
            class="grid grid-cols-2 gap-3 border-y border-line py-4 text-sm @min-[1000px]:grid-cols-3"
          >
            <div v-for="(v, k) in attributes" :key="k">
              <dt class="text-xs text-ink-soft">{{ k }}</dt>
              <dd class="mt-1 break-all">{{ v }}</dd>
            </div>
            <div class="col-span-full">
              <dt class="text-xs text-ink-soft">项目介绍</dt>
              <dd class="mt-1 whitespace-pre-wrap break-words">
                {{ current.description || "暂无介绍" }}
              </dd>
            </div>
          </dl>
          <section>
            <h3 class="mb-2 font-semibold">待办 · {{ current.todos.length }}</h3>
            <ul class="list-inside list-disc space-y-1">
              <li v-for="(item, index) in current.todos" :key="item + index" class="break-all">
                {{ item }}
              </li>
            </ul>
            <p v-if="!current.todos.length" class="text-sm text-ink-soft">暂无待办</p>
          </section>
          <section class="rounded-xl border border-line bg-surface p-4">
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
        <p v-else class="text-sm text-ink-soft">
          {{
            route.query.project ? "项目未登记或已移出清单，请选择其他项目。" : "请从目录选择项目。"
          }}
        </p>
        <section v-if="catalog.candidates.length" class="mt-6 space-y-2">
          <h3 class="font-semibold">可登记目录</h3>
          <div
            v-for="dir in catalog.candidates"
            :key="dir"
            class="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2"
          >
            <code class="break-all text-xs">{{ dir }}</code>
            <CopyInstruction
              label="复制登记指令"
              :instruction="
                (servicesData.repositoryRoot
                  ? '请检查 ' + servicesData.repositoryRoot + ' 目录已有目录 '
                  : '请先读取当前工作目录（pwd）下的工作台目录，检查已有目录 ') +
                JSON.stringify(dir) +
                '，确认资料后将其登记到项目清单，不移动文件或执行启动脚本。'
              "
            />
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
