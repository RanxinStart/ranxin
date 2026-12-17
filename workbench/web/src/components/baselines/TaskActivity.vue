<script setup lang="ts">
import { useNow } from "@vueuse/core";
import { computed, nextTick, ref, watch } from "vue";
import EmptyState from "@/components/base/EmptyState.vue";
import TaskCheckHistory from "@/components/baselines/TaskCheckHistory.vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { leaseExpired, queueSummary, recentTasks } from "@/lib/aiTasks";
import { formatDateTime } from "@/lib/format";
import type { ActivityDto } from "@/types/aiTasks";

const props = defineProps<{ data: ActivityDto; busy: boolean }>();
const emit = defineEmits<{ compare: [baseline: string] }>();
const now = useNow({ interval: 10000 });
const selected = ref("");
const summary = computed(() => queueSummary(props.data, now.value.getTime()));
const result = computed(() => props.data.results.find((r) => r.id === selected.value));
const ordered = computed(() => recentTasks(props.data.tasks));

const tasks = computed(() =>
  ordered.value.map((task) => ({
    ...task,
    expired: leaseExpired(task, now.value.getTime()),
    latest: props.data.results.find((r) => r.id === task.checkId),
  })),
);
const states = { queued: "排队中", active: "执行中", done: "已完成", cancelled: "已取消" };
const statusOptions = [
  { value: "" as const, label: "全部状态" },
  ...Object.entries(states).map(([value, label]) => ({
    value: value as keyof typeof states,
    label,
  })),
];
const queued = computed(() => tasks.value.filter((t) => t.status === "queued").length);
const query = ref("");
const filter = ref<"" | keyof typeof states>("");
const history = ref<HTMLElement>();
const queue = ref<HTMLElement>();
const visible = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase();
  return tasks.value.filter(
    (task) =>
      (!filter.value || task.status === filter.value) &&
      [task.id, task.displayName, task.summary, task.owner]
        .join(" ")
        .toLocaleLowerCase()
        .includes(needle),
  );
});
watch([query, filter], () => queue.value?.scrollTo({ top: 0 }));
function resetFilter() {
  query.value = "";
  filter.value = "";
}
const trigger = ref<HTMLElement>();
async function inspect(event: MouseEvent, id?: string) {
  if (!id) return;
  trigger.value = event.currentTarget as HTMLElement;
  selected.value = id;
  await nextTick();
  history.value?.focus({ preventScroll: true });
}
async function closeHistory() {
  selected.value = "";
  await nextTick();
  trigger.value?.focus({ preventScroll: true });
}
watch(
  () => result.value?.id,
  () => history.value?.scrollTo({ top: 0 }),
);
const coverage = {
  executed: "范围内已执行",
  unknown: "覆盖未知",
  outside: "范围内无改动",
  unchecked: "范围内未执行",
  none: "暂无验证记录",
};
</script>

<template>
  <div
    class="grid h-full grid-cols-1 grid-rows-1 text-[13px]"
    :class="{ '@min-[760px]/app:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]': result }"
  >
    <section
      class="min-h-0 min-w-0 flex-col border-line bg-paper/50"
      :class="result ? 'hidden @min-[760px]/app:flex @min-[760px]/app:border-r' : 'flex'"
      aria-label="任务队列"
    >
      <header class="shrink-0 border-b border-line p-3 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-1.5">
          <h2 class="font-semibold">执行中 {{ summary.active }} · 排队中 {{ queued }}</h2>
          <span v-if="summary.conflicting" class="text-ochre">冲突 {{ summary.conflicting }}</span>
          <span v-if="summary.total" class="ml-auto text-ink-soft">最近更新优先</span>
          <button
            v-if="data.results.length"
            type="button"
            class="rounded-md px-2 py-1 text-accent hover:bg-accent-soft"
            :aria-expanded="!!result"
            @click="result ? closeHistory() : inspect($event, data.results[0]?.id)"
          >
            验证记录 · {{ data.results.length }}
          </button>
        </div>
        <p v-if="data.invalid && !result" role="alert" class="mt-2 text-ochre">
          已跳过 {{ data.invalid }} 条无效验证记录。
        </p>
        <div v-if="summary.total" class="mt-2 flex items-center gap-1">
          <input
            v-model="query"
            aria-label="搜索任务"
            type="search"
            class="field min-w-0 flex-1 py-1.5"
            placeholder="搜索任务名、简述、ID 或执行方"
          >
          <SearchSelect
            v-model="filter"
            size="compact"
            aria-label="按任务状态筛选"
            :options="statusOptions"
          />
        </div>
      </header>
      <template v-if="summary.total">
        <ul
          v-if="visible.length"
          ref="queue"
          class="min-h-0 flex-1 divide-y divide-line overflow-auto"
        >
          <li
            v-for="task in visible"
            :key="task.id"
            class="space-y-1.5 px-3 py-2.5 hover:bg-surface"
            :class="{ 'bg-accent-soft/65': result && result.id === task.checkId }"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0 break-all">
                <strong v-if="task.displayName" class="block">{{ task.displayName }}</strong>
                <code :class="task.displayName ? 'text-xs text-ink-soft' : 'font-semibold'">{{
                  task.id
                }}</code>
              </div>
              <span
                class="shrink-0 rounded-md px-1.5 py-0.5 text-xs"
                :class="
                  task.expired
                    ? 'bg-ochre/10 text-ochre'
                    : task.status === 'active'
                      ? 'bg-accent-soft text-accent'
                      : 'bg-paper-deep text-ink-soft'
                "
              >
                {{ task.expired ? "租约到期，待回收" : states[task.status] }}
              </span>
            </div>
            <p v-if="task.summary" class="break-words leading-relaxed">{{ task.summary }}</p>
            <p v-if="task.conflicts.length" class="break-all text-ochre">
              范围冲突 · {{ task.conflicts.join("、") }}
            </p>
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <time
                v-if="task.updatedAt"
                class="tabular-nums text-ink-soft"
                :datetime="task.updatedAt"
                :title="new Date(task.updatedAt).toLocaleString()"
                >{{ formatDateTime(task.updatedAt) }}
                更新</time
              >
              <span class="break-all text-ink-soft"
                >{{ task.owner || "待分配" }}
                · {{ task.readOnly ? "只读任务" : `${task.pathCount} 个路径范围` }}</span
              >
              <button
                v-if="task.baseline"
                type="button"
                class="text-accent hover:underline"
                :disabled="busy"
                @click="emit('compare', task.baseline)"
              >
                比较基线
              </button>
              <span v-else-if="!task.readOnly" class="text-ink-soft">无基线</span>
              <button
                v-if="task.latest"
                type="button"
                class="ml-auto text-accent hover:underline"
                :aria-pressed="result?.id === task.latest.id"
                @click="inspect($event, task.latest.id)"
              >
                {{ task.latest.freshness === "stale" ? "已过期 · " : "" }}
                {{ coverage[task.coverage] ?? "覆盖未知" }} →
              </button>
            </div>
          </li>
        </ul>
        <div v-else class="flex-1 p-4 text-center text-ink-soft">
          没有匹配的任务。<button type="button" class="text-accent" @click="resetFilter">
            清除筛选
          </button>
        </div>
        <details class="shrink-0 border-t border-line px-3 py-2 text-xs text-ink-soft">
          <summary class="cursor-pointer">
            显示 {{ visible.length }} / {{ summary.total }} · 范围内执行过检查
            {{ summary.checked }} / {{ summary.total }}
          </summary>
          <p class="mt-1">
            按各任务最近一次基线检查统计，含过期结果。只计入变更路径匹配且已执行对应检查的任务，旧记录缺少范围证据时标为未知。
          </p>
        </details>
      </template>
      <EmptyState
        v-else
        class="mt-4"
        title="队列为空"
        description="在仓库根目录使用 bun run ai:task 管理任务。单独创建的基线可在「基线比较」中查看。"
      />
    </section>
    <section
      v-if="result"
      ref="history"
      tabindex="-1"
      aria-label="验证记录"
      class="min-h-0 min-w-0 overflow-auto px-3 pb-3 outline-none"
    >
      <TaskCheckHistory
        :data="data"
        :result="result"
        @select="selected = $event"
        @close="closeHistory"
      />
    </section>
  </div>
</template>
