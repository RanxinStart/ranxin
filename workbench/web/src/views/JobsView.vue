<script setup lang="ts">
import { useIntervalFn, useStorage } from "@vueuse/core";
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { errorMessage } from "@/api";
import { type Job, jobs, type Queue, runJob } from "@/apiWorkspace";

const dir = ref(String(useRoute().query.project || "workbench"));
const queue = ref<Queue>(),
  error = ref(""),
  sending = ref(false);
const archive = useStorage<Job[]>("ranxin:job-history", []);
const current = computed(() => queue.value?.options.find((o) => o.dir === dir.value));
const available = computed(() => current.value?.actions.filter((a) => a !== "dev"));
const all = computed(() =>
  [
    ...(queue.value?.jobs ?? []),
    ...archive.value.filter((j) => !queue.value?.jobs.some((a) => a.id === j.id)),
  ].slice(0, 60),
);
const names: Record<string, string> = {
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
      .filter((j) => ["passed", "failed", "attention"].includes(j.state))
      .slice(0, 50);
  } catch (e) {
    error.value = errorMessage(e);
  }
}
async function submit(action: string) {
  sending.value = true;
  error.value = "";
  try {
    await runJob(dir.value, action);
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
            :disabled="sending"
            @click="submit(a)"
          >
            运行{{ names[a] }}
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
      <h2 class="text-lg font-semibold">执行记录</h2>
      <p v-if="!all.length" class="panel p-8 text-center text-ink-soft">
        还没有执行记录，选择项目后运行检查。
      </p>
      <details v-for="job in all" :key="job.id" class="panel p-4">
        <summary class="cursor-pointer">
          <span class="float-right" :class="job.state === 'failed' ? 'text-red-500' : 'text-accent'"
            >{{ names[job.state] }}
            · {{ job.done }} / {{ job.total }}</span
          ><strong>{{ job.dir }} · {{ names[job.action] }}</strong>　<small class="text-ink-soft">{{
            new Date(job.at).toLocaleString()
          }}</small>
        </summary>
        <pre
          class="mt-3 overflow-auto rounded-lg bg-paper p-4 text-xs leading-6"
        >{{job.logs.join('\n')}}</pre>
        <p v-if="job.state === 'failed'" class="mt-2 text-ochre">
          在仓库根目录运行 bun run {{ job.action }} {{ job.dir }} 查看完整诊断。
        </p>
      </details>
    </div>
  </div>
</template>
