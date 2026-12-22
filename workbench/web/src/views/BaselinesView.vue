<script setup lang="ts">
import { RefreshCw } from "@lucide/vue";
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { compareBaselines, errorMessage, fetchBaselines } from "@/api";
import CoordinationBoard from "@/components/baselines/CoordinationBoard.vue";
import TaskActivity from "@/components/baselines/TaskActivity.vue";
import TaskInboxActions from "@/components/baselines/TaskInboxActions.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { useTaskActivity } from "@/composables/useTaskActivity";
import type { BaselineReportDto } from "@/types/aiTasks";

interface Baseline {
  name: string;
  time: number;
}
const route = useRoute();
const panels = { queue: "任务队列", manual: "协作记录", compare: "基线比较" };
const panel = ref<keyof typeof panels>(route.query.manual ? "manual" : "queue");
const board = ref<InstanceType<typeof CoordinationBoard>>();
const comparison = ref<HTMLElement>();
watch(
  [() => route.query.manual, () => route.query.task, () => route.query.activity],
  ([manual, task]) => {
    panel.value = task ? "queue" : manual ? "manual" : "queue";
  },
  { immediate: true },
);
function switchPanel(key: keyof typeof panels) {
  panel.value = key;
  if (key === "compare" && !report.value && !busy.value) void load(true);
}
async function compareTask(name: string) {
  if (busy.value) return;
  panel.value = "compare";
  void load(true, name);
  await nextTick();
  comparison.value?.scrollTo({ top: 0 });
  comparison.value?.focus({ preventScroll: true });
}
const { activity, activityError, refreshActivity } = useTaskActivity();
const refreshing = ref(false);
const items = ref<Baseline[]>([]),
  base = ref(""),
  target = ref(""),
  project = ref(""),
  error = ref(""),
  busy = ref(false),
  report = ref<BaselineReportDto>();
const options = computed(() =>
  items.value.map((i) => ({
    value: i.name,
    label: i.name + " · " + new Date(i.time).toLocaleString(),
  })),
);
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
  const coordination = board.value?.refresh();
  const reload = panel.value === "compare" || report.value ? load(true) : undefined;
  try {
    await Promise.all([refreshActivity(), coordination, reload]);
  } finally {
    refreshing.value = false;
  }
}
onMounted(refresh);
</script>
<template>
  <AppWorkspace label="AI 任务" :scroll="false">
    <template #toolbar>
      <fieldset
        aria-label="任务视图"
        class="flex rounded-lg border border-line bg-paper-deep/60 p-0.5 text-xs"
      >
        <button
          v-for="(title, key) in panels"
          :key="key"
          type="button"
          class="rounded-md px-2 py-1 text-ink-soft hover:text-ink aria-pressed:bg-surface aria-pressed:font-medium aria-pressed:text-accent aria-pressed:shadow-sm @min-[500px]/app:px-3"
          :aria-pressed="panel === key"
          @click="switchPanel(key)"
        >
          {{ title }}
        </button>
      </fieldset>
      <TaskInboxActions
        v-if="panel === 'queue'"
        class="order-3 basis-full @min-[540px]/app:order-0 @min-[540px]/app:ml-1.5 @min-[540px]/app:basis-auto"
      />
      <button
        type="button"
        aria-label="刷新任务与已加载的记录"
        class="btn-quiet ml-auto"
        :disabled="refreshing || busy"
        @click="refresh"
      >
        <RefreshCw
          :size="14"
          :class="{ 'motion-safe:animate-spin': refreshing }"
          aria-hidden="true"
        />
        <span class="hidden @min-[390px]/app:inline">{{ refreshing ? "刷新中…" : "刷新" }}</span>
      </button>
    </template>
    <div v-show="panel === 'queue'" class="flex h-full min-h-0 min-w-0 flex-col">
      <p v-if="activityError" role="alert" class="p-4 text-ochre">{{ activityError }}</p>
      <div v-else-if="activity" class="min-h-0 flex-1">
        <TaskActivity :data="activity" :busy="busy" @compare="compareTask" />
      </div>
      <p v-else role="status" class="p-4 text-ink-soft">正在读取任务…</p>
    </div>
    <div v-show="panel === 'manual'" class="h-full min-w-0 overflow-auto">
      <CoordinationBoard ref="board" :comparing="busy" @compare="compareTask" />
    </div>
    <section
      ref="comparison"
      v-show="panel === 'compare'"
      tabindex="-1"
      aria-label="基线比较"
      class="h-full overflow-auto outline-none"
    >
      <div
        class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 border-b border-line bg-paper/40 p-3 @min-[560px]/app:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto]"
      >
        <div class="grid min-w-0 gap-1">
          <span class="text-xs text-ink-soft">起点</span>
          <SearchSelect
            v-model="base"
            :disabled="busy"
            :options="options"
            aria-label="起点基线"
            placeholder="选择基线"
            class="w-full"
            @change="load()"
          />
        </div>
        <span class="pb-2 text-ink-soft">→</span>
        <div class="grid min-w-0 gap-1">
          <span class="text-xs text-ink-soft">终点</span>
          <SearchSelect
            v-model="target"
            :disabled="busy"
            :options="[{ value: '', label: '当前工作区' }, ...options]"
            aria-label="终点基线"
            class="w-full"
            @change="load()"
          />
        </div>
        <button
          type="button"
          class="btn col-span-full justify-self-end @min-[560px]/app:col-span-1"
          :disabled="busy"
          @click="load(!base)"
        >
          重新比较
        </button>
      </div>
      <p v-if="error" role="alert" class="p-4 text-ochre">{{ error }}</p>
      <p v-else-if="busy" role="status" class="p-4 text-ink-soft">正在核对文件指纹…</p>
      <p v-else-if="!items.length" class="p-4 text-ink-soft">
        还没有基线。在仓库根目录运行 bun run ai:begin 任务名 后重新比较。
      </p>
      <div v-else-if="report" class="grid @min-[780px]/app:grid-cols-[minmax(0,1fr)_17rem]">
        <section class="min-w-0 p-3">
          <div class="mb-4 flex flex-wrap gap-3 items-center justify-between">
            <div class="flex flex-wrap gap-3 text-xs">
              <strong>{{ rows.length }} 个文件</strong
              ><span v-for="(label, k) in labels" :key="k" class="text-ink-soft"
                >{{ label }} {{ rows.filter((r) => r.status === k).length }}</span
              >
            </div>
            <SearchSelect
              v-model="project"
              :options="[
                { value: '', label: '全部项目' },
                ...report.affected.map((p) => ({ value: p, label: p })),
              ]"
              aria-label="按项目筛选"
              class="max-w-60"
            />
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
        <aside
          class="min-w-0 space-y-3 break-all border-t border-line bg-paper/40 p-3 text-xs @min-[780px]/app:border-t-0 @min-[780px]/app:border-l"
        >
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
    </section>
  </AppWorkspace>
</template>
