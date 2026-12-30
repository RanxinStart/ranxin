<script setup lang="ts">
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Play,
  RotateCw,
  Square,
  TriangleAlert,
} from "@lucide/vue";
import { computed } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import WorkbenchLink from "@/components/base/WorkbenchLink.vue";
import { useDesktopClipboard } from "@/composables/useDesktopClipboard";
import { probeSummary, probeUrl, type Service } from "./api";

const props = defineProps<{ row: Service; disabled: boolean }>();
const emit = defineEmits<{ execute: [action: "start" | "stop" | "restart", withBatch: boolean] }>();

const batchFeature = computed(() => props.row.panel?.batch);
const batchAvailable = computed(() => !props.row.panel || !!batchFeature.value);
const variants = computed(() => (batchAvailable.value ? [true, false] : [false]));
const entries = computed(
  () =>
    props.row.panel?.entries.filter((item) => item.id !== batchFeature.value?.monitorEntry) ?? [],
);
const monitor = computed(() =>
  props.row.panel?.entries.find((entry) => entry.id === batchFeature.value?.monitorEntry),
);
const batchLabel = {
  running: "进程运行中",
  stopped: "未运行",
  starting: "启动中",
  unknown: "暂无法确认",
};
function launchSuffix(includeBatch: boolean) {
  return batchAvailable.value ? (includeBatch ? "（含跑批）" : "（不含跑批）") : "";
}
const { copy, copied, text } = useDesktopClipboard();
</script>
<template>
  <section class="space-y-3 text-[13px]" aria-label="服务端点">
    <section
      v-if="entries.length"
      :aria-label="row.panel?.entriesTitle ?? '服务入口'"
      class="space-y-2"
    >
      <h3 class="font-semibold">{{ row.panel?.entriesTitle ?? "服务入口" }}</h3>
      <div class="grid gap-2 @min-[640px]/app:grid-cols-2 @min-[960px]/app:grid-cols-3">
        <WorkbenchLink
          v-for="entry in entries"
          :key="entry.id"
          :href="probeUrl({ url: entry.url })"
          external
          class="block min-w-0 rounded-lg border border-line bg-paper px-3 py-2.5 hover:border-accent/50"
        >
          <span class="flex items-center gap-2 font-medium"
            >{{ entry.label }} <ExternalLink class="text-accent" :size="13" /></span
          >
          <span class="mt-1 block break-all font-mono text-xs text-ink-soft">{{ entry.url }}</span>
        </WorkbenchLink>
      </div>
    </section>
    <div class="flex items-center justify-between">
      <h3 class="flex items-center gap-1.5 font-semibold">
        <Activity :size="15" class="text-accent" />{{ row.panel?.serviceTitle ?? "健康检查" }}
      </h3>
      <span v-if="row.probes?.length" class="text-xs text-ink-soft"
        >{{ probeSummary(row) }}
        通过</span
      >
    </div>
    <p v-if="!row.probes?.length" class="text-xs text-ink-soft">暂无可用的服务检查结果。</p>
    <div v-else class="divide-y divide-line rounded-lg border border-line">
      <div v-for="p in row.probes" :key="p.id" class="space-y-1 px-3 py-2">
        <div class="flex flex-wrap items-center justify-between gap-1">
          <strong class="font-medium">{{ p.label }}</strong>
          <span
            class="inline-flex items-center gap-1 text-xs"
            :class="p.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-ochre'"
          >
            <component :is="p.ok ? CheckCircle2 : TriangleAlert" :size="13" />
            {{ p.status ? "HTTP " + p.status : "无响应" }}
            {{ p.status && !p.ok ? " · 未通过" : "" }}</span
          >
        </div>
        <WorkbenchLink
          v-if="probeUrl(p) && p.ok"
          :href="probeUrl(p)"
          external
          class="inline break-all font-mono text-xs text-accent"
          >{{ p.url }} <ArrowUpRight :size="12" class="inline" /></WorkbenchLink
        >
        <span v-else class="block break-all font-mono text-xs text-ink-soft">{{ p.url }}</span>
        <p v-if="row.kind === 'lifecycle' && p.id === 'backend'" class="text-[11px] text-ink-soft">
          需 HTTP 200 且 JSON status 为 ok
        </p>
      </div>
    </div>
    <template v-if="row.kind === 'lifecycle'">
      <section
        v-if="batchAvailable"
        aria-label="跑批检查"
        class="space-y-2 rounded-lg border border-line bg-paper p-3"
      >
        <div v-if="batchFeature" class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="font-semibold">{{ batchFeature.title }}</h3>
          <span
            :class="row.batchCheck === 'running' ? 'text-emerald-600' : 'text-ink-soft'"
            class="text-xs"
            >{{
              batchLabel[row.batchCheck ?? "unknown"]
            }}</span
          >
        </div>
        <p class="text-xs leading-5 text-ink-soft">
          {{ batchFeature?.description ?? "跑批不监听端口，数据库心跳请在业务管理台查看。" }}
        </p>
        <WorkbenchLink
          v-if="monitor"
          :href="probeUrl({ url: monitor.url })"
          external
          class="text-xs text-accent"
          label="查看项目运行监控 ↗"
        />
      </section>
      <div class="flex flex-wrap items-center gap-2">
        <div
          v-if="row.canStart"
          class="grid w-full gap-2 @min-[360px]/app:w-auto"
          :class="{ '@min-[360px]/app:grid-cols-2': variants.length > 1 }"
        >
          <AppButton
            :variant="batchAvailable ? 'secondary' : 'primary'"
            v-for="batch in variants"
            :key="String(batch)"
            :disabled="disabled"
            @click="emit('execute', 'start', batch)"
          >
            <Play :size="14" />启动{{ launchSuffix(batch) }}
          </AppButton>
        </div>
        <div
          v-if="row.canRestart"
          class="grid w-full gap-2 @min-[360px]/app:w-auto"
          :class="{ '@min-[360px]/app:grid-cols-2': variants.length > 1 }"
        >
          <AppButton
            variant="secondary"
            v-for="batch in variants"
            :key="String(batch)"
            :disabled="disabled || !row.instance"
            @click="emit('execute', 'restart', batch)"
          >
            <RotateCw :size="14" />重启{{ launchSuffix(batch) }}
          </AppButton>
        </div>
        <AppButton
          variant="danger"
          v-if="row.canStop"
          :disabled="disabled || !row.instance"
          @click="emit('execute', 'stop', false)"
        >
          <Square :size="13" />停止整套
        </AppButton>
        <p v-if="!row.canStart && !row.canRestart && !row.canStop" class="text-xs text-ink-soft">
          当前状态下没有可执行的脚本操作。
        </p>
      </div>
      <details v-if="row.logs?.length" class="border-t border-line py-2">
        <summary class="cursor-pointer font-medium">
          <FileText :size="14" class="mr-1 inline" />日志路径 · {{ row.logs.length }}
        </summary>
        <div v-for="log in row.logs" :key="log.path" class="mt-2 flex items-center gap-2">
          <div class="min-w-0 flex-1 text-xs">
            <strong>{{ log.label }}</strong
            ><code class="mt-1 block select-all break-all text-ink-soft">{{ log.path }}</code>
          </div>
          <AppButton
            variant="ghost"
            size="sm"
            :icon-label="
              (copied && text === log.path ? '已复制 ' : '复制 ') + log.label + ' 日志路径'
            "
            @click="copy(log.path)"
          >
            <Copy
              :size="15"
              :class="{ 'text-accent': copied && text === log.path }"
              aria-hidden="true"
            />
          </AppButton>
        </div>
      </details>
    </template>
  </section>
</template>
