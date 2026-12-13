<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { client, errorMessage } from "@/api";

interface Baseline {
  name: string;
  time: number;
}
interface Report {
  since: string;
  until: string;
  from: string;
  to: string;
  affected: string[];
  checks: string[];
  changes: { path: string; project: string; status: "A" | "D" | "M" }[];
}
const items = ref<Baseline[]>([]),
  base = ref(""),
  target = ref(""),
  project = ref(""),
  error = ref(""),
  busy = ref(false),
  report = ref<Report>();
const labels = { A: "新增", M: "修改", D: "删除" };
const rows = computed(
  () => report.value?.changes.filter((c) => !project.value || c.project === project.value) ?? [],
);
async function load(initial = false) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  report.value = undefined;
  project.value = "";
  try {
    if (initial) {
      items.value = (await client.get<Baseline[]>("/baselines")).data;
      base.value = items.value[0]?.name ?? "";
    }
    if (base.value)
      report.value = (
        await client.get<Report>("/baselines", {
          params: { base: base.value, target: target.value },
          timeout: 60000,
        })
      ).data;
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
onMounted(() => load(true));
</script>
<template>
  <div class="h-full overflow-auto">
    <main class="mx-auto max-w-7xl space-y-6 p-9">
      <header>
        <h1 class="mb-2 text-3xl font-semibold">AI 任务变更</h1>
        <p class="text-ink-soft">
          按文件指纹比较两个时间点。包含同期手动修改，不能用来判断作者。超过 2 MB
          的文件只比较大小与修改时间。
        </p>
      </header>
      <div class="flex items-center gap-4">
        <label
          >起点　<select
            v-model="base"
            class="rounded-lg border border-line bg-surface p-2"
            :disabled="busy"
            @change="load()"
          >
            <option v-for="i in items" :key="i.name" :value="i.name">
              {{ i.name }} · {{ new Date(i.time).toLocaleString() }}
            </option>
          </select></label
        >
        <span>→</span>
        <label
          >终点　<select
            v-model="target"
            class="rounded-lg border border-line bg-surface p-2"
            :disabled="busy"
            @change="load()"
          >
            <option value="">当前工作区</option>
            <option v-for="i in items" :key="i.name" :value="i.name">{{ i.name }}</option>
          </select></label
        >
        <button
          type="button"
          class="rounded-lg bg-accent px-4 py-2 text-surface"
          :disabled="busy"
          @click="load(!base)"
        >
          重新比较
        </button>
      </div>
      <p v-if="error" role="alert" class="text-ochre">{{ error }}</p>
      <p v-else-if="busy" role="status">正在核对文件指纹…</p>
      <p v-else-if="!items.length">
        还没有基线。在仓库根目录运行 bun run ai:begin 任务名 后重新比较。
      </p>
      <div v-else-if="report" class="grid grid-cols-[1fr_300px] items-start gap-7">
        <section class="panel min-w-0 p-5">
          <div class="mb-4 flex items-center justify-between">
            <div class="flex gap-4">
              <strong>{{ rows.length }} 个文件</strong
              ><span v-for="(label, k) in labels" :key="k" class="text-ink-soft"
                >{{ label }} {{ rows.filter((r) => r.status === k).length }}</span
              >
            </div>
            <select v-model="project" class="rounded-lg bg-paper p-2" aria-label="按项目筛选">
              <option value="">全部项目</option>
              <option v-for="p in report.affected" :key="p">{{ p }}</option>
            </select>
          </div>
          <p v-if="!rows.length" class="text-ink-soft">两个时间点的文件指纹一致。</p>
          <div v-for="r in rows" :key="r.path" class="flex gap-4 border-t border-line py-2 text-sm">
            <span class="shrink-0" :class="r.status === 'D' ? 'text-ochre' : 'text-accent'">{{
              labels[r.status]
            }}</span><code class="break-all">{{ r.path }}</code>
            <RouterLink
              v-if="r.project !== '.'"
              class="ml-auto shrink-0 hover:text-accent"
              :to="{ path: '/map', query: { project: r.project } }"
              >项目地图 ↗</RouterLink
            >
          </div>
        </section>
        <aside class="sticky top-6 space-y-4">
          <h2 class="font-semibold">基线对应的提交</h2>
          <p
            v-for="point in [
              { at: report.since, id: report.from },
              { at: report.until, id: report.to },
            ]"
            :key="point.at + point.id"
            class="text-sm text-ink-soft"
          >
            {{ new Date(point.at).toLocaleString() }} · {{ point.id.slice(0, 7) }}
          </p>
          <RouterLink
            v-if="report.from !== report.to"
            class="block text-accent"
            :to="{ path: '/git', query: { base: report.from, head: report.to } }"
            >只比较已提交代码 →</RouterLink
          >
          <h2 class="pt-4 font-semibold">建议验证</h2>
          <code v-for="cmd in report.checks" :key="cmd" class="block break-all text-sm">{{
            cmd
          }}</code>
          <p v-if="!report.checks.length" class="text-ink-soft">没有受影响的项目</p>
          <details class="border-t border-line pt-4 text-sm">
            <summary>管理本机基线</summary>
            <p class="my-3">用不同名称保留历史。同名写入会替换旧基线。清理后无法恢复。</p>
            <code>bun run ai:begin 任务名<br>bun run ai:remove {{ base }}</code>
          </details>
        </aside>
      </div>
    </main>
  </div>
</template>
