<script setup lang="ts">
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCopy,
  FileText,
  Play,
  RotateCw,
  Square,
  TriangleAlert,
} from "@lucide/vue";
import { useClipboard } from "@vueuse/core";
import { ref } from "vue";
import WorkbenchLink from "@/components/base/WorkbenchLink.vue";
import { probeSummary, probeUrl, type Service } from "./api";

const props = defineProps<{ row: Service; disabled: boolean }>();
const emit = defineEmits<{ execute: [action: "start" | "stop" | "restart", withBatch: boolean] }>();
const batch = ref(props.row.withBatch ?? true);
const { copy, copied, text } = useClipboard({ legacy: true });
</script>
<template>
  <section class="space-y-3 text-[13px]" aria-label="服务端点">
    <div class="flex items-center justify-between">
      <h3 class="flex items-center gap-1.5 font-semibold">
        <Activity :size="15" class="text-accent" />健康检查
      </h3>
      <span class="text-xs text-ink-soft">{{ probeSummary(row) }} 通过</span>
    </div>
    <div class="divide-y divide-line rounded-lg border border-line">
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
      <div class="space-y-2 rounded-lg bg-paper p-3">
        <label class="flex items-center justify-between gap-3 font-medium"
          >下次启动或重启时包含跑批
          <input
            v-model="batch"
            type="checkbox"
            :disabled="disabled"
            class="size-4 shrink-0 accent-accent"
          ></label
        >
        <p class="text-xs leading-5 text-ink-soft">
          跑批不监听端口，数据库心跳请在业务管理台查看。此选项只决定下次启动方式。
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button
          v-if="row.canStart"
          type="button"
          class="btn"
          :disabled="disabled"
          @click="emit('execute', 'start', batch)"
        >
          <Play :size="13" />启动{{ batch ? "（含跑批）" : "（不含跑批）" }}
        </button>
        <button
          v-if="row.canRestart"
          type="button"
          class="btn-quiet"
          :disabled="disabled || !row.instance"
          @click="emit('execute', 'restart', batch)"
        >
          <RotateCw :size="13" />重启{{ batch ? "（含跑批）" : "（不含跑批）" }}
        </button>
        <button
          v-if="row.canStop"
          type="button"
          class="btn-quiet text-ochre"
          :disabled="disabled || !row.instance"
          @click="emit('execute', 'stop', batch)"
        >
          <Square :size="13" />停止整套
        </button>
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
          <button
            type="button"
            class="shell-control"
            :aria-label="'复制 ' + log.label + ' 日志路径'"
            @click="copy(log.path)"
          >
            <CheckCircle2 v-if="copied && text === log.path" :size="15" />
            <ClipboardCopy v-else :size="15" />
          </button>
        </div>
      </details>
    </template>
  </section>
</template>
