<script setup lang="ts">
import { useIntervalFn, useStorage } from "@vueuse/core";
import { computed, inject, nextTick, onMounted, type Ref, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { errorMessage } from "@/api";
import { type Job, jobs, type Queue, runJob } from "@/apiWorkspace";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { canonicalPath } from "../../../../scripts/layout.mjs";

const route = useRoute();
const windowVisible = inject<Ref<boolean>>("v5WindowVisible", ref(true));
watch(windowVisible, (v) => {
  if (v) void refresh();
});
const projectScope = inject<Ref<string>>("v5Project", ref(""));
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
watch(logs, async () => {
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
    focused.value = job.id;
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
      focused.value = posted.id;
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
  <div class="@container h-full w-full overflow-auto bg-paper [container-type:size]">
    <div class="space-y-3 p-3 @3xl:p-4 @6xl:p-5">
      <header class="flex flex-wrap items-center gap-2">
        <h1 class="mr-auto text-[22px] font-semibold">工程任务</h1>
        <RouterLink class="btn-quiet" :to="{ path: '/git', query: { project: dir } }"
          >查看变更 ↗</RouterLink
        >
        <RouterLink class="btn-quiet" :to="{ path: '/services', query: { project: dir } }"
          >本地服务 ↗</RouterLink
        >
        <button
          type="button"
          class="btn-quiet"
          @click="
            error = '';
            refresh();
          "
        >
          刷新
        </button>
      </header>
      <section class="rounded-xl border border-line bg-surface p-4">
        <div class="flex flex-wrap items-center gap-2">
          <SearchSelect
            v-model="dir"
            class="w-full min-w-0 @2xl:w-72"
            aria-label="选择运行项目"
            @change="projectScope = dir"
            :options="
              (queue?.options ?? []).map((o) => ({ value: o.dir, label: o.name + ' · ' + o.dir }))
            "
            :placeholder="dir"
          />
          <button
            v-for="action in available"
            :key="action"
            type="button"
            class="btn"
            :disabled="sending"
            @click="focusBusy(action)"
          >
            {{ busy(action) ? "查看队列 · " : "运行" }}{{ names[action] }}
          </button>
          <p v-if="queue && !available?.length" class="text-sm text-ink-soft">
            此项目没有已登记的工程任务
          </p>
        </div>
        <p class="mt-3 text-xs text-ink-soft">
          仅运行已登记的本机任务，按顺序执行。下方保留步骤和诊断摘要。
        </p>
      </section>
      <p v-if="error" role="alert" class="text-ochre">{{ error }}</p>
      <div class="grid items-start gap-4 @4xl:grid-cols-[minmax(300px,35%)_minmax(0,1fr)]">
        <section class="min-w-0 overflow-hidden rounded-xl border border-line bg-surface">
          <div class="flex flex-wrap items-center gap-3 border-b border-line p-4 text-xs">
            <strong class="mr-auto text-sm">执行记录 · {{ visible.length }}</strong>
            <label><input v-model="onlyProject" type="checkbox"> 当前项目</label>
            <label><input v-model="failures" type="checkbox"> 需处理</label>
          </div>
          <div class="max-h-56 overflow-auto @4xl:max-h-[max(220px,calc(100cqh-275px))]">
            <p v-if="!visible.length" class="p-6 text-sm text-ink-soft">
              {{ all.length ? "当前筛选条件下没有记录。" : "还没有执行记录。" }}
            </p>
            <button
              v-for="job in visible"
              :key="job.id"
              type="button"
              class="block w-full border-b border-line px-4 py-3 text-left text-[13px] hover:bg-paper"
              :class="{ 'bg-accent-soft': job.id === selected?.id }"
              @click="focused = job.id"
            >
              <div class="flex justify-between gap-2">
                <strong>{{ names[job.action] }}</strong
                ><span
                  :class="
                    job.state === 'failed' || job.state === 'attention'
                      ? 'text-ochre'
                      : 'text-accent'
                  "
                  >{{ names[job.state] }}
                  · {{ job.done }}/{{ job.total }}</span
                >
              </div>
              <div class="mt-1 flex flex-wrap justify-between gap-1 text-xs text-ink-soft">
                <code class="break-all">{{ job.dir }}</code
                ><span>{{ new Date(job.at).toLocaleString() }}</span>
              </div>
              <progress
                v-if="job.state === 'running'"
                class="mt-2 h-1 w-full accent-accent"
                :max="job.total"
                :value="job.done || undefined"
                aria-label="已完成步骤"
              />
            </button>
          </div>
        </section>
        <section class="min-w-0 space-y-4 rounded-xl border border-line bg-surface p-4">
          <template v-if="selected">
            <header class="flex flex-wrap items-center gap-3">
              <h2 class="mr-auto break-all font-semibold">
                {{ selected.dir }} · {{ names[selected.action] }}
              </h2>
              <span class="text-xs text-ink-soft">{{ names[selected.state] }}</span>
              <button
                v-if="retry"
                type="button"
                class="btn-quiet"
                :disabled="sending"
                @click="focusBusy(selected.action)"
              >
                {{ busy(selected.action) ? "查看队列" : "重新运行" }}
              </button>
              <RouterLink
                class="text-xs text-accent"
                :to="{ path: '/git', query: { project: selected.dir } }"
                >项目差异 ↗</RouterLink
              >
              <RouterLink
                v-if="selected.action === 'archify'"
                class="text-xs text-accent"
                :to="{ path: '/health', query: { project: selected.dir } }"
                >架构诊断 ↗</RouterLink
              >
            </header>
            <p
              v-if="selected.state === 'failed'"
              class="break-all rounded-md bg-ochre/10 p-3 text-sm text-ochre"
            >
              {{ selected.logs.find((line) => line.startsWith("失败原因")) || "请检查失败步骤" }} ·
              可在仓库根目录运行 bun run
              {{ selected.action === "archify" ? "archify:scan" : selected.action }}
              {{ selected.dir }} 查看详细诊断。
            </p>
            <div class="flex flex-wrap items-center gap-3 border-t border-line pt-3 text-xs">
              <button type="button" :class="{ 'text-accent': !problems }" @click="problems = false">
                任务输出
              </button>
              <button type="button" :class="{ 'text-accent': problems }" @click="problems = true">
                问题
              </button>
              <input
                v-model="logQuery"
                class="field min-w-0 @2xl:ml-auto @2xl:w-40"
                type="search"
                placeholder="筛选摘要"
                aria-label="筛选摘要"
              >
              <label><input v-model="paused" type="checkbox"> 暂停跟随</label>
            </div>
            <pre
              ref="output"
              class="max-h-[max(220px,calc(100cqh-330px))] min-h-48 overflow-auto rounded-lg bg-paper p-4 text-xs leading-6"
            >{{logs.join('\n')||'暂无匹配输出'}}</pre>
          </template>
          <div v-else class="py-8 text-center text-ink-soft">
            <h2 class="font-medium text-ink">任务输出</h2>
            <p class="mt-2 text-sm">选择执行记录查看进度、问题和检查结果。</p>
          </div>
        </section>
      </div>
      <details class="text-xs text-ink-soft">
        <summary class="cursor-pointer">本机端口监测</summary>
        <div class="mt-3 flex flex-wrap gap-3">
          <span
            v-for="p in queue?.ports"
            :key="p.port"
            class="rounded bg-surface px-3 py-2 font-mono"
            >{{ p.port }}
            · {{ p.busy ? "监听中" : "未监听" }}</span
          >
        </div>
      </details>
    </div>
  </div>
</template>
