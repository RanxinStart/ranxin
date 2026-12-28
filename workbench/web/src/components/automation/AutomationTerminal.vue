<script setup lang="ts">
import { ChevronDown, ChevronLeft, Copy, RefreshCw, Square, Terminal } from "@lucide/vue";
import type { AutomationLogEvent, AutomationLogStream, AutomationRun } from "@shared/automation";
import { useIntervalFn, useTimeoutFn } from "@vueuse/core";
import { computed, nextTick, ref, watch } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import {
  formatDuration,
  plainLogText,
  runDotClass,
  runStateLabels,
  terminalStages,
} from "@/lib/automation";
import { copyText } from "@/lib/copyText";

const props = defineProps<{
  run: AutomationRun | null;
  events: readonly AutomationLogEvent[];
  loading: boolean;
  streaming: boolean;
  stopping?: boolean;

  showBack?: boolean;
}>();

const emit = defineEmits<{
  back: [];
  refresh: [];
  stop: [runId: string];
}>();

const follow = ref(true);
const pane = ref<"result" | "log">("log");
const copied = ref(false);
const copiedResult = ref<string | null>(null);
const termEl = ref<HTMLDivElement>();
const now = ref(Date.now());
const resetCopied = useTimeoutFn(
  () => {
    copied.value = false;
    copiedResult.value = null;
  },
  1600,
  { immediate: false },
);

useIntervalFn(() => {
  if (props.run?.state === "running") now.value = Date.now();
}, 1000);

const stages = computed(() => terminalStages(props.events));
const expandedStage = ref<string | null>(null);
watch(
  () => [props.run?.id, stages.value.at(-1)?.key] as const,
  ([runId, key], previous) => {
    if (!previous || runId !== previous[0] || key !== previous[1])
      expandedStage.value = key ?? null;
  },
  { immediate: true },
);
function toggleStage(key: string) {
  expandedStage.value = expandedStage.value === key ? null : key;
}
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
  const output = termEl.value?.querySelector<HTMLElement>("[data-stage-output]");
  if (output) output.scrollTop = output.scrollHeight;
}

watch(
  () => [props.run?.id, props.run?.state] as const,
  ([id, state], previous) => {
    if (!previous || previous[0] !== id) {
      follow.value = true;
      copied.value = false;
      copiedResult.value = null;
    }
    if (!previous || previous[0] !== id || previous[1] === "running")
      pane.value = state && state !== "running" ? "result" : "log";
    if (pane.value === "log" && follow.value) void scrollToBottom();
  },
  { immediate: true },
);

function selectPane(value: "result" | "log") {
  pane.value = value;
  if (value === "log" && follow.value) void scrollToBottom();
}

watch(
  () => props.events,
  () => {
    if (follow.value) void scrollToBottom();
  },
);

async function handleCopy() {
  const id = props.run?.id;
  copied.value = await copyText(plainLogText(props.events), () => props.run?.id === id);
  if (copied.value) resetCopied.start();
}

async function copyResult(value: string, key: string) {
  const id = props.run?.id;
  const copiedOk = await copyText(value, () => props.run?.id === id);
  if (props.run?.id !== id) return;
  copiedResult.value = copiedOk ? key : null;
  if (copiedOk) resetCopied.start();
}

function copyAllResults() {
  const text = (props.run?.results ?? [])
    .map((field) => field.name + ": " + field.value)
    .join("\n");
  void copyResult(text, "all");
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

      <AppButton
        v-if="run?.state === 'running'"
        variant="danger"
        size="sm"
        :busy="stopping"
        @click="emit('stop', run.id)"
      >
        <Square :size="12" />{{ stopping ? "停止中" : "停止" }}
      </AppButton>
      <AppButton
        v-if="run && pane === 'log'"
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
      <p>运行脚本后，这里会实时显示执行日志或结构化进度、退出码与耗时。</p>
      <p class="text-[11px] text-slate-500">也可在左侧切到「记录」查看历史运行结果。</p>
    </div>

    <template v-else>
      <div class="flex shrink-0 items-center border-b border-line px-2.5 py-1.5">
        <fieldset class="segmented" aria-label="执行信息显示方式">
          <button
            type="button"
            :aria-pressed="pane === 'log'"
            class="segment px-3 py-1 text-xs"
            @click="selectPane('log')"
          >
            执行日志
          </button>
          <button
            type="button"
            :aria-pressed="pane === 'result'"
            class="segment px-3 py-1 text-xs"
            @click="selectPane('result')"
          >
            结果
          </button>
        </fieldset>
      </div>
      <section
        v-if="pane === 'result'"
        aria-label="汇总结果"
        class="min-h-0 flex-1 overflow-auto bg-surface px-3 py-3"
      >
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-xs font-semibold">
            {{ run.state === "succeeded" ? "最终结果" : "已提取结果" }} ·
            {{ run.results?.length ?? 0 }}
          </h3>
          <AppButton v-if="run.results?.length" size="sm" variant="ghost" @click="copyAllResults">
            <Copy :size="13" />{{ copiedResult === "all" ? "已复制" : "复制全部" }}
          </AppButton>
        </div>
        <p v-if="!run.results?.length" class="mt-3 text-xs text-ink-soft">
          {{
            run.state === "running"
              ? "结构化结果尚未产生，执行日志可查看当前进度。"
              : "此次执行没有可展示的结构化结果，可切换至执行日志查看详情。"
          }}
        </p>
        <dl v-else class="mt-1 divide-y divide-line">
          <div
            v-for="field in run.results"
            :key="field.name"
            class="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2 text-xs"
          >
            <dt class="min-w-0 break-all">
              <span class="mr-2 text-ink-soft">{{ field.step }}</span>{{ field.name }}
            </dt>
            <dd class="flex min-w-0 flex-1 items-center justify-end gap-1.5">
              <span class="min-w-0 select-text break-all font-mono font-medium text-accent">{{
                field.value
              }}</span>
              <AppButton
                size="sm"
                variant="ghost"
                class="shrink-0"
                :icon-label="'复制 ' + field.name"
                @click="copyResult(field.value, 'field:' + field.name)"
              >
                <Copy :size="13" />{{ copiedResult === "field:" + field.name ? "已复制" : "" }}
              </AppButton>
            </dd>
          </div>
        </dl>
      </section>
      <template v-else>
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
          class="flex min-h-0 flex-1 flex-col gap-1 overflow-auto overscroll-contain bg-[#0e141f] px-3 py-2.5 font-mono text-xs leading-5 whitespace-pre-wrap break-all text-[#e6edf7]"
        >
          <span v-if="loading" class="text-slate-400">正在加载输出…</span>
          <div
            v-for="stage in stages"
            :key="stage.key"
            class="flex flex-col rounded-md border border-white/10"
            :class="expandedStage === stage.key ? 'flex-1' : 'shrink-0'"
          >
            <button
              type="button"
              class="flex w-full shrink-0 items-center gap-2 rounded-t-[inherit] bg-[#172235] px-2.5 py-2 text-left font-sans text-xs font-medium text-slate-200 hover:bg-[#20314a]"
              :class="{ 'rounded-b-[inherit]': expandedStage !== stage.key }"
              :aria-expanded="expandedStage === stage.key"
              @click="toggleStage(stage.key)"
            >
              <ChevronDown
                :size="14"
                class="shrink-0 text-slate-400 transition-transform"
                :class="expandedStage === stage.key ? '' : '-rotate-90'"
              />
              <span class="min-w-0 flex-1">{{ stage.title }}</span>
              <span
                v-if="run.state === 'running' && stage.key === stages.at(-1)?.key"
                class="size-2 shrink-0 rounded-full bg-sky-400 motion-safe:animate-pulse"
              />
            </button>
            <div
              v-if="expandedStage === stage.key"
              data-stage-output
              class="min-h-[200px] flex-1 contain-size overflow-auto overscroll-contain px-3 py-2 break-all whitespace-pre-wrap select-text"
            >
              <span v-if="!stage.segments.length" class="text-slate-500">暂无详细输出</span>
              <span
                v-for="segment in stage.segments"
                :key="segment.key"
                :class="segmentClass(segment.stream)"
                >{{
                  segment.text
                }}</span
              >
              <span
                v-if="run.state === 'running' && stage.key === stages.at(-1)?.key"
                class="animate-pulse text-[#86baff]"
                >▍</span
              >
            </div>
          </div>
        </div>
      </template>
    </template>
  </section>
</template>
