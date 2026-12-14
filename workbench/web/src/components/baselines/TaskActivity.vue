<script setup lang="ts">
import { useNow } from "@vueuse/core";
import { computed, ref } from "vue";
import EmptyState from "@/components/base/EmptyState.vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { checkCounts, executionIssue, queueSummary } from "@/lib/aiTasks";
import type { ActivityDto } from "@/types/aiTasks";

const props = defineProps<{ data: ActivityDto; busy: boolean }>();
const emit = defineEmits<{ compare: [baseline: string] }>();
const now = useNow({ interval: 10000 });
const selected = ref("");
const summary = computed(() => queueSummary(props.data));
const result = computed(
  () => props.data.results.find((r) => r.id === selected.value) ?? props.data.results[0],
);
const counts = computed(() => result.value && checkCounts(result.value));
const tasks = computed(() =>
  props.data.tasks.map((task) => ({
    ...task,
    expired:
      task.status === "active" &&
      task.leaseUntil &&
      Date.parse(task.leaseUntil) <= now.value.getTime(),
    latest: props.data.results.find((r) => r.id === task.checkId),
  })),
);
const states = { queued: "排队中", active: "执行中", done: "已完成", cancelled: "已取消" };
const coverage = {
  executed: "范围内已执行",
  unknown: "覆盖未知",
  outside: "范围内无改动",
  unchecked: "范围内未执行",
  none: "暂无检查记录",
};
const origins = { local: "本机", cnb: "CNB", imported: "手动导入，来源未认证" };
const labels = {
  failed: "失败",
  partial: "部分覆盖",
  passed: "通过",
  error: "执行异常",
  "no-changes": "无改动",
  uncovered: "未覆盖",
  unavailable: "环境不可用",
};
const freshness = {
  stale: "结果已过期，当前提交已变化",
  same: "提交相同，未核对执行后的工作树变动",
  unknown: "无法判断当前提交是否匹配",
};
function source(key: string) {
  if (key === "baseline") return "任务基线";
  if (key === "worktree") return "工作树";
  return "提交范围";
}
</script>

<template>
  <div class="grid grid-cols-[minmax(0,4fr)_minmax(0,5fr)] items-start gap-5">
    <section class="panel p-5">
      <header class="flex items-baseline justify-between gap-2">
        <h2 class="text-lg font-semibold">任务队列</h2>
        <span class="text-ink-soft"
          >执行中 {{ summary.active }} · 冲突 {{ summary.conflicting }}</span
        >
      </header>
      <template v-if="summary.total">
        <p class="mt-3 text-sm text-ink-soft">
          <strong class="mr-1 text-xl text-accent tabular-nums"
            >{{ summary.checked }}
            / {{ summary.total }}</strong
          >
          范围内执行过检查的任务 / 队列全部任务
        </p>
        <p class="mb-3 text-xs text-ink-soft">
          按各任务最近一次基线检查统计，含过期结果。只计入变更路径匹配且已执行对应检查的任务，旧记录缺少范围证据时标为未知。
        </p>
        <ul class="max-h-72 overflow-auto">
          <li v-for="task in tasks" :key="task.id" class="space-y-2 border-t border-line py-3">
            <div class="flex items-center justify-between gap-2">
              <code class="break-all font-semibold">{{ task.id }}</code>
              <span class="shrink-0" :class="task.expired ? 'text-ochre' : 'text-ink-soft'">
                {{ task.expired ? "租约到期，待回收" : states[task.status] }}
              </span>
            </div>
            <p v-if="task.conflicts.length" class="break-all text-ochre">
              范围冲突 · {{ task.conflicts.join("、") }}
            </p>
            <div class="flex items-center gap-3 text-sm">
              <span class="break-all text-ink-soft"
                >{{ task.owner || "待分配" }}
                · {{ task.pathCount }} 个路径范围</span
              >
              <button
                v-if="task.baseline"
                type="button"
                class="text-accent hover:underline"
                :disabled="busy"
                @click="emit('compare', task.baseline)"
              >
                比较基线 ↓
              </button>
              <span v-else class="text-ink-soft">无基线</span>
              <button
                v-if="task.latest"
                type="button"
                class="ml-auto text-accent hover:underline"
                @click="selected = task.latest.id"
              >
                {{ task.latest.freshness === "stale" ? "已过期 · " : "" }}
                {{ coverage[task.coverage] ?? "覆盖未知" }} →
              </button>
              <span v-else class="ml-auto text-ink-soft">暂无检查记录</span>
            </div>
          </li>
        </ul>
      </template>
      <EmptyState
        v-else
        class="mt-4"
        title="队列为空"
        description="在仓库根目录使用 bun run ai:task 管理任务。单独创建的基线可在下方比较。"
      />
    </section>
    <section class="panel min-w-0 p-5">
      <header class="flex items-center justify-between gap-2">
        <h2 class="shrink-0 text-lg font-semibold">检查历史</h2>
        <SearchSelect
          v-if="result"
          :model-value="result.id"
          :options="
            data.results.map((r) => ({
              value: r.id,
              label:
                new Date(r.at).toLocaleString() +
                ' · ' +
                source(r.source) +
                ' · ' +
                labels[r.status],
            }))
          "
          aria-label="选择执行记录"
          class="max-w-[72%]"
          @update:model-value="selected = String($event)"
        />
      </header>
      <p v-if="data.invalid" role="alert" class="mt-2 text-ochre">
        已跳过 {{ data.invalid }} 条无效检查记录，统计仅包含有效记录。
      </p>
      <template v-if="result && counts">
        <p class="mt-3 break-all">
          <span v-if="result.source === 'baseline'">整份基线 · </span>
          <strong :class="result.status === 'passed' ? 'text-accent' : 'text-ochre'">{{
            labels[result.status]
          }}</strong>
          · {{ origins[result.origin] }} · {{ result.fileCount }} 个变更路径 ·
          {{ result.baseline ?? source(result.source) }}
          <code v-if="result.to"> · {{ result.to.slice(0, 7) }}</code>
        </p>
        <p
          class="mt-1 text-xs"
          :class="result.freshness === 'same' ? 'text-ink-soft' : 'text-ochre'"
        >
          {{ freshness[result.freshness] }}
        </p>
        <p v-if="result.status === 'error'" class="mt-2 text-ochre">
          {{ executionIssue(result) }} <code v-if="result.errorCode">{{ result.errorCode }}</code>
        </p>
        <p v-if="result.evidence" class="mt-2 break-all text-sm text-ink-soft">
          任务 <code>{{ result.evidence.taskId }}</code> 范围内匹配
          {{ result.evidence.matchedFiles }} / {{ result.fileCount }} 个变更路径，
          对应已执行检查 {{ result.evidence.checkIndexes.length }} 项。
        </p>
        <p v-else-if="result.baseline?.startsWith('queue-')" class="mt-2 text-ochre">
          此记录缺少任务范围证据，任务覆盖未知。
        </p>
        <template v-if="counts.total">
          <p class="my-3 text-sm text-ink-soft">
            <strong class="mr-1 text-xl tabular-nums text-accent"
              >{{ counts.executed }}
              / {{ counts.total }}</strong
            >
            本次已执行 / 全部检查项 · 通过 {{ counts.passed }} · 失败 {{ counts.failed }}
            · 未覆盖 {{ counts.uncovered }} · 环境不可用 {{ counts.unavailable }}
          </p>
          <ul class="max-h-56 overflow-auto">
            <li
              v-for="(item, index) in result.checks"
              :key="`${result.id}-${index}`"
              class="grid grid-cols-[6rem_1fr] gap-2 border-t border-line py-2 text-sm"
            >
              <span :class="item.status === 'passed' ? 'text-accent' : 'text-ochre'">{{
                labels[item.status]
              }}</span>
              <div class="break-all">
                <code>{{ item.project }}</code>
                <code v-if="item.action"> · {{ item.action }}</code>
                <span v-if="result.evidence?.checkIndexes.includes(index)" class="text-accent">
                  · 任务范围内</span
                >
                <span v-if="item.exitCode != null"> · 退出码 {{ item.exitCode }}</span>
                <p class="text-ink-soft">{{ item.reason }}</p>
              </div>
            </li>
          </ul>
        </template>
        <p v-else class="mt-3 text-ink-soft">此记录没有检查项，无法计算执行比例。</p>
      </template>
      <EmptyState
        v-else
        class="mt-4"
        title="暂无执行记录"
        description="运行 bun run check:changed 后刷新。仅预览计划不会产生执行记录。"
      />
    </section>
  </div>
</template>
