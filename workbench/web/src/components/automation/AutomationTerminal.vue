<script setup lang="ts">
import { ChevronLeft, Copy, RefreshCw, Terminal } from "@lucide/vue";
import type { AutomationLogEvent, AutomationLogStream, AutomationRun } from "@shared/automation";
import { useIntervalFn, useTimeoutFn } from "@vueuse/core";
import { computed, nextTick, ref, watch } from "vue";
import AutomationAction from "@/components/automation/AutomationAction.vue";
import AppButton from "@/components/base/AppButton.vue";
import {
  formatDuration,
  plainLogText,
  runDotClass,
  runStateLabels,
  terminalSegments,
} from "@/lib/automation";

const props = defineProps<{
  run: AutomationRun | null;
  events: readonly AutomationLogEvent[];
  loading: boolean;
  streaming: boolean;

  showBack?: boolean;
}>();

const emit = defineEmits<{
  back: [];
  refresh: [];
}>();

const follow = ref(true);
const copied = ref(false);
const termEl = ref<HTMLDivElement>();
const now = ref(Date.now());
const resetCopied = useTimeoutFn(
  () => {
    copied.value = false;
  },
  1600,
  { immediate: false },
);

useIntervalFn(() => {
  if (props.run?.state === "running") now.value = Date.now();
}, 1000);

const segments = computed(() => terminalSegments(props.events));
const durationText = computed(() => {
  const run = props.run;
  if (!run) return "";
  if (run.durationMs !== null) return formatDuration(run.durationMs);
  if (run.state === "running") return formatDuration(now.value - Date.parse(run.startedAt));
  return "";
});

function segmentClass(stream: AutomationLogStream): string {
  if (stream === "stderr") return "text-[#ffb3bc]";
  if (stream === "system") return "text-[#8ab8ff]";
  return "text-[#e6edf7]";
}

async function scrollToBottom() {
  await nextTick();
  if (termEl.value) termEl.value.scrollTop = termEl.value.scrollHeight;
}

watch(
  () => props.run?.id,
  () => {
    follow.value = true;
    void scrollToBottom();
  },
);

watch(
  () => props.events,
  () => {
    if (follow.value) void scrollToBottom();
  },
);

async function handleCopy() {
  try {
    await navigator.clipboard.writeText(plainLogText(props.events));
    copied.value = true;
    resetCopied.start();
  } catch {
    copied.value = false;
  }
}
</script>

<template>
  <section aria-label="终端执行输出" class="flex h-full min-h-0 min-w-0 flex-col bg-surface">
    <div
      class="flex flex-wrap items-center gap-2 border-b border-line bg-paper/80 px-2.5 py-1.5 text-xs"
    >
      <button
        v-if="showBack"
        type="button"
        class="inline-flex items-center text-xs text-accent @min-[860px]/app:hidden"
        @click="emit('back')"
      >
        <ChevronLeft :size="14" />返回
      </button>

      <template v-if="run">
        <span class="size-2 shrink-0 rounded-full" :class="runDotClass(run.state)"></span>
        <strong class="shrink-0 font-medium" :class="run.state === 'running' ? 'text-accent' : ''">
          {{ runStateLabels[run.state] }}
        </strong>
        <span
          class="min-w-0 flex-1 truncate text-ink-soft"
          :title="`${run.scriptName} · ${run.targetLabel}`"
        >
          {{ run.scriptName }} · {{ run.targetLabel }}
        </span>
        <span v-if="run.exitCode !== null" class="shrink-0 font-mono text-[11px] text-ink-soft">
          exit {{ run.exitCode }}
        </span>
        <span v-if="durationText" class="shrink-0 tabular-nums text-[11px] text-ink-soft">{{
          durationText
        }}</span>
      </template>
      <strong v-else class="mr-auto text-ink-soft">终端输出</strong>

      <AutomationAction
        v-if="run?.state === 'running'"
        action="automation-stop"
        label="复制停止指令"
        :item="run"
      />
      <AppButton
        v-if="run"
        size="sm"
        variant="ghost"
        :disabled="!events.length"
        icon-label="复制终端输出"
        @click="handleCopy"
      >
        <Copy :size="13" />{{ copied ? "已复制" : "" }}
      </AppButton>
      <button
        v-if="run"
        type="button"
        class="grid size-7 place-items-center rounded-md text-ink-soft hover:bg-accent-soft hover:text-accent"
        aria-label="刷新执行状态与输出"
        title="刷新"
        @click="emit('refresh')"
      >
        <RefreshCw :size="13" />
      </button>
    </div>

    <div
      v-if="!run"
      class="flex flex-1 flex-col items-center justify-center bg-[#0e141f] p-6 text-center text-xs leading-6 text-slate-400"
    >
      <Terminal :size="28" class="mb-2 text-slate-500" />
      <p>运行任意脚本后，这里会实时显示标准输出、错误流、退出码与耗时。</p>
      <p class="text-[11px] text-slate-500">也可在左侧切到「记录」查看历史运行结果。</p>
    </div>

    <template v-else>
      <section
        v-if="run.results?.length"
        aria-label="汇总结果"
        class="max-h-[45%] shrink-0 overflow-auto border-b border-line bg-paper/50 px-3 py-2"
      >
        <h3 class="text-xs font-semibold">
          {{ run.state === "succeeded" ? "最终结果" : "已提取结果" }} · {{ run.results.length }}
        </h3>
        <dl class="mt-1 divide-y divide-line">
          <div
            v-for="field in run.results"
            :key="field.name"
            class="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2 text-xs"
          >
            <dt class="min-w-0 break-all">
              <span class="mr-2 text-ink-soft">{{ field.step }}</span>{{ field.name }}
            </dt>
            <dd class="min-w-0 select-text break-all font-mono font-medium text-accent">
              {{ field.value }}
            </dd>
          </div>
        </dl>
      </section>
      <div
        class="flex items-center gap-3 border-b border-white/10 bg-[#121a29] px-3 py-1 text-[11px] text-slate-400"
      >
        <span class="font-mono">$ {{ run.command }}</span>
        <label class="ml-auto inline-flex shrink-0 cursor-pointer items-center gap-1">
          <input v-model="follow" type="checkbox" class="accent-sky-400">跟随滚动
        </label>
        <span v-if="run.state === 'running' && !streaming" class="text-amber-300">重连中</span>
      </div>
      <div
        ref="termEl"
        role="log"
        aria-label="终端实时日志"
        aria-live="off"
        class="min-h-0 flex-1 overflow-auto overscroll-contain bg-[#0e141f] px-3 py-2.5 font-mono text-xs leading-5 whitespace-pre-wrap break-all text-[#e6edf7]"
      >
        <span v-if="loading" class="text-slate-400">正在加载输出…</span>
        <span
          v-for="segment in segments"
          :key="segment.key"
          :class="segmentClass(segment.stream)"
          >{{
            segment.text
          }}</span
        >
        <span v-if="run.state === 'running'" class="animate-pulse text-[#86baff]">▍</span>
      </div>
    </template>
  </section>
</template>
