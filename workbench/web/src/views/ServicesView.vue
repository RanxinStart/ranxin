<script setup lang="ts">
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleDot,
  Copy,
  Folder,
  Info,
  LoaderCircle,
  RefreshCw,
  RotateCw,
  Search,
  Square,
  Terminal,
  X,
} from "@lucide/vue";
import { useClipboard, useElementSize, useStorage } from "@vueuse/core";
import { computed, inject, nextTick, type Ref, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { errorMessage } from "@/api";
import {
  active,
  fault,
  kinds,
  labels,
  message,
  type Service,
  status,
  useServices,
} from "@/components/services/api";
import SearchSelect from "@/components/ui/SearchSelect.vue";

const { data, last, offline, refresh, perform } = useServices();
const project = inject<Ref<string>>("v5Project", ref(""));
const route = useRoute();
const root = ref<HTMLElement>(),
  inspector = ref<HTMLElement>();
const { width, height } = useElementSize(root);
const { copy } = useClipboard();
const search = ref(""),
  filter = ref("all"),
  external = ref(false),
  selected = ref(""),
  detail = ref(false);
const error = ref(""),
  sending = ref(false),
  note = ref(""),
  draft = ref(""),
  eventsOpen = ref(false);
watch(search, () => {
  detail.value = false;
});
const density = useStorage("ranxin:v5:services:density", "44");
const openEmpty = ref(false),
  closed = ref(new Set<string>());
const confirm = ref<{ action: string; rows: Service[] }>();
let focusSource: HTMLElement | null = null;
const owner = (s: Service) => s.project || s.externalId || s.dir;
const managed = computed(() => data.value.services.filter(active));
const others = computed(
  () => new Set(data.value.services.filter((s) => !s.project).map(owner)).size,
);
const mine = computed(() => data.value.projects.find((p) => p.dir === project.value));
const projectNames = computed(() => new Map(data.value.projects.map((p) => [p.dir, p.name])));
const groupName = (s: Service) =>
  s.project ? (projectNames.value.get(s.project) ?? s.project) : (s.externalName ?? s.name);
const scope = computed(() =>
  data.value.services.filter((s) =>
    external.value ? !s.project : s.project && (!project.value || s.project === project.value),
  ),
);
const totals = computed(() => [
  { id: "all", label: "全部", count: scope.value.length },
  { id: "running", label: "运行中", count: scope.value.filter(active).length },
  { id: "issues", label: "需处理", count: scope.value.filter(fault).length },
  {
    id: "idle",
    label: "未启动",
    count: scope.value.filter((s) => s.state === "idle" && s.kind !== "watch").length,
  },
  { id: "watch", label: "监测", count: scope.value.filter((s) => s.kind === "watch").length },
]);
const match = (...fields: (string | number)[]) =>
  fields.join(" ").toLowerCase().includes(search.value.trim().toLowerCase());
const rows = computed(() =>
  scope.value.filter((s) => {
    if (!match(s.name, s.path, s.port, groupName(s), kinds[s.kind], s.project)) return false;
    switch (filter.value) {
      case "issues":
        return fault(s);
      case "running":
        return active(s);
      case "idle":
        return s.kind !== "watch" && s.state === "idle";
      case "watch":
        return s.kind === "watch";
      default:
        return true;
    }
  }),
);
const groups = computed(() => {
  const map = new Map<string, Service[]>();
  for (const row of rows.value) {
    const key = owner(row);
    const values = map.get(key) ?? [];
    values.push(row);
    map.set(key, values);
  }
  return Array.from(map, ([key, items]) => ({
    key,
    items,
    name: items[0] ? groupName(items[0]) : key,
  }));
});
const empty = computed(() => {
  const ids = new Set(data.value.services.map((s) => s.project));
  return data.value.projects.filter(
    (p) =>
      !ids.has(p.dir) &&
      (!project.value || project.value === p.dir) &&
      match(p.name, p.dir, p.path),
  );
});
const current = computed(() => rows.value.find((s) => s.dir === selected.value) ?? rows.value[0]);
const events = computed(() =>
  data.value.events.filter((e) => current.value && e.id === current.value.dir),
);
const icon = {
  missing: AlertTriangle,
  occupied: CircleDot,
  failed: AlertTriangle,
  lost: AlertTriangle,
  idle: Circle,
  running: CheckCircle2,
  starting: LoaderCircle,
  stopping: LoaderCircle,
  watch: Activity,
  silent: Circle,
};
function reset() {
  filter.value = "all";
  search.value = "";
  detail.value = false;
  selected.value = "";
  note.value = "";
  draft.value = "";
  error.value = "";
  confirm.value = undefined;
}
watch(
  project,
  () => {
    reset();
    external.value = false;
  },
  { flush: "sync" },
);
let deepLink = "";
watch(
  [() => route.query.service, () => route.query.filter, last],
  ([id, category, loaded]) => {
    if (!loaded || route.path !== "/services") return;
    const key = JSON.stringify([id, category]);
    if (key === deepLink) return;
    deepLink = key;
    if (category === "issues") {
      project.value = "";
      filter.value = "issues";
      external.value =
        !data.value.services.some((s) => s.project && fault(s)) &&
        data.value.services.some((s) => !s.project && fault(s));
    }
    if (typeof id !== "string") return;
    const row = data.value.services.find((s) => s.dir === id);
    if (!row) {
      error.value = "找不到对应服务，请检查登记";
      return;
    }
    if (project.value && project.value !== row.project) project.value = "";
    reset();
    external.value = !row.project;
    selected.value = id;
    detail.value = true;
    closed.value.delete(owner(row));
    nextTick(() =>
      root.value?.querySelector("[data-selected=true]")?.scrollIntoView({ block: "nearest" }),
    );
  },
  { immediate: true },
);
function show(s: Service) {
  selected.value = s.dir;
  detail.value = true;
  focusSource = document.activeElement as HTMLElement;
  if (width.value < 1120) nextTick(() => inspector.value?.focus());
}
function dismiss() {
  detail.value = false;
  nextTick(() => focusSource?.focus());
}
function toggle(id: string) {
  if (closed.value.has(id)) closed.value.delete(id);
  else closed.value.add(id);
}
async function requestAI(mode: "add" | "remove", id = "", s?: Service) {
  const scope = external.value
    ? "外部项目" + (s?.externalId ? "分组 " + s.externalId : "（仅限我在对话中指定的目录）")
    : id
      ? "仓内项目 " + id
      : "我在对话中指定的 Ranxin 仓内项目";
  const task =
    mode === "remove" && s
      ? "仅移除服务登记 ID " +
        s.dir +
        "（端口 " +
        s.port +
        "），保留项目和文件。如仍在运行，请先告知我。"
      : "为" +
        scope +
        "登记一项服务。先核对目录、入口、端口及归属，缺少信息时询问我；不要自动启动。";
  draft.value =
    "请按 Ranxin 仓库 workbench/AI-MANAGEMENT.md，先查询现有项目和服务，再" +
    task +
    "完成后复查并告知结果。";
  note.value = "未发送，请复制给 AI。";
  try {
    if (!navigator.clipboard?.writeText) throw new Error("clipboard");
    await copy(draft.value);
    note.value = "已复制 AI 请求，尚未发送。请粘贴到 AI 对话。";
  } catch {
    note.value = "复制失败，请手动复制下方请求。尚未发送。";
  }
  root.value?.scrollTo({ top: 0 });
}
function ask(action: string, items: Service[]) {
  confirm.value = { action, rows: [...items] };
  nextTick(() => root.value?.querySelector<HTMLElement>("[data-cancel]")?.focus());
}
async function run(action: string, row?: Service) {
  if (sending.value) return;
  sending.value = true;
  error.value = "";
  try {
    await perform(
      action === "stopAll"
        ? { action, instances: confirm.value?.rows.map((s) => s.instance) }
        : { action, id: row?.dir, instance: row?.instance },
    );
  } catch (e) {
    error.value = errorMessage(e);
    await refresh();
  } finally {
    confirm.value = undefined;
    sending.value = false;
  }
}
function changeTab(value: boolean) {
  reset();
  external.value = value;
}
</script>
<template>
  <div ref="root" class="@container h-full w-full min-w-0 overflow-auto bg-paper">
    <div class="space-y-3 p-3 @3xl:p-4 @6xl:p-5">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-3">
          <h1 class="text-[22px] font-semibold tracking-tight">本地服务</h1>
          <button
            v-if="project && !external"
            type="button"
            class="flex max-w-60 items-center gap-2 rounded-md bg-accent-soft px-2 py-1 text-xs text-accent"
            title="清除项目范围"
            @click="project = ''"
          >
            <span class="truncate">{{ mine?.name ?? project }}</span><X :size="14" />
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 text-xs text-ink-soft"
            title="立即刷新，每 4 秒自动同步"
            @click="refresh()"
          >
            <RefreshCw :size="13" />{{ offline ? "刷新失败" : last || "同步中" }}
          </button>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="btn-quiet"
            :disabled="!managed.length || sending || !!offline"
            @click="ask('stopAll', managed)"
          >
            <Square :size="13" />全部停止
          </button>
          <button
            type="button"
            class="btn"
            :disabled="sending || !!offline"
            @click="requestAI('add', external ? '' : project)"
          >
            <Copy :size="16" />复制 AI 登记请求
          </button>
        </div>
      </header>
      <div class="flex items-center gap-6 border-b border-line">
        <button
          v-for="tab in [false, true]"
          :key="String(tab)"
          type="button"
          :aria-pressed="external === tab"
          class="-mb-px flex items-center gap-2 border-b-2 pb-3 text-sm font-medium"
          :class="
            external === tab ? 'border-accent text-accent' : 'border-transparent text-ink-soft'
          "
          @click="changeTab(tab)"
        >
          {{ tab ? "其他项目" : "我的项目"
          }}<span class="rounded-md bg-paper-deep px-1.5 text-xs tabular-nums">{{
            tab ? others : data.projects.length
          }}</span>
        </button>
      </div>
      <div
        v-if="error || offline"
        class="flex items-center gap-2 rounded-lg border border-ochre/30 p-3 text-sm text-ochre"
        role="alert"
      >
        <AlertTriangle :size="16" />{{ offline ? offline + " · 当前显示上次状态 " + last : error
        }}<button
          type="button"
          class="ml-auto"
          @click="
            error = '';
            refresh();
          "
        >
          刷新
        </button>
      </div>
      <section
        v-if="confirm"
        class="rounded-lg border border-ochre/40 bg-surface p-4"
        aria-label="操作确认"
        @keydown.esc="confirm = undefined"
      >
        <h2 class="font-semibold">停止所有分组的托管服务？</h2>
        <ul class="my-2 max-h-40 overflow-auto text-sm text-ink-soft">
          <li v-for="row in confirm.rows" :key="row.dir">
            {{ row.project ? "我的项目" : "其他项目" }} / {{ groupName(row) }} · {{ row.name }} ·
            {{ row.port }}
          </li>
        </ul>
        <div class="flex gap-2">
          <button
            type="button"
            data-cancel
            class="btn-quiet"
            :disabled="sending"
            @click="confirm = undefined"
          >
            取消
          </button><button
            type="button"
            class="btn-quiet text-ochre"
            :disabled="sending"
            @click="run(confirm.action, confirm.rows[0])"
          >
            确认停止
          </button>
        </div>
      </section>
      <section v-if="note" role="status" class="rounded-lg bg-accent-soft p-3 text-sm text-accent">
        <div class="flex items-center justify-between gap-3">
          <strong>{{ note }}</strong
          ><button type="button" aria-label="关闭提示" @click="note = ''"><X :size="16" /></button>
        </div>
        <p class="mt-1 select-all break-all text-xs leading-5 text-ink">{{ draft }}</p>
      </section>
      <div class="flex flex-wrap items-center gap-3">
        <div class="flex flex-wrap items-center gap-1">
          <button
            v-for="item in totals"
            type="button"
            :key="item.id"
            :aria-pressed="filter === item.id"
            class="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[13px]"
            :class="
              filter === item.id
                ? 'bg-accent-soft font-semibold text-accent'
                : 'text-ink-soft hover:bg-paper-deep'
            "
            @click="
              filter = item.id;
              detail = false;
            "
          >
            <span
              v-if="item.id === 'issues' || item.id === 'running'"
              class="size-1.5 rounded-full"
              :class="item.id === 'issues' ? 'bg-amber-500' : 'bg-emerald-500'"
            />{{ item.label }}<span class="font-mono text-xs tabular-nums">{{ item.count }}</span>
          </button>
        </div>
        <div class="flex w-full min-w-0 items-center gap-2 @4xl:ml-auto @4xl:w-auto">
          <label class="relative min-w-0 flex-1"
            ><Search :size="15" class="absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft" />
            <input
              v-model="search"
              class="field pl-9 @4xl:w-60"
              type="search"
              placeholder="搜索名称、目录、端口"
              aria-label="搜索服务"
            ></label
          >
          <SearchSelect
            v-model="density"
            aria-label="显示密度"
            class="w-24 shrink-0"
            :options="[
              { value: '36', label: '紧凑' },
              { value: '44', label: '标准' },
              { value: '56', label: '舒适' },
            ]"
          />
        </div>
      </div>
      <div class="flex items-start gap-4">
        <div
          class="min-w-0 flex-1 space-y-3"
          :class="{ hidden: detail && width < 1120 && current }"
        >
          <div class="overflow-hidden rounded-xl border border-line bg-surface">
            <div class="overflow-auto" :style="{ maxHeight: Math.max(310, height - 288) + 'px' }">
              <table
                class="w-full table-fixed text-left text-[13px]"
                :style="{ '--row': density + 'px' }"
              >
                <thead class="sticky top-0 z-10 bg-paper-deep text-xs text-ink-soft">
                  <tr>
                    <th class="px-3 py-2.5 @2xl:px-5">项目 / 服务</th>
                    <th class="hidden w-[15%] @2xl:table-cell">运行方式</th>
                    <th class="hidden w-[13%] @xl:table-cell">端口</th>
                    <th class="w-24 @2xl:w-[20%]">状态</th>
                    <th class="w-[70px] pr-3 text-right @2xl:w-[150px] @2xl:pr-5">操作</th>
                  </tr>
                </thead>
                <tbody v-for="g in groups" :key="g.key">
                  <tr v-if="g.items.length > 1" class="border-t border-line bg-paper/70">
                    <td colspan="5">
                      <button
                        type="button"
                        class="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium @2xl:px-5"
                        :aria-expanded="!closed.has(g.key)"
                        @click="toggle(g.key)"
                      >
                        <component
                          :is="closed.has(g.key) ? ChevronRight : ChevronDown"
                          :size="15"
                        />{{ g.name }} · {{ g.items.length }}
                      </button>
                    </td>
                  </tr>
                  <template v-if="g.items.length === 1 || !closed.has(g.key)">
                    <tr
                      v-for="s in g.items"
                      :key="s.dir"
                      :data-selected="s.dir === current?.dir"
                      class="h-[var(--row)] border-t border-line/70 transition-colors hover:bg-paper data-[selected=true]:bg-accent-soft/55"
                    >
                      <td class="pl-3 pr-1 @2xl:pl-5">
                        <button
                          type="button"
                          class="flex min-h-10 w-full items-center gap-2 text-left @2xl:min-h-8"
                          :title="s.path"
                          @click="show(s)"
                        >
                          <Folder
                            v-if="g.items.length === 1"
                            :size="16"
                            class="hidden shrink-0 text-ink-soft @lg:block"
                          />
                          <div class="min-w-0 flex-1" :class="{ 'pl-5': g.items.length > 1 }">
                            <div class="truncate font-medium">
                              {{ g.items.length === 1 && g.name !== s.name ? g.name + " / " : "" }}
                              {{ s.name }}
                            </div>
                            <div class="font-mono text-[11px] text-ink-soft @xl:hidden">
                              {{ kinds[s.kind] }} · :{{ s.port }}
                            </div>
                          </div>
                        </button>
                      </td>
                      <td class="hidden text-ink-soft @2xl:table-cell">{{ kinds[s.kind] }}</td>
                      <td class="hidden font-mono text-xs @xl:table-cell">
                        <a
                          v-if="s.state === 'running' && s.busy"
                          :href="'http://127.0.0.1:' + s.port"
                          target="_blank"
                          rel="noreferrer"
                          class="inline-flex items-center gap-1 text-accent"
                          >{{ s.port }}<ArrowUpRight :size="13" /></a
                        ><span v-else>{{ s.port }}</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          class="inline-flex items-center gap-1.5 text-xs"
                          :class="'tone-' + status(s)"
                          :title="message(s)"
                          @click="show(s)"
                        >
                          <component
                            :is="icon[status(s)]"
                            :size="14"
                            :class="{
                              'motion-safe:animate-spin':
                                s.state === 'starting' || s.state === 'stopping',
                            }"
                          />{{ labels[status(s)] }}
                        </button>
                      </td>
                      <td class="pr-2 @2xl:pr-4">
                        <div class="flex items-center justify-end gap-1">
                          <button
                            v-if="s.state === 'running'"
                            type="button"
                            class="hidden rounded p-1.5 text-ink-soft hover:bg-paper-deep @2xl:block"
                            title="重启"
                            :aria-label="'重启 ' + s.name"
                            :disabled="sending || !!offline"
                            @click="run('restart', s)"
                          >
                            <RotateCw :size="14" />
                          </button>
                          <button
                            v-if="
                              s.kind === 'watch' || s.state === 'missing' || s.state === 'occupied'
                            "
                            type="button"
                            class="action"
                            @click="show(s)"
                          >
                            查看
                          </button>
                          <button
                            v-else
                            type="button"
                            class="action"
                            :class="active(s) ? 'text-ochre' : 'text-accent'"
                            :disabled="sending || !!offline || s.state === 'stopping'"
                            @click="run(active(s) ? 'stop' : 'start', s)"
                          >
                            {{ active(s) ? "停止" : s.state === "failed" ? "重试" : "启动" }}
                          </button>
                          <button
                            type="button"
                            class="hidden rounded p-1 text-ink-soft hover:bg-paper-deep @2xl:block"
                            :aria-label="'查看 ' + s.name + ' 详情'"
                            @click="show(s)"
                          >
                            <ChevronRight :size="15" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  </template>
                </tbody>
              </table>
              <div
                v-if="!rows.length"
                class="space-y-2 px-4 py-10 text-center text-sm text-ink-soft"
              >
                <p>
                  {{
                    !last
                      ? "正在获取服务…"
                      : !scope.length
                        ? external
                          ? "尚未登记外部服务"
                          : "当前项目没有已配置服务"
                        : "没有符合条件的服务"
                  }}
                </p>
                <button v-if="scope.length" type="button" class="text-accent" @click="reset()">
                  重置筛选
                </button>
                <button
                  v-else-if="last"
                  type="button"
                  class="text-accent"
                  @click="requestAI('add', external ? '' : project)"
                >
                  复制 AI 登记请求
                </button>
              </div>
            </div>
            <footer
              class="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-xs text-ink-soft"
            >
              <span>{{ groups.length }} 个项目 · {{ rows.length }} 项服务</span
              ><span>{{ external ? "外部服务由 AI 按请求登记" : "自动同步 Ranxin 项目" }}</span>
            </footer>
          </div>

          <section
            v-if="!external && empty.length && filter === 'all'"
            class="rounded-xl border border-line bg-surface px-4 py-3"
          >
            <button
              type="button"
              class="flex w-full items-center gap-2 text-sm text-ink-soft"
              :aria-expanded="openEmpty"
              @click="openEmpty = !openEmpty"
            >
              <component :is="openEmpty ? ChevronDown : ChevronRight" :size="15" />未配置服务的项目
              · {{ empty.length }}
            </button>
            <div v-if="openEmpty" class="mt-3 grid gap-2 @2xl:grid-cols-2 @6xl:grid-cols-3">
              <button
                v-for="p in empty"
                :key="p.dir"
                type="button"
                class="flex items-center justify-between gap-2 rounded-md bg-paper p-2.5 text-left text-xs"
                :title="p.dir"
                @click="requestAI('add', p.dir)"
                :aria-label="'复制 AI 登记请求 ' + p.name"
              >
                <span class="truncate">{{ p.name }}</span>
                <Copy class="shrink-0 text-accent" :size="14" />
              </button>
            </div>
          </section>
        </div>
        <aside
          v-if="current && (width >= 1120 || detail)"
          ref="inspector"
          class="min-w-0 flex-1 rounded-xl border border-line bg-surface p-5"
          :style="width >= 1120 ? { flex: '0 0 clamp(300px,23%,410px)' } : {}"
          tabindex="-1"
          aria-label="服务详情"
          @keydown.esc="dismiss"
        >
          <div class="mb-4 flex items-center justify-between text-xs text-ink-soft">
            <span class="inline-flex items-center gap-2"><Info :size="15" />服务详情</span
            ><button v-if="width < 1120" type="button" class="btn-quiet" @click="dismiss">
              <X :size="14" />返回列表
            </button>
          </div>
          <h2 class="break-words text-lg font-semibold">{{ current.name }}</h2>
          <span
            class="mt-1 inline-flex items-center gap-1.5 text-xs"
            :class="'tone-' + status(current)"
            ><component :is="icon[status(current)]" :size="14" />{{ labels[status(current)] }}</span
          >
          <p class="my-3 rounded-lg bg-paper px-3 py-2.5 text-xs leading-5 text-ink-soft">
            {{ message(current) }}
          </p>
          <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-[13px]">
            <dt>项目</dt>
            <dd class="break-all">{{ groupName(current) }}</dd>
            <dt>来源</dt>
            <dd>
              {{ current.project ? "Ranxin" : "其他项目" }} ·
              {{ current.manual ? "按需登记" : "自动配置" }}
            </dd>
            <dt>方式</dt>
            <dd>{{ kinds[current.kind] }}</dd>
            <dt>地址</dt>
            <dd class="break-all font-mono text-xs">
              <a
                v-if="current.state === 'running' && current.busy"
                class="text-accent"
                :href="'http://127.0.0.1:' + current.port"
                target="_blank"
                rel="noreferrer"
                >127.0.0.1:{{ current.port }}
                ↗</a
              ><span v-else>127.0.0.1:{{ current.port }}</span>
            </dd>
            <dt>目录</dt>
            <dd class="break-all font-mono text-xs leading-5">{{ current.path }}</dd>
          </dl>
          <div class="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
            <button
              v-if="current.state === 'running'"
              type="button"
              class="btn-quiet"
              :disabled="sending || !!offline"
              @click="run('restart', current)"
            >
              重启
            </button>
            <button
              v-if="!current.project || projectNames.has(current.project)"
              type="button"
              class="btn-quiet"
              @click="requestAI('add', current.project, current)"
            >
              <Copy :size="14" />复制同项目登记请求
            </button>
            <button
              v-if="current.manual && !active(current)"
              type="button"
              class="btn-quiet text-ochre"
              :disabled="sending || !!offline"
              @click="requestAI('remove', current.project, current)"
            >
              复制 AI 移除请求
            </button>
          </div>
          <div class="mt-5 text-xs text-ink-soft">最近事件</div>
          <p class="mt-2 text-xs">
            {{
              events[0]
                ? new Date(events[0].at).toLocaleTimeString() + " · " + events[0].message
                : "本次工作台暂无操作"
            }}
          </p>
        </aside>
      </div>
      <section class="rounded-xl border border-line bg-surface">
        <button
          type="button"
          class="flex w-full items-center gap-2 px-4 py-3 text-[13px]"
          :aria-expanded="eventsOpen"
          @click="eventsOpen = !eventsOpen"
        >
          <Terminal :size="16" />服务事件<span class="text-xs text-ink-soft">{{
            data.events.length
          }}</span><span class="ml-auto text-xs text-ink-soft">本次工作台 · 全部分组</span>
          <component :is="eventsOpen ? ChevronDown : ChevronRight" :size="15" />
        </button>
        <div v-if="eventsOpen" class="max-h-52 overflow-auto border-t border-line p-4 text-xs">
          <p v-if="!data.events.length" class="text-ink-soft">
            暂无事件。服务登记、启动、停止和异常退出会出现在这里。
          </p>
          <div
            v-for="(evt, index) in data.events"
            :key="evt.at + evt.id + index"
            class="flex flex-wrap gap-3 py-1.5"
          >
            <time class="font-mono text-ink-soft">{{ new Date(evt.at).toLocaleTimeString() }}</time
            ><strong>{{
              data.services.find((s) => s.dir === evt.id)?.name ?? "已移除服务"
            }}</strong>{{ evt.message }}
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
<style scoped>
@reference "../style.css";
dt,
.tone-idle,
.tone-silent {
  @apply text-ink-soft;
}
.tone-running,
.tone-watch {
  @apply text-emerald-700 dark:text-emerald-300;
}
.tone-failed,
.tone-lost {
  @apply text-red-700 dark:text-red-300;
}
.tone-missing {
  @apply text-ochre;
}
.tone-occupied {
  @apply text-purple-700 dark:text-purple-300;
}
.tone-starting,
.tone-stopping {
  @apply text-accent;
}
.action {
  @apply min-w-12 max-sm:min-h-10 rounded-md border border-line bg-surface p-1 text-xs hover:bg-paper;
}
button:disabled {
  @apply cursor-not-allowed opacity-45;
}
</style>
