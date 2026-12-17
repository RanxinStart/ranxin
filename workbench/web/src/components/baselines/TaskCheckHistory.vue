<script setup lang="ts">
import { computed } from "vue";
import EmptyState from "@/components/base/EmptyState.vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { checkCounts, executionIssue } from "@/lib/aiTasks";
import type { ActivityDto, CheckResultDto } from "@/types/aiTasks";

const props = defineProps<{ data: ActivityDto; result: CheckResultDto | undefined }>();
const emit = defineEmits<{ select: [id: string] }>();
const counts = computed(() => props.result && checkCounts(props.result));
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
  <header
    class="sticky top-0 flex items-center justify-between gap-2 border-b border-line bg-surface py-2"
  >
    <h2 class="shrink-0 text-sm font-semibold">检查历史</h2>
    <SearchSelect
      v-if="result"
      :model-value="result.id"
      :options="
        data.results.map((r) => ({
          value: r.id,
          label:
            new Date(r.at).toLocaleString() + ' · ' + source(r.source) + ' · ' + labels[r.status],
        }))
      "
      aria-label="选择执行记录"
      class="min-w-0 max-w-[72%]"
      @update:model-value="emit('select', String($event))"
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
    <p class="mt-1 text-xs" :class="result.freshness === 'same' ? 'text-ink-soft' : 'text-ochre'">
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
      <ul class="divide-y divide-line border-t border-line">
        <li
          v-for="(item, index) in result.checks"
          :key="`${result.id}-${index}`"
          class="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 py-2 text-[13px]"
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
</template>
