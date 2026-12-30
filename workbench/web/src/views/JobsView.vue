<script setup lang="ts">
import { ChevronLeft, ChevronUp, Copy, ListOrdered, Play, RefreshCw, Terminal } from "@lucide/vue";
import { useIntervalFn, useStorage } from "@vueuse/core";
import { computed, inject, nextTick, onMounted, type Ref, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { errorMessage } from "@/api";
import { type Job, jobs, type Queue, runJob } from "@/apiWorkspace";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { useDesktopClipboard } from "@/composables/useDesktopClipboard";
import { canonicalPath } from "../../../../scripts/layout.mjs";

const route = useRoute();
const windowVisible = inject<Ref<boolean>>("v5WindowVisible", ref(true));
watch(windowVisible, (v) => {
  if (v) void refresh();
});
const projectScope = inject<Ref<string>>("v5Project", ref(""));
const inspecting = ref(false);
const portsOpen = ref(false);
const { copy } = useDesktopClipboard();
function jobMenu(id: string) {
  return [
    { id: "details", label: "查看任务日志", icon: Terminal, select: () => inspect(id) },
    {
      id: "copy-job",
      label: "复制任务编号",
      icon: Copy,
      select: () => {
        void copy(id);
      },
    },
  ];
}
function inspect(id: string) {
  focused.value = id;
  inspecting.value = true;
}
const focused = ref(""),
  paused = ref(false),
  output = ref<HTMLElement>(),
  logQuery = ref(""),
  problems = ref(false);
const dir = ref(canonicalPath(String(route.query.project || "workbench")));
watch(
  () => route.query.project,
  (project) => {
    dir.value = canonicalPath(String(project || "workbench"));
    onlyProject.value = !!project;
    focused.value = "";
    inspecting.value = false;
  },
);
const onlyProject = ref(!!route.query.project);
const failures = ref(false);
const queue = ref<Queue>(),
  error = ref(""),
  sending = ref(false);
const archive = useStorage<Job[]>("ranxin:job-history", []);
archive.value = archive.value.map((job) => ({ ...job, dir: canonicalPath(job.dir) }));
const current = computed(() => queue.value?.options.find((o) => o.dir === dir.value));
const available = computed(() => current.value?.actions.filter((a) => a !== "dev"));
const all = computed(() =>
  [
    ...(queue.value?.jobs ?? []),
    ...archive.value.filter((j) => !queue.value?.jobs.some((a) => a.id === j.id)),
  ].slice(0, 60),
);
const visible = computed(() =>
  all.value.filter(
    (job) =>
      (!onlyProject.value || job.dir === dir.value) &&
      (!failures.value || ["attention", "failed"].includes(job.state)),
  ),
);
const selected = computed(
  () => visible.value.find((j) => j.id === focused.value) ?? visible.value[0],
);
const logs = computed(
  () =>
    selected.value?.logs.filter(
      (line) =>
        (!problems.value || /失败|错误|异常|诊断|退出码/.test(line)) &&
        line.toLowerCase().includes(logQuery.value.trim().toLowerCase()),
    ) ?? [],
);
const retry = computed(
  () =>
    selected.value &&
    ["failed", "attention", "passed"].includes(selected.value.state) &&
    selected.value.dir === dir.value &&
    available.value?.includes(selected.value.action),
);
watch(
  () => selected.value?.id,
  () => {
    logQuery.value = "";
    problems.value = false;
    paused.value = false;
  },
);
watch([logs, inspecting], async () => {
  if (paused.value) return;
  await nextTick();
  if (output.value) output.value.scrollTop = output.value.scrollHeight;
});
function focusBusy(action: string) {
  const job = queue.value?.jobs.find(
    (j) => j.dir === dir.value && j.action === action && ["running", "queued"].includes(j.state),
  );
  if (job) {
    failures.value = false;
    inspect(job.id);
    return;
  }
  void submit(action);
}
function busy(action: string) {
  return queue.value?.jobs.some(
    (j) => j.dir === dir.value && j.action === action && ["running", "queued"].includes(j.state),
  );
}

const names: Record<string, string> = {
  "dev:start": "提交启动请求",
  "dev:stop": "提交停止请求",
  accepted: "已受理",
  queued: "等待",
  running: "执行中",
  failed: "失败",
  passed: "通过",
  test: "测试",
  build: "构建",
  check: "检查",
  archify: " Archify 分析",
  attention: "有诊断建议",
};
let generation = 0;
async function refresh() {
  const id = ++generation;
  try {
    const result = await jobs();
    if (id !== generation) return;
    queue.value = result;
    archive.value = all.value
      .filter((j) => ["passed", "failed", "attention", "accepted"].includes(j.state))
      .slice(0, 50);
  } catch (e) {
    error.value = errorMessage(e);
  }
}
async function submit(action: string, project = dir.value) {
  if (sending.value) return;
  sending.value = true;
  error.value = "";
  try {
    const posted = await runJob(project, action);
    if (project === dir.value) {
      failures.value = false;
      inspect(posted.id);
    }
    await refresh();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    sending.value = false;
  }
}
onMounted(refresh);
useIntervalFn(() => {
  if (!document.hidden && windowVisible.value) void refresh();
}, 4000);
</script>
<template>
  <AppWorkspace label="工程任务" :scroll="false">
    <template #toolbar>
      <SearchSelect
        v-model="dir"
        class="w-48"
        size="compact"
        aria-label="选择运行项目"
        @change="
          projectScope = dir;
          inspecting = false;
        "
        :options="
          (queue?.options ?? []).map((o) => ({ value: o.dir, label: o.name + ' · ' + o.dir }))
        "
        :placeholder="dir"
      />
      <button
        v-for="action in available"
        :key="action"
        type="button"
        class="btn-quiet px-2 py-1 text-xs"
        :disabled="sending"
        @click="focusBusy(action)"
      >
        <ListOrdered v-if="busy(action)" :size="13" /><Play v-else :size="13" />
        {{ busy(action) ? "查看队列 · " : "运行" }}{{ names[action] }}
      </button>
      <span v-if="queue && !available?.length" class="text-xs text-ink-soft">
        此项目没有已登记的工程任务
      </span>
      <button
        type="button"
        class="ml-auto rounded-md p-1.5 hover:bg-accent-soft"
        aria-label="刷新"
        title="刷新"
        @click="
          error = '';
          refresh();
        "
      >
        <RefreshCw :size="15" />
      </button>
    </template>

    <div class="flex h-full min-h-0 flex-col">
      <p
        v-if="error"
        role="alert"
        class="max-h-[25%] overflow-auto break-all bg-ochre/10 px-3 py-2 text-xs text-ochre"
      >
        {{ error }}
      </p>
      <div
        class="grid min-h-0 flex-1 grid-cols-1 grid-rows-1 @min-[700px]/app:grid-cols-[clamp(260px,31%,380px)_minmax(0,1fr)]"
      >
        <section
          aria-label="执行记录"
          class="min-h-0 min-w-0 flex-col bg-paper @min-[700px]/app:flex @min-[700px]/app:border-r @min-[700px]/app:border-line"
          :class="inspecting && selected ? 'hidden' : 'flex'"
        >
          <div class="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 text-xs">
            <strong class="mr-auto">执行记录 · {{ visible.length }}</strong>
            <label class="inline-flex items-center gap-1"
              ><input v-model="onlyProject" type="checkbox" class="accent-accent">当前项目</label
            >
            <label class="inline-flex items-center gap-1"
              ><input v-model="failures" type="checkbox" class="accent-accent">需处理</label
            >
          </div>
          <div class="min-h-0 flex-1 overflow-auto overscroll-contain p-1.5">
            <p v-if="!visible.length" role="status" class="p-4 text-center text-xs text-ink-soft">
              {{
                !queue
                  ? error
                    ? "无法读取队列"
                    : "正在读取队列…"
                  : all.length
                    ? "当前筛选条件下没有记录。"
                    : "还没有执行记录。"
              }}
            </p>
            <AppContextMenu
              v-for="job in visible"
              :key="job.id"
              label="执行记录操作"
              :items="jobMenu(job.id)"
            >
              <button
                type="button"
                class="block w-full rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-accent/5 aria-[current=true]:bg-accent-soft"
                :aria-current="job.id === selected?.id"
                @click="inspect(job.id)"
              >
                <span class="flex items-center gap-1.5">
                  <span
                    class="size-1.5 shrink-0 rounded-full"
                    :class="{
                      'bg-ochre': ['attention', 'failed'].includes(job.state),
                      'bg-accent': job.state === 'running',
                      'bg-emerald-500': job.state === 'passed',
                      'bg-ink-soft': !['attention', 'failed', 'running', 'passed'].includes(
                        job.state,
                      ),
                    }"
                  ></span>
                  <strong class="mr-auto truncate">{{ names[job.action] || job.action }}</strong>
                  <span
                    class="shrink-0 text-xs tabular-nums"
                    :class="
                      ['attention', 'failed'].includes(job.state) ? 'text-ochre' : 'text-ink-soft'
                    "
                  >
                    {{ names[job.state] || job.state }}
                    · {{ job.done }}/{{ job.total }}
                  </span>
                </span>
                <span class="mt-1 flex justify-between gap-2 text-xs text-ink-soft">
                  <code class="truncate" :title="job.dir">{{ job.dir }}</code>
                  <time
                    :datetime="job.at"
                    class="shrink-0 text-[11px] tabular-nums"
                    :title="new Date(job.at).toLocaleString()"
                    >{{
                      new Date(job.at).toLocaleString("zh-CN", {
                        month: "2-digit",
                        day: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      })
                    }}</time
                  >
                </span>
                <progress
                  v-if="job.state === 'running'"
                  class="mt-1 block h-1 w-full accent-accent"
                  :max="job.total"
                  :value="job.done || undefined"
                  aria-label="已完成步骤"
                />
              </button>
            </AppContextMenu>
          </div>
        </section>
        <section
          aria-label="任务详情"
          class="min-h-0 min-w-0 flex-col overflow-auto bg-surface @min-[700px]/app:flex"
          :class="inspecting && selected ? 'flex' : 'hidden'"
        >
          <template v-if="selected">
            <header
              class="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 text-xs"
            >
              <button
                type="button"
                class="inline-flex items-center text-accent @min-[700px]/app:hidden"
                @click="inspecting = false"
              >
                <ChevronLeft :size="14" />执行记录
              </button>
              <h2
                class="mr-auto min-w-0 flex-1 basis-28 truncate font-semibold"
                :title="selected.dir"
              >
                {{ names[selected.action] || selected.action }} · {{ selected.dir }}
              </h2>
              <span class="text-ink-soft">{{ names[selected.state] || selected.state }}</span>
              <button
                v-if="retry"
                type="button"
                class="text-accent"
                :disabled="sending"
                @click="focusBusy(selected.action)"
              >
                {{ busy(selected.action) ? "查看队列" : "重新运行" }}
              </button>
              <RouterLink
                class="text-accent"
                :to="{ path: '/git', query: { project: selected.dir } }"
                >项目差异 ↗</RouterLink
              >
              <RouterLink
                v-if="selected.action === 'archify'"
                class="text-accent"
                :to="{ path: '/health', query: { project: selected.dir } }"
                >架构诊断 ↗</RouterLink
              >
            </header>
            <p
              v-if="selected.state === 'failed'"
              class="max-h-24 shrink-0 overflow-auto break-all bg-ochre/10 px-3 py-2 text-xs text-ochre"
            >
              {{ selected.logs.find((line) => line.startsWith("失败原因")) || "请检查失败步骤" }} ·
              可在仓库根目录运行 bun run
              {{ selected.action === "archify" ? "archify:scan" : selected.action }}
              {{ selected.dir }} 查看详细诊断。
            </p>
            <div class="flex flex-wrap items-center gap-2 px-3 py-2 text-xs">
              <div class="segmented">
                <button
                  type="button"
                  class="segment px-2 py-0.5 text-xs"
                  :aria-pressed="!problems"
                  @click="problems = false"
                >
                  任务输出
                </button>
                <button
                  type="button"
                  class="segment px-2 py-0.5 text-xs"
                  :aria-pressed="problems"
                  @click="problems = true"
                >
                  问题
                </button>
              </div>
              <input
                v-model="logQuery"
                class="field ml-auto w-36 min-w-0 flex-1 basis-24 px-2 py-1 text-xs"
                type="search"
                placeholder="筛选摘要"
                aria-label="筛选摘要"
              >
              <label class="inline-flex items-center gap-1"
                ><input v-model="paused" class="accent-accent" type="checkbox">
                暂停跟随</label
              >
            </div>
            <pre
              ref="output"
              class="min-h-20 flex-1 overflow-auto overscroll-contain border-t border-line px-3 py-2 font-mono text-xs leading-6"
            >{{logs.join('\n')||'暂无匹配输出'}}</pre>
          </template>
          <div v-else class="m-auto p-5 text-center text-xs text-ink-soft">
            <Terminal class="mx-auto mb-2" :size="24" />
            选择执行记录查看进度、问题和检查结果。
          </div>
        </section>
      </div>
      <section
        v-if="portsOpen"
        class="flex max-h-[35%] flex-wrap gap-3 overflow-auto border-t border-line bg-surface px-3 py-2 text-xs"
        aria-label="本机端口监测"
      >
        <span
          v-for="p in queue?.ports"
          :key="p.port"
          class="font-mono"
          :class="p.busy ? 'text-accent' : 'text-ink-soft'"
          >{{ p.port }}
          · {{ p.busy ? "监听中" : "未监听" }}</span
        >
        <span v-if="!queue?.ports.length" class="text-ink-soft">暂无端口数据</span>
      </section>
    </div>
    <template #status>
      <button
        type="button"
        class="inline-flex items-center gap-1 hover:text-accent"
        :aria-expanded="portsOpen"
        @click="portsOpen = !portsOpen"
      >
        <ChevronUp :size="13" :class="{ 'rotate-180': portsOpen }" />本机端口监测
      </button>
      <span class="hidden @min-[510px]/app:inline">仅运行已登记的本机任务，按顺序执行。</span>
      <RouterLink class="ml-auto text-accent" :to="{ path: '/git', query: { project: dir } }"
        >查看变更 ↗</RouterLink
      >
      <RouterLink class="text-accent" :to="{ path: '/services', query: { project: dir } }"
        >本地服务 ↗</RouterLink
      >
    </template>
  </AppWorkspace>
</template>
