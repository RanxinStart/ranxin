<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { compareBaselines, errorMessage, fetchActivity, fetchBaselines } from "@/api";
import TaskActivity from "@/components/baselines/TaskActivity.vue";
import type { ActivityDto, BaselineReportDto } from "@/types/aiTasks";

interface Baseline {
  name: string;
  time: number;
}
const activity = ref<ActivityDto>();
const activityError = ref("");
const refreshing = ref(false);
const items = ref<Baseline[]>([]),
  base = ref(""),
  target = ref(""),
  project = ref(""),
  error = ref(""),
  busy = ref(false),
  report = ref<BaselineReportDto>();
const points = computed(() => {
  const data = report.value;
  if (!data) return [];
  return (["before", "after"] as const).map((key) => ({
    key,
    label: key === "before" ? "起点" : "终点",
    at: key === "before" ? data.since : data.until,
    id: key === "before" ? data.from : data.to,
    coverage: data.coverage[key],
    recorded: data.recorded[key],
  }));
});
const labels = { A: "新增", M: "修改", D: "删除" };
const rows = computed(
  () => report.value?.changes.filter((c) => !project.value || c.project === project.value) ?? [],
);
async function load(initial = false, selected?: string) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  report.value = undefined;
  project.value = "";
  try {
    if (initial) {
      items.value = await fetchBaselines();
      base.value = selected ?? (base.value || items.value[0]?.name || "");
      if (selected) target.value = "";
      if (base.value && !items.value.some((item) => item.name === base.value)) {
        base.value = "";
        error.value = "找不到所选基线，可能已被移除。请重新选择起点。";
        return;
      }
      if (target.value && !items.value.some((item) => item.name === target.value)) {
        target.value = "";
        error.value = "找不到终点基线。请重新选择终点后比较。";
        return;
      }
    }
    if (base.value) report.value = await compareBaselines(base.value, target.value);
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
async function refresh() {
  if (refreshing.value || busy.value) return;
  refreshing.value = true;
  activityError.value = "";
  const comparison = load(true);
  try {
    activity.value = await fetchActivity();
  } catch (e) {
    activity.value = undefined;
    activityError.value = errorMessage(e);
  } finally {
    await comparison;
    refreshing.value = false;
  }
}
onMounted(refresh);
</script>
<template>
  <div class="h-full overflow-auto">
    <main class="mx-auto max-w-7xl space-y-6 p-9">
      <header class="flex items-center justify-between">
        <div>
          <h1 class="mb-1 text-3xl font-semibold">AI 任务</h1>
          <p class="text-ink-soft">查看本机队列与检查结果。任务调度和检查执行由命令行完成。</p>
        </div>
        <button type="button" class="btn-quiet" :disabled="refreshing || busy" @click="refresh">
          {{ refreshing ? "刷新中…" : "刷新全部" }}
        </button>
      </header>
      <p v-if="activityError" role="alert" class="text-ochre">{{ activityError }}</p>
      <TaskActivity
        v-else-if="activity"
        :data="activity"
        :busy="busy"
        @compare="load(true, $event)"
      />
      <p v-else role="status">正在读取任务与检查历史…</p>
      <h2 class="text-xl font-semibold">基线比较</h2>
      <div class="flex items-center gap-4">
        <label
          >起点　<select
            v-model="base"
            class="max-w-80 rounded-lg border border-line bg-surface p-2"
            :disabled="busy"
            @change="load()"
          >
            <option v-if="!base" disabled value="">选择基线</option>
            <option v-for="i in items" :key="i.name" :value="i.name">
              {{ i.name }} · {{ new Date(i.time).toLocaleString() }}
            </option>
          </select></label
        >
        <span>→</span>
        <label
          >终点　<select
            v-model="target"
            class="max-w-80 rounded-lg border border-line bg-surface p-2"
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
          <h2 class="font-semibold">基线覆盖</h2>
          <div v-for="point in points" :key="point.key" class="text-sm text-ink-soft">
            <strong class="text-ink">{{ point.label }} · {{ point.id.slice(0, 7) }}</strong>
            · {{ new Date(point.at).toLocaleString() }}
            <p v-if="point.coverage">
              内容哈希 {{ point.recorded - point.coverage.metadataOnly }} / 已记录
              {{ point.recorded }}，
              仅元数据 {{ point.coverage.metadataOnly }}。另跳过 {{ point.coverage.skipped }}，
              链接等 {{ point.coverage.links }}。
            </p>
            <p v-else>旧版基线缺少覆盖统计。</p>
          </div>
          <ul class="space-y-1 text-xs text-ink-soft">
            <li v-for="note in report.limitations" :key="note">{{ note }}</li>
          </ul>
          <RouterLink
            v-if="report.from !== report.to"
            class="block text-accent"
            :to="{ path: '/git', query: { base: report.from, head: report.to } }"
            >只比较已提交代码 →</RouterLink
          >
          <h2 class="pt-4 font-semibold">验证建议 · 未执行</h2>
          <code v-for="cmd in report.checks" :key="cmd" class="block break-all text-sm">{{
            cmd
          }}</code>
          <p v-if="!report.checks.length" class="text-ink-soft">没有受影响的项目</p>
          <details class="border-t border-line pt-4 text-sm">
            <summary>管理本机基线</summary>
            <p class="my-3">省略名称可自动生成 ID。同名写入会被拒绝。清理后无法恢复。</p>
            <code>bun run ai:begin 任务名<br>bun run ai:remove {{ base }}</code>
          </details>
        </aside>
      </div>
    </main>
  </div>
</template>
