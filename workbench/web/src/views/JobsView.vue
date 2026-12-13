<script setup lang="ts">
import { useIntervalFn, useStorage } from "@vueuse/core";
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { errorMessage } from "@/api";
import { type Job, jobs, type Queue, runJob } from "@/apiWorkspace";
import { canonicalPath } from "../../../../scripts/layout.mjs";

const route = useRoute();
const dir = ref(canonicalPath(String(route.query.project || "workbench")));
watch(
  () => route.query.project,
  (project) => {
    dir.value = canonicalPath(String(project || "workbench"));
  },
);
const onlyProject = ref(false);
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
function busy(action: string) {
  return queue.value?.jobs.some(
    (j) => j.dir === dir.value && j.action === action && ["running", "queued"].includes(j.state),
  );
}
const previewState = {
  starting: "启动中",
  running: "运行中",
  stopping: "正在停止",
  missing: "缺少本地 Vite 依赖或配置",
  failed: "启动失败或意外退出，请核对 Node 和依赖",
  occupied: "端口被其他进程占用",
  idle: "未启动",
};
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
async function refresh() {
  try {
    queue.value = await jobs();
    archive.value = all.value
      .filter((j) => ["passed", "failed", "attention", "accepted"].includes(j.state))
      .slice(0, 50);
  } catch (e) {
    error.value = errorMessage(e);
  }
}
async function submit(action: string, project = dir.value) {
  sending.value = true;
  error.value = "";
  try {
    await runJob(project, action);
    await refresh();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    sending.value = false;
  }
}
onMounted(refresh);
useIntervalFn(() => {
  if (!document.hidden) void refresh();
}, 4000);
</script>
<template>
  <div class="h-full overflow-auto">
    <div class="mx-auto max-w-6xl space-y-6 p-8">
      <h1 class="text-3xl font-semibold">工程任务</h1>
      <section class="panel space-y-4 p-6">
        <div class="flex flex-wrap items-center gap-3">
          <select
            v-model="dir"
            aria-label="选择项目"
            class="rounded-lg border border-line bg-surface p-2"
          >
            <option v-for="o in queue?.options" :key="o.dir" :value="o.dir">
              {{ o.name }} · {{ o.dir }}
            </option>
          </select>
          <button
            v-for="a in available"
            :key="a"
            type="button"
            class="rounded-lg bg-accent px-4 py-2 text-surface"
            :disabled="sending || busy(a)"
            @click="submit(a)"
          >
            {{ busy(a) ? "队列中 · " : "运行" }}{{ names[a] }}
          </button>
        </div>
        <p v-if="current?.actions.includes('dev')" class="text-ink-soft">
          在根目录启动开发环境　<code class="rounded bg-paper px-2 py-1"
            >bun run dev {{ dir }}</code
          >
        </p>
        <p class="text-xs text-ink-soft">
          本机串行执行。仅保留命令、退出状态与工具摘要，完整错误可在终端按下列命令复现。
        </p>
        <p v-if="error" class="text-ochre" role="alert">{{ error }}</p>
      </section>
      <section v-if="queue?.services.length" class="panel p-5">
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-semibold">本机开发服务</h2>
          <button class="text-sm text-accent" type="button" @click="refresh">刷新状态</button>
        </div>
        <p class="my-3 text-xs text-ink-soft">
          仅启动内置前端，禁用 Vite 代理。服务随本次工作台退出而关闭。其他项目使用上方终端命令。
        </p>
        <div
          v-for="service in queue.services"
          :key="service.dir"
          class="grid grid-cols-[1fr_180px_1.2fr_100px] items-center gap-3 border-t border-line py-3 text-sm"
        >
          <strong>{{
            queue.options.find((option) => option.dir === service.dir)?.name ?? service.dir
          }}</strong>
          <a
            v-if="service.state === 'running' && service.busy"
            class="font-mono text-accent hover:underline"
            :href="'http://127.0.0.1:' + service.port + '/'"
            target="_blank"
            rel="noopener noreferrer"
            >127.0.0.1:{{ service.port }}
            ↗</a
          >
          <span v-else class="font-mono text-ink-soft">127.0.0.1:{{ service.port }}</span>
          <span
            :class="service.state === 'running' && service.busy ? 'text-accent' : 'text-ink-soft'"
            >{{
              service.state === "running" && !service.busy
                ? "等待监听"
                : previewState[service.state]
            }}</span
          >
          <button
            v-if="['starting', 'running', 'stopping'].includes(service.state)"
            type="button"
            class="rounded-lg border border-line py-1 text-ochre disabled:opacity-50"
            :disabled="sending || service.state === 'stopping'"
            @click="submit('dev:stop', service.dir)"
          >
            停止
          </button>
          <button
            v-else
            type="button"
            class="rounded-lg border border-line py-1 text-accent disabled:opacity-40"
            :disabled="sending || service.busy || service.state === 'missing'"
            @click="submit('dev:start', service.dir)"
          >
            启动
          </button>
        </div>
      </section>
      <div class="flex flex-wrap items-center gap-4 text-xs">
        <strong>本机 TCP</strong
        ><span
          v-for="p in queue?.ports"
          :key="p.port"
          class="rounded border border-line bg-surface px-3 py-1 font-mono"
          >{{ p.port }}
          · {{ p.busy ? "监听中" : "未连接" }}</span
        >
      </div>
      <div class="flex items-center gap-4 text-sm">
        <h2 class="mr-auto text-lg font-semibold">执行记录 · {{ visible.length }}</h2>
        <label><input v-model="onlyProject" type="checkbox"> 当前项目</label>
        <label><input v-model="failures" type="checkbox"> 失败和待核对</label>
      </div>
      <p v-if="!visible.length" class="panel p-8 text-center text-ink-soft">
        {{ all.length ? "当前筛选条件下没有记录。" : "还没有执行记录，选择项目后运行检查。" }}
      </p>
      <details v-for="job in visible" :key="job.id" class="panel p-4">
        <summary class="cursor-pointer">
          <span class="float-right" :class="job.state === 'failed' ? 'text-red-500' : 'text-accent'"
            >{{ names[job.state] }}
            · {{ job.done }} / {{ job.total }}</span
          ><strong>{{ job.dir }} · {{ names[job.action] }}</strong>　<small class="text-ink-soft">{{
            new Date(job.at).toLocaleString()
          }}</small>
          <progress
            v-if="job.state === 'running'"
            class="mt-3 block h-1 w-full accent-accent"
            :max="job.total"
            :value="job.done || undefined"
            aria-label="已完成步骤"
          />
          <span v-if="job.state === 'failed'" class="mt-2 block text-sm text-ochre">
            {{ job.logs.find((line) => line.startsWith("失败原因")) || "展开查看失败步骤" }}
          </span>
        </summary>
        <pre
          class="mt-3 overflow-auto rounded-lg bg-paper p-4 text-xs leading-6"
        >{{job.logs.join('\n')}}</pre>
        <p v-if="job.state === 'failed'" class="mt-2 text-ochre">
          在仓库根目录运行 bun run {{ job.action === "archify" ? "archify:scan" : job.action }}
          {{ job.dir }} 查看完整诊断。
        </p>
        <RouterLink
          v-if="job.action === 'archify' && job.state === 'attention'"
          :to="{ path: '/health', query: { project: job.dir } }"
          class="text-sm text-accent"
          >查看架构诊断 ↗</RouterLink
        >
      </details>
    </div>
  </div>
</template>
