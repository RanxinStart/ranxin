<script setup lang="ts">
import { ChevronsRight, GitBranch, Server, Workflow } from "@lucide/vue";
import { useAsyncState, useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { computed, inject, type Ref, ref, watch } from "vue";
import { fetchActivity } from "@/api";
import { fault, status, useServices } from "@/components/services/api";
import { useWindowCommands } from "@/composables/useWindowCommands";
import { queueSummary } from "@/lib/aiTasks";
import type { ProjectMap } from "@/types/map";

const requestWindow = useWindowCommands();
const map = inject<Ref<ProjectMap | undefined>>("v5Map", ref());

const { data, offline, last } = useServices();
const {
  state: activity,
  error,
  execute,
  isLoading,
} = useAsyncState(fetchActivity, undefined, { resetOnExecute: false });
const visibility = useDocumentVisibility();
function reload() {
  if (visibility.value === "visible" && !isLoading.value) void execute();
}
useIntervalFn(reload, 30000);
watch(visibility, reload);
const highlights = computed(() => {
  const nodes = map.value?.nodes.filter((n) => n.state !== "archived");
  const changed = nodes?.filter((n) => n.changes > 0);
  const count = changed?.reduce((sum, n) => sum + n.changes, 0);
  const issues = data.value.services.filter(fault).length;
  const running = data.value.services.filter((s) => status(s) === "running").length;
  const summary = activity.value && queueSummary(activity.value);
  const queued = activity.value?.tasks.filter((t) => t.status === "queued").length;
  return [
    {
      title: "服务状态",
      icon: Server,
      accent: !offline.value && !!issues,
      to: issues ? "/services?filter=issues" : "/services",
      detail: offline.value
        ? "服务状态不可用"
        : !last.value
          ? "正在读取…"
          : issues
            ? `${issues} 项待检查 · ${running} 项运行中`
            : `${running} 项运行中 · ${data.value.services.length} 项已登记`,
    },
    {
      title: "项目变更",
      icon: GitBranch,
      to: "/git",
      detail: !changed
        ? "尚无项目数据"
        : changed.length
          ? `${changed.length} 个项目 · ${count} 项变更`
          : "暂无已知变更",
    },
    {
      title: "任务队列",
      icon: Workflow,
      to: "/baselines",
      accent: !error.value && !!summary?.conflicting,
      detail: error.value
        ? "队列读取失败"
        : !summary
          ? "正在读取…"
          : summary.conflicting
            ? `${summary.conflicting} 项冲突待确认`
            : `${queued} 项排队 · ${summary.active} 项执行中`,
    },
  ];
});
</script>
<template>
  <section aria-label="全部项目动态">
    <h2 class="mb-3 flex items-baseline gap-3 text-base font-semibold">
      工作动态<span class="text-xs font-normal text-ink-soft">全部项目</span>
    </h2>
    <div
      class="grid divide-y divide-ink/10 rounded-2xl border border-surface/70 bg-surface/55 px-3 shadow-[0_6px_32px_#36335e08] backdrop-blur-md @min-[480px]:grid-cols-3 @min-[480px]:divide-x @min-[480px]:divide-y-0 @min-[480px]:px-0 @min-[480px]:py-3"
    >
      <button
        type="button"
        v-for="item in highlights"
        :key="item.title"
        @click="requestWindow({ type: 'open', target: item.to })"
        class="group flex min-h-14 text-left items-center gap-2.5 rounded-md p-1.5 hover:text-accent @min-[480px]:flex-wrap @min-[480px]:px-[1.4cqw]"
      >
        <component
          :is="item.icon"
          :size="17"
          :class="item.accent ? 'text-ochre' : 'text-ink-soft'"
        />
        <strong class="text-[13px] font-semibold">{{ item.title }}</strong>
        <span
          :class="item.accent ? 'text-ochre' : 'text-ink-soft'"
          class="ml-auto text-xs @min-[480px]:order-last @min-[480px]:w-full @min-[740px]:text-[13px]"
          >{{
            item.detail
          }}</span
        >
        <ChevronsRight
          class="hidden text-ink-soft/60 group-hover:text-accent @min-[480px]:ml-auto @min-[480px]:block"
          :size="14"
        />
      </button>
    </div>
  </section>
</template>
