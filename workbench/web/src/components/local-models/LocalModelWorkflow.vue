<script setup lang="ts">
import { Check, CircuitBoard, Copy, Download, FileInput, Play, SquareTerminal } from "@lucide/vue";
import { computed, onUnmounted, ref, useTemplateRef, watch } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import AppSelect from "@/components/base/AppSelect.vue";
import { copyText } from "@/lib/copyText";
import {
  endpoint,
  type ModelJob,
  readModelJob,
  readWorkflowDefinition,
  submitModelFile,
  workflowFor,
} from "@/lib/localModelWorkflow";
import {
  LOCAL_MODELS,
  type LocalModel,
  type ModelWorkflowDefinition,
  type WorkflowFormat,
  type WorkflowOutput,
} from "../../../../shared/local-models";

const props = defineProps<{ modelId: string; online: Record<string, number> }>();
const model = computed(() => LOCAL_MODELS.find(({ id }) => id === props.modelId));
const online = computed(() => model.value && props.online[model.value.id] !== undefined);
const loaded = ref<ModelWorkflowDefinition>();
const definition = computed(() =>
  loaded.value?.id === model.value?.id && loaded.value
    ? loaded.value
    : model.value
      ? workflowFor(model.value)
      : undefined,
);
const painting = computed(() => model.value?.runtime === "moss");
const textInput = computed(() => painting.value || translating.value);
const translating = computed(() => model.value?.runtime === "galtransl");
const japanese = ref("");
const hasInput = computed(() => (textInput.value ? !!japanese.value.trim() : !!file.value));
const formats: Record<WorkflowFormat, string> = {
  text: "中文译文",
  json: "JSON",
  tags: "中文标签文本",
  csv: "CSV · 中文名与置信度",
};
const format = ref<WorkflowFormat>(
  translating.value ? "text" : model.value?.runtime === "wd-tagger" ? "tags" : "json",
);
const file = ref<File>();
const job = ref<ModelJob>();
const jobModel = ref<LocalModel>();
const running = ref(false);
const error = ref("");
const apiError = ref("");
const outputError = ref("");
const notice = ref("");
const output = ref<WorkflowOutput>();
const readingOutput = ref(false);
const jobLabels = { queued: "排队中", running: "推理中", completed: "已完成", failed: "失败" };
const activeStep = computed(() =>
  job.value?.status === "completed" ? "output" : hasInput.value ? "model" : "file",
);
function stepState(id: string) {
  if (id === "file" && hasInput.value) return "done";
  if (id === "model" && job.value?.status === "completed") return "done";
  if (id === "output" && output.value) return "done";
  return id === activeStep.value ? "current" : "pending";
}

let controller: AbortController | undefined;
onUnmounted(() => controller?.abort());

watch(
  () => props.modelId,
  () => {
    // 左栏可在工作流执行时切换模型。旧请求的响应不能写入新模型的面板。
    controller?.abort();
    controller = undefined;
    running.value = false;
    file.value = undefined;
    job.value = undefined;
    jobModel.value = undefined;
    loaded.value = undefined;
    japanese.value = "";
    format.value = translating.value
      ? "text"
      : model.value?.runtime === "wd-tagger"
        ? "tags"
        : "json";
    error.value = "";
    notice.value = "";
  },
);

watch(
  [model, online],
  async ([target, ready], _, onCleanup) => {
    apiError.value = "";
    if (!ready || !target) return;
    const request = new AbortController();
    onCleanup(() => request.abort());
    try {
      const data = await readWorkflowDefinition(
        target,
        AbortSignal.any([request.signal, AbortSignal.timeout(4_000)]),
      );
      if (!request.signal.aborted) loaded.value = data;
    } catch (cause) {
      if (!request.signal.aborted)
        apiError.value = cause instanceof Error ? cause.message : "无法读取模型接口";
    }
  },
  { immediate: true },
);

watch([job, jobModel, format], async ([task, target, selected], _, onCleanup) => {
  output.value = undefined;
  outputError.value = "";
  readingOutput.value = false;
  if (task?.status !== "completed" || !target) return;
  const request = new AbortController();
  onCleanup(() => request.abort());
  readingOutput.value = true;
  try {
    const value =
      selected === "json" && task.output
        ? task.output
        : (
            await readModelJob(
              target,
              task.id,
              AbortSignal.any([request.signal, AbortSignal.timeout(6_000)]),
              selected,
            )
          ).output;
    if (!request.signal.aborted) {
      if (!value) throw new Error("工作流尚未返回输出。");
      output.value = value;
    }
  } catch (cause) {
    if (!request.signal.aborted)
      outputError.value = cause instanceof Error ? cause.message : "无法读取转换结果";
  } finally {
    if (!request.signal.aborted) readingOutput.value = false;
  }
});

function pickFile(event: Event) {
  const field = event.target as HTMLInputElement;
  if (field.files?.[0]) file.value = field.files[0];
  field.value = "";
  error.value = "";
}

async function run(again = false) {
  if (running.value) return;
  const target = again ? jobModel.value : model.value;
  const input = textInput.value
    ? japanese.value.trim()
      ? new File([japanese.value.trim()], "input.txt", { type: "text/plain" })
      : undefined
    : file.value;
  if (!target || (!again && !input)) return;
  const session = new AbortController();
  controller = session;
  const abort = () => AbortSignal.any([session.signal, AbortSignal.timeout(8_000)]);
  running.value = true;
  error.value = "";
  notice.value = "";
  try {
    let id = again ? job.value?.id : undefined;
    if (!id && input) {
      job.value = undefined;
      id = await submitModelFile(
        target,
        input,
        AbortSignal.any([session.signal, AbortSignal.timeout(30_000)]),
      );
      if (session.signal.aborted) return;
      jobModel.value = target;
      job.value = { id, status: "queued" };
    }
    if (!id) return;
    const expires = Date.now() + (painting.value ? 32 : 20) * 60_000;
    while (!session.signal.aborted && Date.now() < expires) {
      const status = await readModelJob(target, id, abort());
      if (session.signal.aborted) return;
      job.value = status;
      if (status.status === "completed" || status.status === "failed") return;
      await new Promise((resolve) => setTimeout(resolve, status.status === "queued" ? 1000 : 700));
    }
    if (!session.signal.aborted) throw new Error("等待结果超时，可继续查询同一任务。");
  } catch (cause) {
    if (!session.signal.aborted)
      error.value = cause instanceof Error ? cause.message : "无法连接模型服务。";
  } finally {
    if (controller === session) {
      controller = undefined;
      running.value = false;
    }
  }
}

const resultPanel = useTemplateRef<HTMLElement>("resultPanel");
function showResult() {
  resultPanel.value?.focus({ preventScroll: true });
  resultPanel.value?.scrollIntoView({ block: "start", inline: "nearest" });
}

const png = computed(() => {
  const value = (job.value?.result as { png?: unknown } | undefined)?.png;
  return painting.value && typeof value === "string" && value.startsWith("iVBOR")
    ? `data:image/png;base64,${value}`
    : "";
});
function savePng() {
  if (!png.value) return;
  const link = document.createElement("a");
  link.href = png.value;
  link.download = `moss-${job.value?.id}.png`;
  link.click();
}
function copyResult() {
  if (output.value)
    void copyText(output.value.text).then((ok) => {
      notice.value = ok ? "结果已复制" : "复制失败";
    });
}

function saveOutput() {
  if (!output.value || !job.value) return;
  const { text, mime, extension } = output.value;
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${jobModel.value?.id ?? "model"}-${job.value.id.slice(0, 8)}.${extension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
</script>

<template>
  <div
    data-workflow-workspace
    class="@container/model-flow flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface"
  >
    <header
      class="flex h-11 min-w-0 shrink-0 items-center gap-2 border-b border-line bg-paper/60 px-3"
    >
      <AppButton
        size="sm"
        variant="primary"
        class="min-w-25 shrink-0"
        :busy="running"
        :disabled="!hasInput || !online || !!apiError"
        @click="run()"
        ><Play v-if="!running" :size="14" aria-hidden="true" />{{
          painting ? "生成插画" : translating ? "翻译" : "运行接口"
        }}</AppButton
      >
      <code
        class="min-w-0 flex-1 truncate text-[11px] text-ink-soft"
        :title="model && definition ? endpoint(model) + definition.paths.submit : undefined"
        >{{
          model && definition ? endpoint(model) + definition.paths.submit : "暂无接口"
        }}</code
      >
      <AppButton
        size="sm"
        variant="ghost"
        class="shrink-0 @min-[600px]/model-flow:hidden"
        @click="showResult"
        ><SquareTerminal :size="14" aria-hidden="true" />查看结果</AppButton
      >
    </header>
    <div
      data-workflow-content
      class="grid min-h-0 min-w-0 flex-1 auto-rows-max grid-cols-[minmax(0,1fr)] content-start overflow-y-auto overscroll-contain @min-[600px]/model-flow:grid-cols-[clamp(14rem,38cqi,20rem)_minmax(0,1fr)] @min-[600px]/model-flow:grid-rows-[minmax(0,1fr)] @min-[600px]/model-flow:overflow-hidden"
    >
      <section
        aria-labelledby="model-workflow-flow-heading"
        data-workflow-flow
        class="flex min-h-0 min-w-0 flex-col border-b border-line @min-[600px]/model-flow:overflow-hidden @min-[600px]/model-flow:border-r @min-[600px]/model-flow:border-b-0"
      >
        <header
          class="flex h-10 min-w-0 shrink-0 items-center justify-between gap-2 border-b border-line px-3"
        >
          <h3
            id="model-workflow-flow-heading"
            class="flex shrink-0 items-center gap-2 text-xs font-semibold text-ink"
          >
            <CircuitBoard :size="15" aria-hidden="true" />接口流程
          </h3>
          <span class="min-w-0 truncate text-xs text-ink-soft tabular-nums"
            >{{ definition?.stages.length ?? 0 }} 个阶段</span
          >
        </header>
        <div
          class="min-h-0 flex-1 px-3 py-3 @min-[600px]/model-flow:overflow-auto @min-[600px]/model-flow:px-4"
        >
          <ol v-if="model && definition" class="space-y-1.5">
            <li
              v-for="(step, index) in definition.stages"
              :key="step.id"
              :data-workflow-step="step.id"
              :data-state="stepState(step.id)"
              :aria-current="stepState(step.id) === 'current' ? 'step' : undefined"
              class="group flex min-w-0 gap-2.5"
            >
              <div class="flex w-7 shrink-0 flex-col items-center" aria-hidden="true">
                <span
                  class="grid size-7 shrink-0 place-items-center rounded-full border border-line text-xs font-semibold text-ink-soft tabular-nums group-data-[state=current]:border-accent group-data-[state=current]:bg-accent group-data-[state=current]:text-paper group-data-[state=done]:border-accent/35 group-data-[state=done]:bg-accent-soft group-data-[state=done]:text-accent"
                >
                  <Check v-if="stepState(step.id) === 'done'" :size="14" />
                  <template v-else>{{ index + 1 }}</template>
                </span>
                <span
                  v-if="index < definition.stages.length - 1"
                  class="mt-1.5 w-px flex-1 bg-line group-data-[state=done]:bg-accent/35"
                ></span>
              </div>
              <div class="min-w-0 flex-1 space-y-1 pt-1 pb-2.5">
                <h4 class="text-xs font-semibold text-ink group-data-[state=pending]:text-ink-soft">
                  {{ step.name }}
                  <span v-if="stepState(step.id) === 'done'" class="sr-only">（已完成）</span>
                </h4>
                <p class="text-[11px] leading-4 text-ink-soft">{{ step.detail }}</p>
                <textarea
                  v-if="step.id === 'file' && textInput"
                  v-model="japanese"
                  :disabled="running"
                  rows="5"
                  :lang="painting ? 'zh' : 'ja'"
                  :aria-label="painting ? '画面提示词' : '日文原文'"
                  :placeholder="
                    painting
                      ? '例如，薄雾中的山间车站，清晨逆光，日系插画，宽幅构图'
                      : '粘贴或输入一段日文，可包含多行'
                  "
                  class="block w-full resize-y rounded-md border border-line bg-paper p-2 text-sm leading-6 text-ink focus:outline-accent"
                ></textarea>
                <template v-else-if="step.id === 'file'">
                  <label
                    class="flex w-fit cursor-pointer items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink hover:bg-accent-soft focus-within:outline-2 focus-within:outline-accent"
                    :class="running && 'cursor-default opacity-50'"
                  >
                    <FileInput :size="13" aria-hidden="true" />选择本地文件
                    <input
                      type="file"
                      class="sr-only"
                      :disabled="running"
                      :accept="definition.inputTypes.join(',')"
                      @change="pickFile"
                    >
                  </label>
                  <p class="h-4 truncate text-[11px] leading-4 text-ink-soft" :title="file?.name">
                    {{ file?.name || "未选择文件" }}
                  </p>
                </template>
                <p v-else-if="step.id === 'model'" class="break-words text-xs font-medium text-ink">
                  {{ model.name }}
                </p>
                <p v-else class="text-xs text-ink">{{ formats[format] }}</p>
              </div>
            </li>
          </ol>
          <p v-else class="py-2 text-xs text-ink-soft">请选择已登记的模型。</p>
          <p v-if="apiError" role="alert" class="mt-3 break-all text-xs leading-5 text-danger">
            {{ apiError }}
          </p>
          <p v-if="!online" class="mt-2 text-xs text-ink-soft">请先在「启动」中启动模型服务。</p>
        </div>
      </section>
      <section
        ref="resultPanel"
        tabindex="-1"
        aria-labelledby="model-workflow-output-heading"
        data-workflow-output
        class="@container/workflow-output flex min-h-45 min-w-0 flex-col overflow-hidden bg-paper/40 @min-[600px]/model-flow:min-h-0"
      >
        <header
          class="flex h-11 min-w-0 shrink-0 items-center justify-between gap-2 border-b border-line px-3"
        >
          <h3
            id="model-workflow-output-heading"
            class="flex shrink-0 items-center gap-2 text-xs font-semibold text-ink"
          >
            <SquareTerminal :size="15" aria-hidden="true" />接口输出
          </h3>
          <span class="truncate text-xs text-ink-soft">{{
            readingOutput
              ? "读取结果中"
              : job
                ? jobLabels[job.status]
                : running
                  ? "提交中"
                  : "未运行"
          }}</span>
        </header>
        <div
          class="flex h-9 min-w-0 shrink-0 items-center gap-1.5 overflow-auto overscroll-contain border-b border-line bg-paper/60 px-3"
        >
          <AppButton v-if="painting" size="sm" :disabled="!png" @click="savePng"
            >保存 PNG</AppButton
          >
          <AppButton v-else size="sm" class="shrink-0" :disabled="!output" @click="copyResult"
            ><Copy :size="14" aria-hidden="true" />复制结果</AppButton
          >
          <AppButton
            v-if="!painting"
            size="sm"
            class="min-w-23 shrink-0"
            :disabled="!output"
            @click="saveOutput"
            ><Download :size="14" aria-hidden="true" />保存 .{{
              output?.extension ?? (format === "tags" ? "txt" : format)
            }}</AppButton
          >
          <AppButton
            size="sm"
            variant="ghost"
            class="shrink-0"
            :disabled="
              !job || !error || (job.status !== 'queued' && job.status !== 'running') || running
            "
            @click="run(true)"
            >继续查询</AppButton
          >
        </div>
        <div
          data-workflow-result-toolbar
          class="flex h-9 min-w-0 shrink-0 items-center gap-2 border-b border-line px-3"
        >
          <code
            class="min-w-0 flex-1 truncate text-[11px] text-ink-soft"
            :title="
              definition
                ? `GET ${definition.paths.result.replace('{id}', job?.id ?? '{id}')}`
                : undefined
            "
            >{{
              definition
                ? `GET ${definition.paths.result.replace("{id}", job?.id ?? "{id}")}`
                : "暂无结果端点"
            }}</code
          >
          <div
            data-workflow-format
            :title="formats[format]"
            class="w-40 min-w-0 shrink-0 @min-[360px]/workflow-output:w-44 @min-[600px]/workflow-output:w-52 [&>button]:w-full"
          >
            <AppSelect
              v-if="definition"
              v-model="format"
              label="输出格式"
              :options="definition.formats.map((value) => ({ value, label: formats[value] }))"
            />
          </div>
          <span
            data-workflow-feedback
            :title="notice"
            class="w-16 shrink-0 truncate text-[11px] text-ink-soft @min-[600px]/workflow-output:w-20"
            role="status"
            >{{
              notice
            }}</span
          >
        </div>
        <div
          class="min-h-0 flex-1 px-3 py-2.5 @min-[600px]/model-flow:overflow-auto @min-[600px]/model-flow:overscroll-contain @min-[600px]/model-flow:px-4"
        >
          <p
            v-if="error || job?.error || outputError"
            role="alert"
            class="mb-2 break-all text-xs leading-5 text-danger"
          >
            {{ error || job?.error || outputError }}
          </p>
          <img v-if="png" :src="png" alt="MOSS 生成的插画" class="w-full rounded-md object-contain">
          <pre
            v-else-if="output && !painting"
            class="whitespace-pre-wrap break-all font-mono text-xs leading-6 text-ink"
          >{{ output.text || "没有符合条件的标签" }}</pre>
          <p v-else-if="readingOutput" class="text-xs leading-5 text-ink-soft">正在读取接口输出…</p>
          <p
            v-else-if="job?.status === 'queued' || job?.status === 'running' || running"
            class="text-xs leading-5 text-ink-soft"
          >
            等待模型处理并返回结果。
          </p>
          <div v-else-if="!job" class="mt-3 max-w-xs space-y-2 text-ink-soft">
            <SquareTerminal :size="24" class="text-accent" aria-hidden="true" />
            <p class="text-sm font-medium text-ink">等待运行</p>
            <p class="text-xs leading-5">
              {{
                painting
                  ? "输入画面提示词，运行后可在此保存 PNG。每次重新加载权重，请耐心等待。"
                  : translating
                    ? "输入日文，点击「翻译」查看中文译文。"
                    : "在接口流程选择本地文件，再点击「运行接口」。输出会显示在这里。"
              }}
            </p>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
