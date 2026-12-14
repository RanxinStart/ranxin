<script setup lang="ts">
import { useElementSize, useStorage } from "@vueuse/core";
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { errorMessage, fetchMap } from "@/api";
import {
  architectureDelta,
  type Change,
  type Delta,
  type History,
  historyOf,
  patchOf,
  type Selection,
} from "@/apiWorkspace";
import SideBySide from "@/components/git/SideBySide.vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import type { MapNode } from "@/types/map";
import { canonicalPath } from "../../../../scripts/layout.mjs";

const root = ref<HTMLElement>();
const { width } = useElementSize(root);
const split = useStorage("ranxin:v5:git:split", false);
const historyOpen = ref(false);
const tree = useStorage("ranxin:v5:git:tree", true);
const loadedAt = ref("");
const delta = ref<Delta>(),
  deltaError = ref("");

const route = useRoute(),
  router = useRouter();
const nodes = ref<MapNode[]>([]),
  data = ref<History>(),
  filter = ref(""),
  base = ref(""),
  head = ref(""),
  project = ref("");
const error = ref(""),
  previewError = ref(""),
  loading = ref(false),
  current = ref<Change>(),
  patch = ref<{ lines: string[]; truncated: boolean }>();
type Tip = { id: string; label: string; parents: string[] };
const area = ref("all");
const selection = ref<Selection & { area: string }>({ area: "all" });
const tips = computed(() => {
  const rows = (data.value as (History & { tips?: Tip[] }) | undefined)?.tips ?? [];
  const lanes: string[] = [];
  const nodes = rows.map((row, index) => {
    let lane = lanes.indexOf(row.id);
    if (lane < 0) lane = lanes.length;
    lanes.splice(lane, 1);
    lanes.splice(lane, 0, ...row.parents.filter((p) => !lanes.includes(p)));
    return { ...row, x: 9 + lane * 12, y: index * 36 + 18 };
  });
  const links = nodes.flatMap((node) =>
    node.parents.flatMap((p) => {
      const parent = nodes.find((n) => n.id === p);
      if (!parent) return [];
      const middle = (node.y + parent.y) / 2;
      return [
        {
          key: node.id + p,
          d: `M${node.x},${node.y} C${node.x},${middle} ${parent.x},${middle} ${parent.x},${parent.y}`,
        },
      ];
    }),
  );
  return { nodes, links, width: Math.max(20, ...nodes.map((n) => n.x + 10)) };
});
const revisions = computed(() =>
  [
    ...new Set(
      [
        "HEAD",
        ...(data.value?.branches ?? []),
        ...(data.value?.commits.map((c) => c.id) ?? []),
        base.value,
        head.value,
      ].filter(Boolean),
    ),
  ].map((value) => ({ value, label: value })),
);
const projects = nodes;
const files = computed(
  () =>
    data.value?.files.filter((f) =>
      (f.path + " " + (f.oldPath ?? "")).toLowerCase().includes(filter.value.toLowerCase()),
    ) ?? [],
);
const groups = computed(() => {
  const grouped = new Map<string, Change[]>();
  for (const f of files.value) {
    const dir = tree.value ? f.path.slice(0, f.path.lastIndexOf("/") + 1) || "根目录" : "";
    const bucket = grouped.get(dir) ?? [];
    bucket.push(f);
    grouped.set(dir, bucket);
  }
  return [...grouped.entries()];
});
const totals = computed(() =>
  files.value.reduce(
    (sum, f) => {
      sum.added += f.added ?? 0;
      sum.removed += f.removed ?? 0;
      if (f.binary || f.added === undefined) sum.unknown++;
      return sum;
    },
    { added: 0, removed: 0, unknown: 0 },
  ),
);
let sequence = 0,
  preview = 0;
async function show(f: Change) {
  const id = ++preview;
  current.value = f;
  patch.value = undefined;
  previewError.value = "";
  try {
    const result = await patchOf(selection.value, f.path);
    if (id === preview) patch.value = result;
  } catch (e) {
    if (id === preview) previewError.value = errorMessage(e);
  }
}
async function load() {
  const id = ++sequence;
  delta.value = undefined;
  deltaError.value = "";
  preview++;
  loading.value = true;
  error.value = "";
  current.value = undefined;
  patch.value = undefined;
  filter.value = "";
  previewError.value = "";
  base.value = String(route.query.base ?? "");
  head.value = String(route.query.head ?? "");
  project.value = canonicalPath(String(route.query.project ?? ""));
  area.value = base.value ? "all" : String(route.query.area ?? "all");
  selection.value = {
    base: base.value,
    head: head.value,
    project: project.value,
    area: area.value,
  };
  try {
    const result = await historyOf(selection.value);
    if (id === sequence) {
      data.value = result;
      loadedAt.value = new Date().toLocaleTimeString("zh-CN", { hour12: false });
      if (!result.local)
        void architectureDelta(result.revisions[0]!, result.revisions[1]!)
          .then((d) => {
            if (id === sequence) delta.value = d;
          })
          .catch((e) => {
            if (id === sequence) deltaError.value = errorMessage(e);
          });
      const first =
        files.value.find((f) => f.path === route.query.file) ??
        files.value.find((f) => !f.binary && !f.path.includes(".env"));
      if (first) void show(first);
    }
  } catch (e) {
    if (id === sequence) {
      error.value = errorMessage(e);
      data.value = undefined;
    }
  } finally {
    if (id === sequence) loading.value = false;
  }
}
function compare(a = "", b = "", scope = "all") {
  const query = {
    base: a || undefined,
    head: a ? b || "HEAD" : undefined,
    project: project.value || undefined,
    area: a || scope === "all" ? undefined : scope,
  };
  void router.push({ path: "/git", query }).then((failure) => {
    if (failure) void load();
  });
}
function label(s: string) {
  if (s === "??") return "未跟踪";
  if (s.includes("U") || s === "AA" || s === "DD") return "冲突";
  return s.includes("R") ? "重命名" : s.includes("D") ? "删除" : s.includes("A") ? "新增" : "修改";
}
watch(() => route.fullPath, load, { immediate: true });
watch(filter, () => {
  if (loading.value) return;
  if (current.value && files.value.includes(current.value)) return;
  if (files.value[0]) void show(files.value[0]);
  else {
    preview++;
    current.value = undefined;
    patch.value = undefined;
    previewError.value = "";
  }
});
onMounted(async () => {
  try {
    nodes.value = (await fetchMap()).nodes;
  } catch (e) {
    error.value = errorMessage(e);
  }
});
</script>
<template>
  <div
    ref="root"
    class="flex h-full w-full min-w-0 flex-col gap-3 overflow-auto p-3 [container-type:size] lg:p-4"
  >
    <header class="flex flex-wrap items-center gap-3">
      <h1 class="mr-auto text-[22px] font-semibold">Git 变更</h1>

      <span class="text-xs text-ink-soft">只读 · {{ loadedAt || "同步中" }}</span>
      <button
        v-if="width < 1100"
        type="button"
        class="btn-quiet"
        @click="historyOpen = !historyOpen"
      >
        {{ historyOpen ? "隐藏历史" : "分支与历史" }}
      </button>
      <RouterLink
        class="btn-quiet"
        :to="{ path: '/jobs', query: { project: project || undefined } }"
        >工程检查 ↗</RouterLink
      >

      <button
        type="button"
        class="rounded-lg border border-line bg-surface px-3 py-2"
        @click="compare()"
      >
        本地改动
      </button>

      <RouterLink
        :to="{ path: '/map', query: { ...route.query } }"
        class="rounded-lg bg-accent px-3 py-2 text-surface"
        >在地图中查看 ↗</RouterLink
      >
    </header>
    <div class="flex flex-wrap items-center gap-2">
      <SearchSelect
        v-model="project"
        aria-label="按项目筛选"
        class="w-44 max-w-full"
        :options="[
          { value: '', label: '全部项目' },
          ...projects.map((p) => ({ value: p.dir, label: p.name })),
        ]"
        @change="compare(base, head, area)"
      />
      <SearchSelect
        v-if="data?.local"
        v-model="area"
        aria-label="本地变更范围"
        class="w-48 max-w-full"
        :options="[
          { value: 'all', label: '全部本地改动' },
          { value: 'index', label: '已暂存 · 相对 HEAD' },
          { value: 'worktree', label: '未暂存 · 相对暂存区' },
        ]"
        @change="compare('', '', area)"
      />
      <SearchSelect
        v-model="base"
        aria-label="比较起点"
        class="w-44 max-w-full"
        placeholder="起点分支或提交"
        :options="revisions"
      />
      <span class="text-ink-soft">→</span>
      <SearchSelect
        v-model="head"
        aria-label="比较终点"
        class="w-44 max-w-full"
        placeholder="终点 · HEAD"
        :options="revisions"
      />
      <button type="button" class="btn" :disabled="!base" @click="compare(base, head)">对比</button>
      <button type="button" class="btn-quiet" @click="load">刷新</button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <details v-if="delta" class="panel max-h-60 shrink-0 overflow-auto p-3">
      <summary class="cursor-pointer">
        仓库架构变化 · 新增 {{ delta.added.length }} · 移除 {{ delta.removed.length }}
      </summary>
      <p v-for="row in delta.added" :key="'+' + row" class="font-mono text-xs text-emerald-600">
        + {{ row }}
      </p>
      <p v-for="row in delta.removed" :key="'-' + row" class="font-mono text-xs text-red-500">
        − {{ row }}
      </p>
      <p v-for="row in delta.limits" :key="row" class="text-xs text-ink-soft">{{ row }}</p>
    </details>
    <p v-if="deltaError" class="text-ochre">架构对比不可用 · {{ deltaError }}</p>
    <p v-if="loading">读取中…</p>
    <div
      v-else-if="data"
      class="grid min-h-[420px] flex-1 gap-3"
      :class="
        width >= 1100
          ? 'grid-cols-[minmax(205px,17%)_minmax(235px,22%)_minmax(0,1fr)]'
          : width >= 740 && !historyOpen
            ? 'grid-cols-[245px_minmax(0,1fr)]'
            : 'grid-cols-1 auto-rows-max'
      "
    >
      <aside
        v-if="historyOpen || width >= 1100"
        class="panel overflow-auto p-4"
        :class="{ 'max-h-72': width < 1100 }"
      >
        <details class="mb-4" open>
          <summary class="cursor-pointer font-semibold">分支关系</summary>
          <div v-if="tips.nodes.length" class="my-2 flex max-h-64 gap-2 overflow-auto">
            <svg
              :width="tips.width"
              :height="tips.nodes.length * 36"
              class="shrink-0 text-accent"
              aria-hidden="true"
            >
              <path
                v-for="link in tips.links"
                :key="link.key"
                :d="link.d"
                stroke="currentColor"
                stroke-width="1.5"
                fill="none"
              />
              <circle
                v-for="n in tips.nodes"
                :key="n.id"
                :cx="n.x"
                :cy="n.y"
                r="4"
                fill="currentColor"
              />
            </svg>
            <div class="min-w-0 flex-1">
              <button
                v-for="n in tips.nodes"
                :key="n.id"
                type="button"
                class="block h-9 w-full truncate text-left text-xs hover:text-accent"
                :title="n.label + ' · 点击设为起点'"
                @click="base = n.id"
              >
                {{ n.label || "共同祖先 / 根提交" }}
                <span class="block font-mono text-ink-soft">{{ n.id.slice(0, 7) }}</span>
              </button>
            </div>
          </div>
          <pre v-else class="overflow-auto py-3 text-xs">{{data.graph}}</pre>
          <p class="text-xs text-ink-soft">全仓分支 · 省略中间提交 · 点击设为起点</p>
        </details>
        <h2 class="font-semibold">提交历史 · {{ data.commits.length }}</h2>
        <p class="text-xs text-ink-soft">{{ selection.project || "全仓" }} · 最近 60 条</p>
        <div v-for="c in data.commits" :key="c.id" class="mt-4 border-l border-line pl-3">
          <small class="font-mono text-ink-soft">{{ c.date }} · {{ c.id.slice(0, 7) }}</small>
          <p class="my-1 break-all text-xs">{{ c.title }}</p>
          <button type="button" class="mr-3 text-xs text-accent" @click="base = c.id">
            设为起点
          </button><button type="button" class="text-xs text-accent" @click="head = c.id">
            设为终点
          </button>
        </div>
      </aside>
      <section
        class="panel min-w-0 overflow-auto"
        :class="{ 'max-h-64': width < 740 || (historyOpen && width < 1100) }"
      >
        <div class="sticky top-0 bg-surface p-3">
          <div class="flex items-center gap-2">
            <input
              v-model="filter"
              class="field min-w-0"
              type="search"
              placeholder="筛选文件"
              aria-label="筛选文件"
            >
            <button type="button" class="shrink-0 text-xs text-accent" @click="tree = !tree">
              {{ tree ? "平铺" : "按目录" }}
            </button>
          </div>
          <p class="mt-2 text-xs text-ink-soft">
            {{ files.length }} 个文件 ·
            {{
              data.local
                ? area === "index"
                  ? "已暂存"
                  : area === "worktree"
                    ? "未暂存"
                    : "工作区及暂存区"
                : data.revisions.map((r) => r.slice(0, 7)).join(" → ")
            }}
          </p>
          <p class="mt-1 font-mono text-xs">
            <span class="text-emerald-600">+{{ totals.added }}</span>
            <span class="text-red-500"> −{{ totals.removed }}</span>
            <span v-if="totals.unknown" class="text-ink-soft">
              · {{ totals.unknown }} 项未计行数</span
            >
          </p>
        </div>
        <template v-for="[ dir, changes ] in groups" :key="dir">
          <details open>
            <summary
              v-if="dir"
              class="cursor-pointer break-all bg-paper px-3 py-2 font-mono text-xs"
            >
              {{ dir }} · {{ changes.length }}
            </summary>
            <summary v-else class="hidden">文件</summary>
            <button
              v-for="f in changes"
              :title="f.path"
              :key="f.path + f.status"
              type="button"
              class="block w-full border-t border-line p-3 text-left text-xs hover:bg-paper"
              :class="current === f ? 'bg-accent-soft' : ''"
              @click="show(f)"
            >
              <span class="float-right font-mono" v-if="f.added !== undefined && !f.binary"
                ><span class="text-emerald-600">+{{ f.added }}</span>
                <span class="text-red-500">−{{ f.removed }}</span></span
              >
              <strong>{{ label(f.status) }}</strong>
              <span v-if="data.local && f.status !== '??'" class="text-ink-soft"
                >{{ f.status[0] !== " " ? "已暂存 " : "" }}
                {{ f.status[1] !== " " ? "未暂存" : "" }}</span
              >
              <span class="mt-1 block break-all font-mono"
                >{{ f.oldPath ? f.oldPath + " → " : "" }}
                {{ dir ? f.path.split("/").pop() : f.path }}</span
              >
            </button>
          </details></template
        >
      </section>
      <section
        class="panel flex min-w-0 flex-col overflow-hidden"
        :class="{
          'min-h-72 max-h-[max(300px,65cqh)]': width < 740 || (historyOpen && width < 1100),
        }"
      >
        <h2 class="flex items-center gap-2 break-all border-b border-line p-4 font-mono text-xs">
          {{ current?.path || "没有匹配的变更" }}
          <button
            v-if="width >= 1100 && patch"
            type="button"
            class="ml-auto shrink-0 font-sans text-accent"
            @click="split = !split"
          >
            {{ split ? "行内显示" : "并排显示" }}
          </button>
        </h2>
        <p v-if="current?.binary" class="p-4 text-ink-soft">二进制文件不提供文本差异。</p>
        <template v-else-if="split && width >= 1100 && patch"
          ><SideBySide :lines="patch.lines" />
          <p v-if="patch.truncated" class="p-3 text-xs">仅预览前 1200 行</p></template
        >
        <p v-else-if="previewError" class="p-4 text-ochre">{{ previewError }}</p>
        <div v-else-if="patch" class="overflow-auto py-2 font-mono text-xs leading-6">
          <div class="min-w-max">
            <div
              v-for="(line, i) in patch.lines"
              :key="i"
              class="whitespace-pre px-3"
              :class="
                line.startsWith('+')
                  ? 'bg-emerald-500/10'
                  : line.startsWith('-')
                    ? 'bg-red-500/10'
                    : line.startsWith('@@')
                      ? 'bg-accent-soft text-accent'
                      : ''
              "
            >
              {{ line || " " }}
            </div>
          </div>
          <p v-if="patch.truncated" class="p-3">仅预览前 1200 行</p>
          <p v-if="patch.lines.length === 1 && !patch.lines[0]" class="p-3">相对 HEAD 无净变化</p>
        </div>
      </section>
    </div>
  </div>
</template>
