<script setup lang="ts">
import { ChevronRight, Globe } from "@lucide/vue";
import { onlineLabels } from "@shared/online";
import { computed } from "vue";
import { useOnlineDisplay } from "@/composables/useOnlineMonitor";
import { useWindowCommands } from "@/composables/useWindowCommands";

const command = useWindowCommands();
const { online, issue, loading } = useOnlineDisplay();
const rank: Record<string, number> = {
  timeout: 0,
  unreachable: 0,
  "http-error": 0,
  "invalid-health": 0,
  redirect: 1,
  healthy: 2,
  reachable: 2,
};
const rows = computed(() =>
  [...online.value].sort((a, b) => (rank[a.status] ?? 0) - (rank[b.status] ?? 0)).slice(0, 3),
);
let sequence = 0;
function open(id?: string) {
  command({
    type: "open",
    target: {
      path: "/services",
      query: {
        online: id ?? "all",
        activity: `${Date.now()}-${++sequence}`,
      },
    },
  });
}
</script>

<template>
  <article data-activity="线上服务" class="min-w-0 px-1.5 py-2.5 text-xs @min-[480px]:px-3">
    <h3>
      <button
        type="button"
        class="flex min-h-6 w-full items-center gap-1.5 rounded text-[13px] font-semibold hover:text-accent"
        aria-label="线上服务监控详情"
        @click="open()"
      >
        <Globe :size="15" class="text-ink-soft" aria-hidden="true" />
        线上服务
        <span class="ml-auto flex items-center text-xs font-normal text-ink-soft"
          >详情<ChevronRight :size="13" /></span
        >
      </button>
    </h3>
    <p
      v-if="issue || !rows.length"
      role="status"
      class="mt-2 border-l-2 border-line pl-2 text-ink-soft"
    >
      {{ issue || (loading ? "正在探测…" : "等待探测") }}
    </p>
    <ul v-else class="mt-1.5">
      <li v-for="row in rows" :key="row.id" class="min-w-0">
        <button
          type="button"
          class="flex min-h-6 w-full min-w-0 items-center gap-1.5 rounded text-left hover:text-accent"
          :title="row.name + ' · ' + onlineLabels[row.status]"
          @click="open(row.id)"
        >
          <span class="flex-1 truncate">{{ row.name }}</span>
          <span
            class="shrink-0 tabular-nums"
            :class="rank[row.status] === 0 ? 'text-danger' : 'text-ink-soft'"
            >{{ onlineLabels[row.status] }} · {{ row.latencyMs }} ms</span
          >
        </button>
      </li>
    </ul>
  </article>
</template>
