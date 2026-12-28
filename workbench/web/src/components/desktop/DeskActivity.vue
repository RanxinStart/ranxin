<script setup lang="ts">
import { ChevronRight, GitBranch, Server, Sparkles } from "@lucide/vue";
import { useDocumentVisibility, useEventListener, useIntervalFn, useNow } from "@vueuse/core";
import { computed, inject, type Ref, ref, watch } from "vue";
import DeskOnlineActivity from "@/components/desktop/DeskOnlineActivity.vue";
import DeskScriptActivity from "@/components/desktop/DeskScriptActivity.vue";
import { fault, labels, status, useServices } from "@/components/services/api";
import { useTaskActivity } from "@/composables/useTaskActivity";
import { useWindowCommands } from "@/composables/useWindowCommands";
import { taskPreview } from "@/lib/aiTasks";
import type { ProjectMap } from "@/types/map";
import { activityDetailTarget, previewGroup } from "./activityPreview";

const requestWindow = useWindowCommands();
let requestSequence = 0;
function openEntry(path: Parameters<typeof activityDetailTarget>[0], id: string) {
  requestWindow({
    type: "open",
    target: activityDetailTarget(path, id, `${Date.now()}-${++requestSequence}`),
  });
}
const map = inject<Ref<ProjectMap | undefined>>("v5Map", ref());
const mapError = inject<Ref<string>>("v5MapError", ref(""));
const refreshMap = inject<() => Promise<void>>("v5RefreshMap");
const { data, offline, last } = useServices();
const { activity, activityError } = useTaskActivity();
const visibility = useDocumentVisibility();
function reloadMap() {
  if (visibility.value === "visible") void refreshMap?.();
}
useIntervalFn(reloadMap, 30000);
useEventListener("focus", reloadMap);
watch(visibility, reloadMap);

const now = useNow({ scheduler: (update) => useIntervalFn(update, 10000) });
const tasks = computed(() => taskPreview(activity.value?.tasks ?? [], now.value.getTime()));
const highlights = computed(() => {
  const changed = map.value?.nodes.filter((n) => n.state !== "archived" && n.changes > 0) ?? [];
  const issues = data.value.services.filter(fault);
  const running = data.value.services.filter((s) => status(s) === "running" && !fault(s));
  const { active, queued, expired, conflicting } = tasks.value;
  const warnings = [expired && `${expired} 项已过期`, conflicting && `${conflicting} 项冲突`]
    .filter(Boolean)
    .join(" · ");
  return [
    {
      title: "AI 任务",
      empty: "当前没有执行中或排队的任务。",
      icon: Sparkles,
      to: "/baselines" as const,
      message: activityError.value ? "任务读取失败" : !activity.value ? "正在读取…" : "",
      warning: warnings,
      groups: [
        previewGroup("执行中", active, (t) => t.displayName || t.id),
        previewGroup("排队中", queued, (t) => t.displayName || t.id),
      ],
    },
    {
      title: "服务状态",
      empty: "当前没有运行中或待检查的服务。",
      icon: Server,
      to: "/services" as const,
      message: offline.value ? "服务状态不可用" : !last.value ? "正在读取…" : "",
      groups: [
        previewGroup("运行中", running, (s) => s.name),
        previewGroup(
          "待检查",
          issues,
          (s) => s.name,
          (s) => (status(s) === "running" ? "探测异常" : labels[status(s)]),
        ),
      ],
    },
    {
      title: "项目变更",
      empty: "当前没有项目变更。",
      icon: GitBranch,
      to: "/git" as const,
      message: mapError.value ? "项目读取失败" : !map.value ? "正在读取…" : "",
      groups: [
        previewGroup(
          "有变更",
          changed,
          (n) => n.name,
          (n) => `${n.changes} 项`,
          6,
        ),
      ],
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
      class="grid divide-y divide-ink/10 rounded-2xl border border-surface/70 bg-surface/55 px-3 shadow-[0_6px_32px_#36335e08] backdrop-blur-md @min-[480px]:grid-cols-[1.15fr_1fr_1fr] @min-[480px]:divide-x @min-[480px]:divide-y-0 @min-[480px]:px-0 @min-[480px]:py-3"
    >
      <article
        v-for="item in highlights"
        :key="item.title"
        :data-activity="item.title"
        class="min-w-0 px-1.5 py-3 text-xs @min-[480px]:px-[clamp(10px,2cqw,20px)] @min-[480px]:py-0"
      >
        <h3>
          <button
            type="button"
            :aria-label="item.title + '详情'"
            class="group flex h-6 w-full items-center gap-1.5 rounded-md text-[13px] font-semibold hover:text-accent"
            @click="requestWindow({ type: 'open', target: item.to })"
          >
            <component :is="item.icon" :size="15" class="text-ink-soft group-hover:text-accent" />
            {{ item.title }}
            <span
              class="ml-auto flex items-center text-xs font-normal text-ink-soft group-hover:text-accent"
            >
              详情<ChevronRight :size="13" />
            </span>
          </button>
        </h3>
        <p v-if="item.message" role="status" class="mt-2 text-ink-soft">{{ item.message }}</p>
        <template v-else>
          <p
            v-if="!item.groups.some((group) => group.total)"
            data-activity-empty
            class="mt-2 border-l-2 border-line pl-2 py-0.5 text-xs leading-5 text-ink-soft"
          >
            {{ item.empty }}
          </p>
          <div
            v-else
            v-for="group in item.groups"
            :key="group.label"
            :data-group="group.label"
            class="mt-2"
          >
            <h4
              class="flex items-center gap-1.5 font-medium leading-5 text-ink-soft"
              :class="{ 'text-ochre': group.label === '待检查' && group.total }"
            >
              {{ group.label }}<span class="tabular-nums">{{ group.total }}</span>
            </h4>
            <ul v-if="group.rows.length">
              <li v-for="entry in group.rows" :key="entry.id" class="min-w-0">
                <button
                  type="button"
                  class="flex h-5 w-full min-w-0 items-center gap-1.5 rounded-sm text-left hover:bg-ink/5 hover:text-accent focus-visible:outline-1 focus-visible:outline-accent @min-[740px]:text-[13px]"
                  :title="entry.summary ? `${entry.title} · ${entry.summary}` : entry.title"
                  :aria-label="`查看${item.title}：${entry.title}`"
                  @click="openEntry(item.to, entry.id)"
                >
                  <span class="size-1 shrink-0 rounded-full bg-ink-soft/55" aria-hidden="true" />
                  <span class="truncate">{{ entry.title }}</span>
                  <span
                    v-if="entry.note"
                    class="ml-auto shrink-0 text-[11px] text-ink-soft tabular-nums"
                    >{{
                      entry.note
                    }}</span
                  >
                </button>
              </li>
            </ul>
          </div>
          <p v-if="item.warning" class="mt-1 truncate text-ochre" :title="item.warning">
            {{ item.warning }}
          </p>
        </template>
      </article>
    </div>
    <div
      class="mt-2 grid divide-y divide-ink/10 rounded-2xl border border-surface/70 bg-surface/55 px-3 shadow-[0_6px_32px_#36335e08] backdrop-blur-md @min-[480px]:grid-cols-2 @min-[480px]:divide-x @min-[480px]:divide-y-0 @min-[480px]:px-0"
    >
      <DeskScriptActivity />
      <DeskOnlineActivity />
    </div>
  </section>
</template>
