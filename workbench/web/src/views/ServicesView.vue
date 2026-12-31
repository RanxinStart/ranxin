<script setup lang="ts">
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleDot,
  Copy,
  Folder,
  LoaderCircle,
  RefreshCw,
  RotateCw,
  Search,
  Square,
  Terminal,
  X,
} from "@lucide/vue";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { useElementSize } from "@vueuse/core";
import { computed, inject, markRaw, nextTick, type Ref, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { errorMessage } from "@/api";
import AppButton from "@/components/base/AppButton.vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import WorkbenchLink from "@/components/base/WorkbenchLink.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import {
  active,
  fault,
  kinds,
  labels,
  managedHere,
  managementRequest,
  message,
  monitoring,
  ports,
  probeSummary,
  type Service,
  serviceEditRequest,
  status,
  useServices,
  withDesktopEndpoint,
} from "@/components/services/api";
import OnlineMonitor from "@/components/services/OnlineMonitor.vue";
import ServiceEndpoints from "@/components/services/ServiceEndpoints.vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { useDesktopClipboard } from "@/composables/useDesktopClipboard";
import { useWindowCommands } from "@/composables/useWindowCommands";
import { useWindowView } from "@/composables/windowView";
import { usePreference } from "@/lib/desktopPreferences";
import { renderPrompt } from "@/lib/promptTemplates";
import ServiceConfirmDialog from "@/popup/service/ServiceConfirmDialog.vue";

const { data, last, offline, refresh, perform } = useServices();
const project = inject<Ref<string>>("v5Project", ref(""));
const route = useRoute();
const online = ref(false);
const onlineTarget = computed(() =>
  typeof route.query.online === "string" ? route.query.online : undefined,
);
watch(
  [onlineTarget, () => route.query.activity],
  ([target]) => {
    online.value = !!target;
  },
  { immediate: true },
);
const root = ref<HTMLElement>(),
  inspector = ref<HTMLElement>();
const { width } = useElementSize(root);
const { copy } = useDesktopClipboard();
const search = ref(""),
  filter = ref("all"),
  external = ref(false),
  selected = ref(""),
  detail = ref(false);
const split = computed(() => !external.value && width.value >= 810);
const error = ref(""),
  sending = ref(false),
  note = ref(""),
  draft = ref(""),
  eventsOpen = ref(false);
watch(
  search,
  () => {
    detail.value = false;
  },
  { flush: "sync" },
);
const density = usePreference("ranxin:v5:services:density", "44");
const openEmpty = ref(false),
  closed = ref(new Set<string>());
const view = useWindowView();
const requestWindow = useWindowCommands();
const asking = ref(false);
let focusSource: HTMLElement | null = null;
const owner = (s: Service) => s.project || s.externalId || s.dir;
const managed = computed(() => data.value.services.filter(managedHere));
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
    count: scope.value.filter((s) => s.state === "idle" && !monitoring(s)).length,
  },
  { id: "watch", label: "监测", count: scope.value.filter(monitoring).length },
]);
const match = (...fields: (string | number)[]) =>
  fields.join(" ").toLowerCase().includes(search.value.trim().toLowerCase());
const rows = computed(() =>
  scope.value.filter((s) => {
    if (
      !match(
        s.name,
        s.path,
        s.port,
        groupName(s),
        kinds[s.kind],
        s.project,
        ports(s),
        ...(s.probes ?? []).map((p) => p.url),
      )
    )
      return false;
    switch (filter.value) {
      case "issues":
        return fault(s);
      case "running":
        return active(s);
      case "idle":
        return !monitoring(s) && s.state === "idle";
      case "watch":
        return monitoring(s);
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
const missingDeepLink = ref("");
const current = computed(() =>
  missingDeepLink.value
    ? undefined
    : (rows.value.find((s) => s.dir === selected.value) ?? rows.value[0]),
);
const inspecting = computed(() => detail.value && !split.value && !!current.value);
watch(
  () => current.value?.dir,
  () => inspector.value?.scrollTo({ top: 0 }),
  { flush: "post" },
);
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
  healthy: CheckCircle2,
  unhealthy: AlertTriangle,
  partial: AlertTriangle,
};
function reset() {
  filter.value = "all";
  search.value = "";
  detail.value = false;
  selected.value = "";
  note.value = "";
  draft.value = "";
  error.value = "";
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
  [
    () => route.path,
    () => route.query.service,
    () => route.query.filter,
    () => route.query.activity,
    data,
    last,
  ],
  ([path, id, category, request, snapshot, loaded]) => {
    if (path !== "/services") {
      deepLink = "";
      missingDeepLink.value = "";
      return;
    }
    if (!loaded) return;
    const key = JSON.stringify([id, category, request]);
    if (key === deepLink) return;
    deepLink = "";
    const row =
      typeof id === "string" ? snapshot.services.find((item) => item.dir === id) : undefined;
    if (typeof id === "string" && !row) {
      if (missingDeepLink.value !== key) {
        reset();
        error.value = "尚未找到对应服务，刷新后会重试。";
      }
      missingDeepLink.value = key;
      return;
    }
    if (missingDeepLink.value) error.value = "";
    missingDeepLink.value = "";
    deepLink = key;
    if (category === "issues") {
      project.value = "";
      filter.value = "issues";
      external.value =
        !data.value.services.some((s) => s.project && fault(s)) &&
        data.value.services.some((s) => !s.project && fault(s));
    }
    if (!row) return;
    if (project.value && project.value !== row.project) project.value = "";
    reset();
    external.value = !row.project;
    selected.value = row.dir;
    detail.value = row.kind !== "lifecycle";
    if (row.kind === "lifecycle") show(row);
    else if (!split.value) nextTick(() => inspector.value?.focus());
    closed.value.delete(owner(row));
    nextTick(() =>
      root.value?.querySelector("[data-selected=true]")?.scrollIntoView({ block: "nearest" }),
    );
  },
  { immediate: true },
);
function serviceMenu(s: Service) {
  return [
    {
      id: "details",
      label: s.kind === "lifecycle" ? "打开服务管理" : "查看服务详情",
      icon: ChevronRight,
      select: () => show(s),
    },
    {
      id: "copy-path",
      label: "复制服务路径",
      icon: Copy,
      disabled: !s.path,
      select: () => {
        if (s.path) void copy(s.path);
      },
    },
  ];
}
function show(s: Service) {
  if (missingDeepLink.value) {
    deepLink = missingDeepLink.value;
    missingDeepLink.value = "";
    error.value = "";
  }
  if (s.kind === "lifecycle" && !s.project) {
    requestWindow({ type: "open", target: { name: "externalService", params: { id: s.dir } } });
    return;
  }
  selected.value = s.dir;
  detail.value = true;
  focusSource = document.activeElement as HTMLElement;
  if (!split.value) nextTick(() => inspector.value?.focus());
}
function dismiss() {
  detail.value = false;
  nextTick(() => focusSource?.focus());
}
function toggle(id: string) {
  if (closed.value.has(id)) closed.value.delete(id);
  else closed.value.add(id);
}
function requestRegistration(id = "") {
  const scope = id
    ? `项目 ${JSON.stringify(id)}`
    : external.value
      ? "指定的外部目录"
      : "指定的仓内项目";
  return copyRequest(renderPrompt("service-add", { 项目范围: scope }));
}
function requestRemoval(service: Service) {
  return copyRequest(
    renderPrompt("service-remove", { 服务目录: service.dir, 端口: String(service.port) }),
  );
}
async function copyRequest(task: string) {
  draft.value = withDesktopEndpoint(managementRequest(task, data.value.repositoryRoot));
  note.value = "未发送，请复制给 AI。";
  try {
    if (!(await copy(draft.value))) throw new Error("复制失败");
    note.value = "已复制，请粘贴到 AI 对话。";
  } catch {
    note.value = "复制失败，请手动复制下方请求。尚未发送。";
  }
}
async function ask(action: string, items: Service[], withBatch?: boolean) {
  if (asking.value || sending.value || offline.value || !items.length) return;
  asking.value = true;
  const title =
    action === "stopAll"
      ? "停止所有分组的工作台托管服务？"
      : action === "stop"
        ? "通过项目脚本停止整套服务？"
        : (action === "start" ? "启动" : "重启") +
          "整套服务" +
          (items[0]?.panel && !items[0].panel.batch
            ? ""
            : withBatch
              ? "（含跑批）"
              : "（不含跑批）") +
          "？";
  try {
    const approved = await useFunctionComponent({
      viewId: view ?? "default",
      component: markRaw(ServiceConfirmDialog),
      props: {
        title,
        description:
          action === "stopAll" ? "不会停止项目脚本管理的服务或仅监测的进程。" : undefined,
        lines: items.map(
          (row) =>
            (row.project ? "我的项目" : "其他项目") +
            " / " +
            groupName(row) +
            " · " +
            row.name +
            " · " +
            ports(row),
        ),
        confirmText:
          action === "start" ? "确认启动" : action === "restart" ? "确认重启" : "确认停止",
        tone: action === "stop" || action === "stopAll" ? "danger" : "neutral",
      },
    });
    if (approved !== true) return;
  } catch {
    return;
  } finally {
    asking.value = false;
  }
  await run(action, items[0], items, withBatch);
}
async function run(action: string, row?: Service, items: Service[] = [], withBatch?: boolean) {
  if (sending.value || offline.value || (row && monitoring(row))) return;
  sending.value = true;
  error.value = "";
  try {
    await perform(
      action === "stopAll"
        ? { action, instances: items.map((s) => s.instance) }
        : {
            action,
            id: row?.dir,
            instance: row?.instance,
            ...(row?.kind === "lifecycle" && action !== "stop"
              ? { withBatch: withBatch ?? row.withBatch ?? true }
              : {}),
          },
    );
  } catch (e) {
    error.value = errorMessage(e);
    await refresh();
  } finally {
    sending.value = false;
  }
}
function changeTab(value: boolean) {
  reset();
  external.value = value;
}
function serviceAddress(port: number | undefined) {
  return port ? "http://127.0.0.1:" + port : undefined;
}
</script>
<template>
  <div ref="root" class="h-full w-full min-w-0 bg-paper">
    <OnlineMonitor v-if="online" :target="onlineTarget" @back="online = false" />
    <AppWorkspace v-else label="本地服务" :scroll="false">
      <template #toolbar>
        <div class="segmented shrink-0">
          <AppButton
            variant="segment"
            size="sm"
            v-for="tab in [false, true]"
            :key="String(tab)"
            :aria-pressed="external === tab"
            class="flex items-center gap-1.5"
            @click="changeTab(tab)"
          >
            {{ tab ? "其他项目" : "我的项目"
            }}<span class="text-xs tabular-nums text-ink-soft">{{
              tab ? others : data.projects.length
            }}</span>
          </AppButton>
        </div>

        <AppButton variant="ghost" size="sm" @click="online = true">线上监控</AppButton>

        <button
          v-if="project && !external"
          type="button"
          class="flex max-w-60 items-center gap-2 rounded-md bg-accent-soft px-2 py-1 text-xs text-accent"
          title="清除项目范围"
          @click="project = ''"
        >
          <span class="truncate">{{ mine?.name ?? project }}</span><X :size="14" />
        </button>

        <div class="ml-auto flex flex-wrap items-center gap-1">
          <AppButton
            variant="danger"
            :disabled="!managed.length || sending || !!offline"
            title="仅停止工作台托管的进程，跳过独立监测与项目脚本"
            @click="ask('stopAll', managed)"
          >
            <Square :size="14" />全部停止
          </AppButton>
          <AppButton
            variant="primary"
            title="复制 AI 登记请求"
            :disabled="sending || !!offline || asking"
            @click="requestRegistration(external ? '' : project)"
          >
            <Copy :size="14" /><span class="hidden @min-[420px]/app:inline">复制 AI 登记请求</span
            ><span class="@min-[420px]/app:hidden">复制登记</span>
          </AppButton>
        </div>
      </template>
      <div class="flex h-full min-h-0 flex-col">
        <div
          v-if="error || offline || note"
          class="max-h-[35%] shrink-0 overflow-y-auto border-b border-line"
        >
          <div
            v-if="error || offline"
            class="flex items-center gap-2 break-all px-3 py-2 text-xs text-ochre"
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
          <section v-if="note" role="status" class="bg-accent-soft px-3 py-2 text-xs text-accent">
            <div class="flex items-center justify-between gap-3">
              <strong>{{ note }}</strong
              ><button type="button" aria-label="关闭提示" @click="note = ''">
                <X :size="16" />
              </button>
            </div>
            <p class="mt-1 select-all break-all text-xs leading-5 text-ink">{{ draft }}</p>
          </section>
        </div>
        <div class="flex min-h-0 flex-1">
          <section
            v-show="!inspecting"
            class="@container flex min-w-0 flex-1 flex-col bg-surface"
            aria-label="服务列表"
          >
            <div
              class="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line px-2 py-1.5"
            >
              <div class="flex min-w-0 grow basis-60 items-center gap-2 @4xl:order-last">
                <label class="relative min-w-0 flex-1"
                  ><Search
                    :size="15"
                    class="absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft"
                  />
                  <input
                    v-model="search"
                    class="field py-1.5 pl-9"
                    type="search"
                    placeholder="搜索名称、目录、端口"
                    aria-label="搜索服务"
                  ></label
                >
                <SearchSelect
                  v-model="density"
                  size="compact"
                  aria-label="显示密度"
                  class="w-24 shrink-0"
                  :options="[
                    { value: '36', label: '紧凑' },
                    { value: '44', label: '标准' },
                    { value: '56', label: '舒适' },
                  ]"
                />
              </div>
              <div class="flex max-w-full items-center gap-0.5 overflow-x-auto">
                <button
                  v-for="item in totals"
                  type="button"
                  :key="item.id"
                  :aria-pressed="filter === item.id"
                  class="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1.5 text-xs"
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
                  />{{ item.label
                  }}<span class="font-mono text-xs tabular-nums">{{ item.count }}</span>
                </button>
              </div>
            </div>
            <div class="min-h-0 flex-1 overflow-auto overscroll-contain">
              <table
                class="w-full table-fixed text-left text-[13px]"
                :style="{ '--row': density + 'px' }"
              >
                <thead class="sticky top-0 z-10 bg-paper text-xs text-ink-soft">
                  <tr>
                    <th class="px-3 py-2.5 @2xl:px-5">项目 / 服务</th>
                    <th class="hidden w-[15%] @2xl:table-cell">运行方式</th>
                    <th class="hidden w-[13%] @xl:table-cell">端口</th>
                    <th class="w-[84px] @2xl:w-[20%]">状态</th>
                    <th class="w-[70px] pr-3 text-right @2xl:w-[124px] @2xl:pr-5">操作</th>
                  </tr>
                </thead>
                <tbody v-for="g in groups" :key="g.key">
                  <tr v-if="g.items.length > 1" class="relative border-t border-line bg-paper/70">
                    <th colspan="3" scope="rowgroup">
                      <button
                        type="button"
                        class="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium after:absolute after:inset-0 @2xl:px-5"
                        :aria-expanded="!closed.has(g.key)"
                        @click="toggle(g.key)"
                      >
                        <component
                          :is="closed.has(g.key) ? ChevronRight : ChevronDown"
                          :size="15"
                        /><span class="truncate">{{ g.name }}</span>
                        · {{ g.items.length }}
                      </button>
                    </th>
                    <td class="hidden @xl:table-cell" />
                    <td class="hidden @2xl:table-cell" />
                  </tr>
                  <template v-if="g.items.length === 1 || !closed.has(g.key)">
                    <tr
                      v-for="s in g.items"
                      :key="s.dir"
                      :data-selected="s.dir === current?.dir"
                      class="h-[var(--row)] border-t border-line/70 transition-colors hover:bg-paper data-[selected=true]:bg-accent-soft/55"
                    >
                      <td class="pl-3 pr-1 @2xl:pl-5">
                        <AppContextMenu :items="serviceMenu(s)" label="服务操作">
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
                                {{
                                  g.items.length === 1 && g.name !== s.name ? g.name + " / " : ""
                                }}
                                {{ s.name }}
                              </div>
                              <div class="truncate font-mono text-[11px] text-ink-soft @xl:hidden">
                                {{ kinds[s.kind] }} · {{ ports(s) }}
                              </div>
                            </div>
                          </button>
                        </AppContextMenu>
                      </td>
                      <td class="hidden text-ink-soft @2xl:table-cell">{{ kinds[s.kind] }}</td>
                      <td class="hidden break-all font-mono text-xs @xl:table-cell">
                        <WorkbenchLink
                          v-if="
                            !s.managedExternally &&
                            !s.probes?.length &&
                            s.state === 'running' &&
                            s.busy
                          "
                          :href="serviceAddress(s.port)"
                          external
                          class="inline-flex items-center gap-1 text-accent"
                          :label="s.port + ' ↗'"
                        />
                        <span v-else class="break-words">{{ ports(s) }}</span>
                      </td>
                      <td>
                        <button
                          type="button"
                          class="inline-flex items-center gap-1 text-xs"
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
                          />{{ labels[status(s)]
                          }}<small v-if="s.kind === 'lifecycle'" class="hidden @2xl:inline">{{
                            probeSummary(s)
                          }}</small>
                        </button>
                      </td>
                      <td class="pr-2 @2xl:pr-4">
                        <div class="flex items-center justify-end gap-1">
                          <button
                            v-if="managedHere(s) && s.state === 'running'"
                            type="button"
                            class="hidden rounded p-1.5 text-ink-soft hover:bg-paper-deep @2xl:block"
                            title="重启"
                            :aria-label="'重启 ' + s.name"
                            :disabled="sending || !!offline || asking"
                            @click="run('restart', s)"
                          >
                            <RotateCw :size="14" />
                          </button>
                          <AppButton
                            variant="secondary"
                            size="sm"
                            v-if="
                              monitoring(s) ||
                              s.kind === 'lifecycle' ||
                              s.managedExternally ||
                              s.state === 'missing' ||
                              s.state === 'occupied'
                            "
                            @click="show(s)"
                          >
                            {{ s.kind === "lifecycle" ? "管理" : "查看" }}
                          </AppButton>
                          <AppButton
                            :variant="active(s) ? 'danger' : 'primary'"
                            size="sm"
                            v-else
                            :disabled="sending || !!offline || s.state === 'stopping'"
                            @click="run(active(s) ? 'stop' : 'start', s)"
                          >
                            {{ active(s) ? "停止" : s.state === "failed" ? "重试" : "启动" }}
                          </AppButton>
                          <button
                            v-if="!external"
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
                  @click="requestRegistration(external ? '' : project)"
                >
                  复制 AI 登记请求
                </button>
              </div>
              <section
                v-if="!external && empty.length && filter === 'all'"
                class="border-t border-line px-3 py-2"
              >
                <button
                  type="button"
                  class="flex w-full items-center gap-2 text-sm text-ink-soft"
                  :aria-expanded="openEmpty"
                  @click="openEmpty = !openEmpty"
                >
                  <component
                    :is="openEmpty ? ChevronDown : ChevronRight"
                    :size="15"
                  />未配置服务的项目 · {{ empty.length }}
                </button>
                <div v-if="openEmpty" class="mt-3 grid gap-2 @2xl:grid-cols-2 @6xl:grid-cols-3">
                  <button
                    v-for="p in empty"
                    :key="p.dir"
                    type="button"
                    class="flex items-center justify-between gap-2 rounded-md bg-paper p-2.5 text-left text-xs"
                    :title="p.dir"
                    @click="requestRegistration(p.dir)"
                    :aria-label="'复制 AI 登记请求 ' + p.name"
                  >
                    <span class="truncate">{{ p.name }}</span>
                    <Copy class="shrink-0 text-accent" :size="14" />
                  </button>
                </div>
              </section>
            </div>
          </section>
          <aside
            v-if="current && (split || detail)"
            ref="inspector"
            class="min-w-0 overflow-y-auto overscroll-contain bg-paper outline-none"
            :class="split ? 'w-[clamp(286px,32%,420px)] shrink-0 border-l border-line' : 'flex-1'"
            tabindex="-1"
            aria-label="服务详情"
            @keydown.esc="dismiss"
          >
            <div
              class="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-paper px-3 py-2"
            >
              <button
                v-if="!split"
                type="button"
                class="inline-flex shrink-0 items-center gap-0.5 text-xs text-accent"
                @click="dismiss"
              >
                <ChevronLeft :size="15" />返回列表
              </button>
              <h2 class="min-w-0 flex-1 truncate text-sm font-semibold" :title="current.name">
                {{ current.name }}
              </h2>
              <span
                class="inline-flex shrink-0 items-center gap-1.5 text-xs"
                :class="'tone-' + status(current)"
              >
                <component :is="icon[status(current)]" :size="14" />{{ labels[status(current)] }}
              </span>
            </div>
            <div class="p-3" :class="{ 'mx-auto w-full max-w-5xl @min-[760px]/app:p-5': external }">
              <p class="mb-3 break-words text-xs leading-5 text-ink-soft">{{ message(current) }}</p>
              <p v-if="current.panelIssue" role="alert" class="mb-3 text-xs text-ochre">
                {{ current.panelIssue }}
              </p>
              <ServiceEndpoints
                v-if="current.kind === 'health'"
                :key="current.dir"
                :row="current"
                :disabled="sending || !!offline || asking"
                @execute="(action, batch) => current && ask(action, [current], batch)"
              />
              <dl class="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
                <dt>项目</dt>
                <dd class="break-all">{{ groupName(current) }}</dd>
                <dt>来源</dt>
                <dd>
                  {{ current.project ? "Ranxin" : "其他项目" }} ·
                  {{
                    current.managedExternally
                      ? "独立管理"
                      : current.manual
                        ? "按需登记"
                        : "自动配置"
                  }}
                </dd>
                <dt>方式</dt>
                <dd>{{ kinds[current.kind] }}</dd>
                <template v-if="!current.probes?.length"
                  ><dt>地址</dt>
                  <dd class="break-all font-mono text-xs">
                    <WorkbenchLink
                      v-if="current.state === 'running' && current.busy"
                      class="text-accent"
                      :href="serviceAddress(current.port)"
                      external
                      :label="'127.0.0.1:' + current.port + ' ↗'"
                    />
                    <span v-else>127.0.0.1:{{ current.port }}</span>
                  </dd>
                </template>
                <dt>目录</dt>
                <dd class="break-all font-mono text-xs leading-5">{{ current.path }}</dd>
              </dl>
              <div class="mt-3 flex flex-wrap gap-2 empty:hidden">
                <AppButton
                  variant="secondary"
                  v-if="managedHere(current) && current.state === 'running'"
                  :disabled="sending || !!offline || asking"
                  @click="run('restart', current)"
                >
                  重启
                </AppButton>
                <AppButton
                  variant="secondary"
                  v-if="
                    current.kind !== 'lifecycle' &&
                    (!current.project || projectNames.has(current.project))
                  "
                  @click="copyRequest(serviceEditRequest(current))"
                >
                  <Copy :size="14" />
                  {{ current.project ? "复制仓内服务修改请求" : "复制外部服务修改请求" }}
                </AppButton>
                <AppButton
                  variant="danger"
                  v-if="current.kind !== 'lifecycle' && current.manual && !active(current)"
                  :disabled="sending || !!offline || asking"
                  @click="requestRemoval(current)"
                >
                  复制 AI 移除请求
                </AppButton>
              </div>
              <div class="mt-4 border-t border-line pt-3 text-xs text-ink-soft">最近事件</div>
              <p class="mt-2 break-words text-xs">
                {{
                  events[0]
                    ? new Date(events[0].at).toLocaleTimeString() + " · " + events[0].message
                    : "本次工作台暂无操作"
                }}
              </p>
            </div>
          </aside>
        </div>
        <section
          v-if="eventsOpen"
          class="max-h-[32%] shrink-0 overflow-auto border-t border-line bg-surface"
        >
          <h3 class="sticky top-0 bg-surface px-3 py-1.5 text-xs font-medium">
            本次工作台 · 全部分组
          </h3>
          <div class="break-all border-t border-line px-3 py-1.5 text-xs">
            <p v-if="!data.events.length" class="text-ink-soft">
              暂无事件。服务登记、启动、停止和异常退出会出现在这里。
            </p>
            <div
              v-for="(evt, index) in data.events"
              :key="evt.at + evt.id + index"
              class="flex flex-wrap gap-3 py-1.5"
            >
              <time class="font-mono text-ink-soft">{{
                new Date(evt.at).toLocaleTimeString()
              }}</time><strong>{{
                data.services.find((s) => s.dir === evt.id)?.name ?? "已移除服务"
              }}</strong>{{ evt.message }}
            </div>
          </div>
        </section>
      </div>
      <template #status>
        <span>{{ groups.length }} 个项目 · {{ rows.length }} 项服务</span>
        <span class="hidden @4xl/app:inline">{{
          external ? "外部服务由 AI 按请求登记" : "自动同步 Ranxin 项目"
        }}</span>
        <div class="ml-auto flex items-center gap-3">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 text-xs text-ink-soft"
            title="立即刷新，每 4 秒自动同步"
            @click="refresh()"
          >
            <RefreshCw :size="13" />{{ offline ? "刷新失败" : last || "同步中" }}
          </button>

          <button
            type="button"
            class="flex items-center gap-1 text-xs hover:text-accent"
            :aria-expanded="eventsOpen"
            @click="eventsOpen = !eventsOpen"
          >
            <Terminal :size="14" />服务事件 {{ data.events.length }}
            <component :is="eventsOpen ? ChevronDown : ChevronRight" :size="14" />
          </button>
        </div>
      </template>
    </AppWorkspace>
  </div>
</template>
<style scoped>
@reference "../style.css";
dt,
.tone-idle,
.tone-silent {
  @apply text-ink-soft;
}
.tone-healthy,
.tone-running,
.tone-watch {
  @apply text-emerald-700 dark:text-emerald-300;
}
.tone-unhealthy,
.tone-failed,
.tone-lost {
  @apply text-red-700 dark:text-red-300;
}
.tone-partial,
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
