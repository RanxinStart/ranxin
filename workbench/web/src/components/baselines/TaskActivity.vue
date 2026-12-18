<script setup lang="ts">
import {
  ChevronLeft,
  CircleCheck,
  CircleMinus,
  Clock3,
  FileCheck2,
  ListTodo,
  Search,
  Workflow,
} from "@lucide/vue";
import { useNow } from "@vueuse/core";
import { computed, nextTick, ref, watch } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import TaskCheckHistory from "@/components/baselines/TaskCheckHistory.vue";
import { leaseExpired, queueSummary, recentTasks } from "@/lib/aiTasks";
import { formatDateTime } from "@/lib/format";
import type { ActivityDto } from "@/types/aiTasks";
import TaskInspector from "./TaskInspector.vue";

const props = defineProps<{ data: ActivityDto; busy: boolean }>();
const emit = defineEmits<{ compare: [baseline: string] }>();
const now = useNow({ interval: 10000 });
const states = {
  active: { label: "执行中", icon: Workflow, color: "text-accent" },
  queued: { label: "排队中", icon: Clock3, color: "text-ochre" },
  done: { label: "已完成", icon: CircleCheck, color: "text-ink-soft" },
  cancelled: { label: "已取消", icon: CircleMinus, color: "text-ink-soft" },
} as const;
type Status = keyof typeof states;
const filters = ["all", "active", "queued", "done", "cancelled"] as const;
const query = ref("");
const filter = ref<(typeof filters)[number]>("all");
const taskId = ref("");
const checkId = ref("");
const queue = ref<HTMLElement>();
const details = ref<HTMLElement>();
const back = ref<HTMLElement>();
const historyTrigger = ref<HTMLElement>();
const taskTrigger = ref<HTMLElement>();

const summary = computed(() => queueSummary(props.data, now.value.getTime()));
const counts = computed(() => {
  const result = { all: props.data.tasks.length, active: 0, queued: 0, done: 0, cancelled: 0 };
  for (const task of props.data.tasks) result[task.status]++;
  return result;
});
const ordered = computed(() => recentTasks(props.data.tasks));
const visible = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase();
  return ordered.value.filter(
    (task) =>
      (filter.value === "all" || task.status === filter.value) &&
      [task.id, task.displayName, task.summary, task.owner]
        .join(" ")
        .toLocaleLowerCase()
        .includes(needle),
  );
});
const task = computed(() => visible.value.find((item) => item.id === taskId.value));
const result = computed(() => props.data.results.find((item) => item.id === checkId.value));
const latest = computed(() => props.data.results.find((item) => item.id === task.value?.checkId));
function resetFilter() {
  query.value = "";
  filter.value = "all";
}
watch([query, filter], () => {
  if (!task.value) taskId.value = "";
  queue.value?.scrollTo({ top: 0 });
});
watch(
  () => result.value?.id,
  () => details.value?.scrollTo({ top: 0 }),
);
function statusText(status: Status, expired: boolean) {
  return expired ? "租约到期，待回收" : states[status].label;
}
async function openTask(event: MouseEvent, id: string) {
  taskTrigger.value = event.currentTarget as HTMLElement;
  taskId.value = id;
  checkId.value = "";
  await nextTick();
  details.value?.scrollTo({ top: 0 });
  if (back.value?.getClientRects().length) details.value?.focus({ preventScroll: true });
}
async function closeTask() {
  taskId.value = "";
  await nextTick();
  taskTrigger.value?.focus({ preventScroll: true });
}
async function openHistory(id?: string) {
  if (!id) return;
  historyTrigger.value =
    document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  checkId.value = id;
  await nextTick();
  details.value?.focus({ preventScroll: true });
}
async function closeHistory() {
  checkId.value = "";
  await nextTick();
  historyTrigger.value?.focus({ preventScroll: true });
}
</script>

<template>
  <div
    class="grid h-full min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)] text-[13px] @min-[740px]/app:grid-cols-[minmax(16rem,2fr)_minmax(0,3fr)]"
  >
    <section
      class="min-h-0 min-w-0 flex-col border-line bg-paper/65 @min-[740px]/app:border-r"
      :class="task || result ? 'hidden @min-[740px]/app:flex' : 'flex'"
      aria-label="任务队列"
    >
      <header class="shrink-0 space-y-2 border-b border-line px-2.5 py-2">
        <label
          class="field flex min-w-0 items-center gap-2 px-2 py-1.5 focus-within:ring-1 focus-within:ring-accent"
        >
          <Search :size="14" class="shrink-0 text-ink-soft" aria-hidden="true" />
          <input
            v-model="query"
            aria-label="搜索任务"
            type="search"
            class="w-full min-w-0 bg-transparent outline-none"
            placeholder="搜索任务"
          >
        </label>
        <fieldset class="flex flex-wrap gap-1" aria-label="任务状态">
          <button
            v-for="key in filters"
            :key="key"
            type="button"
            class="rounded-md px-1.5 py-1 text-xs text-ink-soft hover:bg-paper-deep focus-visible:outline-2 focus-visible:outline-accent aria-pressed:bg-accent-soft aria-pressed:font-semibold aria-pressed:text-accent"
            :aria-pressed="filter === key"
            @click="filter = key"
          >
            {{ key === "all" ? "全部" : states[key].label }}
            <span class="tabular-nums">{{ counts[key] }}</span>
          </button>
        </fieldset>
      </header>
      <ul v-if="visible.length" ref="queue" class="min-h-0 flex-1 space-y-0.5 overflow-auto p-1.5">
        <li v-for="item in visible" :key="item.id">
          <button
            type="button"
            class="grid min-h-10 w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left hover:bg-paper-deep focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-pressed:border-accent/25 aria-pressed:bg-accent-soft"
            :aria-pressed="task?.id === item.id"
            @click="openTask($event, item.id)"
          >
            <component
              :is="states[item.status].icon"
              :size="15"
              :class="states[item.status].color"
              aria-hidden="true"
            />
            <span class="min-w-0">
              <strong class="block truncate font-medium">{{ item.displayName || item.id }}</strong>
              <span v-if="item.summary" class="block truncate text-xs text-ink-soft">{{
                item.summary
              }}</span>
            </span>
            <span class="text-right text-[11px] text-ink-soft">
              <span
                class="block"
                :class="item.conflicts.length ? 'text-ochre' : states[item.status].color"
              >
                {{
                  item.conflicts.length
                    ? "范围冲突"
                    : statusText(item.status, leaseExpired(item, now.getTime()))
                }}
              </span>
              <time class="block tabular-nums" :datetime="item.updatedAt">{{
                formatDateTime(item.updatedAt)
              }}</time>
            </span>
          </button>
        </li>
      </ul>
      <div
        v-else
        class="grid flex-1 content-center justify-items-center gap-2 px-3 text-center text-ink-soft"
      >
        <ListTodo :size="23" aria-hidden="true" />
        <p>{{ counts.all ? "没有符合筛选的任务" : "暂无任务" }}</p>
        <AppButton v-if="counts.all" size="sm" variant="ghost" @click="resetFilter"
          >清除筛选</AppButton
        >
      </div>
      <footer
        class="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-t border-line px-2.5 py-1 text-xs text-ink-soft"
      >
        <span>{{ visible.length }} 项 · 最近更新优先</span>
        <span v-if="summary.conflicting" class="text-ochre">冲突 {{ summary.conflicting }}</span>
        <AppButton
          v-if="data.results.length"
          class="ml-auto"
          size="sm"
          variant="ghost"
          @click="openHistory(data.results[0]?.id)"
        >
          <FileCheck2 :size="14" aria-hidden="true" />
          验证记录
        </AppButton>
        <span v-if="data.invalid" class="basis-full text-ochre" role="alert"
          >已跳过 {{ data.invalid }} 条无效验证记录。</span
        >
      </footer>
    </section>
    <section
      ref="details"
      tabindex="-1"
      aria-label="任务详情"
      class="min-h-0 min-w-0 overflow-auto bg-surface/60 outline-none"
      :class="task || result ? '' : 'hidden @min-[740px]/app:block'"
    >
      <div v-if="result" class="px-3 pb-3">
        <TaskCheckHistory
          :data="data"
          :result="result"
          @select="checkId = $event"
          @close="closeHistory"
        />
      </div>
      <template v-else-if="task">
        <header
          class="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-surface px-3 py-2"
        >
          <button
            ref="back"
            type="button"
            class="btn-quiet shrink-0 @min-[740px]/app:hidden"
            @click="closeTask"
          >
            <ChevronLeft :size="15" aria-hidden="true" />
            返回
          </button>
          <span class="text-xs font-semibold text-ink-soft">任务详情</span>
        </header>
        <TaskInspector
          :task="task"
          :latest="latest"
          :active-count="counts.active"
          :busy="busy"
          :status-label="statusText(task.status, leaseExpired(task, now.getTime()))"
          :status-color="states[task.status].color"
          :status-icon="states[task.status].icon"
          @compare="emit('compare', $event)"
          @history="openHistory"
        />
      </template>
      <div
        v-else
        class="grid h-full content-center justify-items-center gap-2 p-4 text-center text-ink-soft"
      >
        <ListTodo :size="26" aria-hidden="true" />
        <p>选择一项任务查看详情</p>
      </div>
    </section>
  </div>
</template>
