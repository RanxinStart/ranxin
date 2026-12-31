<script setup lang="ts">
import {
  ArrowDown,
  ArrowUpRight,
  Check,
  CircuitBoard,
  Copy,
  Download,
  FileInput,
  FolderOpen,
  Image,
  Play,
  SquareTerminal,
  Upload,
  X,
} from "@lucide/vue";
import { defaultMossCanvas, type MossCanvasChoice, mossCanvasProtocol } from "@shared/mossCanvas";
import { splitQwenOutput } from "@shared/qwen-chat";
import { computed, onUnmounted, ref, useTemplateRef, watch } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import ImageClipboardImport from "@/components/base/ImageClipboardImport.vue";
import { useWindowCommands } from "@/composables/useWindowCommands";
import { copyText } from "@/lib/copyText";
import {
  downloadFile,
  downloadMessage,
  revealDownload,
  type SavedDownload,
} from "@/lib/fileDownload";
import {
  endpoint,
  type ModelJob,
  readModelJob,
  readWorkflowDefinition,
  streamModelJob,
  submitModelFile,
  workflowFor,
} from "@/lib/localModelWorkflow";
import { modelPngBlob, requestModelImageViewer } from "@/lib/mediaViewer";
import { requestModelTextViewer } from "@/lib/textViewer";
import {
  isTextChat,
  LOCAL_MODELS,
  type LocalModel,
  type ModelWorkflowDefinition,
  type WorkflowFormat,
  type WorkflowOutput,
} from "../../../../shared/local-models";
import LocalModelResultPreview from "./LocalModelResultPreview.vue";
import MossCanvasNode from "./MossCanvasNode.vue";
import { modelResultName, useModelImageUrl } from "./modelResult";

const requestWindow = useWindowCommands();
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
const translating = computed(() => model.value?.runtime === "galtransl");
const chatting = computed(() => !!model.value && isTextChat(model.value.runtime));
const thinkingMode = ref(false);
const textInput = computed(() => painting.value || translating.value || chatting.value);
const inputText = ref("");
const chatHistory = ref<{ role: "user" | "assistant"; content: string }[]>([]);
let pendingChat: { id: string; text: string } | undefined;
const canvas = ref<MossCanvasChoice>({ ...defaultMossCanvas });
const configurableCanvas = computed(
  () => painting.value && definition.value?.canvasProtocol === mossCanvasProtocol,
);
const chosenCanvasReady = computed(() => !painting.value || !!loaded.value);
const inputBytes = computed(() => new TextEncoder().encode(inputText.value.trim()).byteLength);
const inputLimit = computed(() => definition.value?.maxBytes ?? 0);
const inputTooLarge = computed(() => {
  const bytes = chatting.value
    ? new TextEncoder().encode(
        JSON.stringify({
          messages: [...chatHistory.value, { role: "user", content: inputText.value.trim() }],
          thinking: thinkingMode.value,
        }),
      ).byteLength
    : inputBytes.value;
  return bytes > inputLimit.value || (chatting.value && chatHistory.value.length >= 40);
});
const inputLabel = computed(() =>
  painting.value
    ? "画面提示词"
    : translating.value
      ? "日文原文"
      : chatting.value
        ? "对话内容"
        : "本地文件",
);
const runLabel = computed(() =>
  painting.value ? "生成插画" : translating.value ? "翻译" : chatting.value ? "发送" : "运行接口",
);
const hasInput = computed(() =>
  textInput.value ? inputBytes.value > 0 && !inputTooLarge.value : !!file.value,
);
const formats: Record<WorkflowFormat, string> = {
  text: "文本",
  json: "JSON",
  tags: "中文标签文本",
  csv: "CSV · 中文名与置信度",
};
const format = ref<WorkflowFormat>(
  translating.value || chatting.value
    ? "text"
    : model.value?.runtime === "wd-tagger"
      ? "tags"
      : "json",
);
const file = ref<File>();
const fileImage = computed(() =>
  file.value && /^image\/(?:png|jpeg|webp|gif|avif)$/.test(file.value.type)
    ? file.value
    : undefined,
);
const fileImageUrl = useModelImageUrl(fileImage);
const fileDimensions = ref("");
const inputImageFailed = ref(false);
watch(fileImageUrl, () => {
  fileDimensions.value = "";
  inputImageFailed.value = false;
});
function inputImageLoaded(event: Event) {
  const image = event.currentTarget;
  if (image instanceof HTMLImageElement)
    fileDimensions.value = `${image.naturalWidth} × ${image.naturalHeight}`;
}
const allowedInputFormats = computed(
  () =>
    definition.value?.inputTypes
      .map((type) => (type === "image/jpeg" ? "JPG" : type.split("/").at(-1)?.toUpperCase()))
      .join(" / ") ?? "",
);
const fileField = useTemplateRef<HTMLInputElement>("fileField");
const fileError = ref("");
const dropDepth = ref(0);
const dragging = computed(() => dropDepth.value > 0);
const formatsShort: Record<WorkflowFormat, string> = {
  text: "译文",
  json: "JSON",
  tags: "标签",
  csv: "CSV",
};
const fileSize = computed(() =>
  file.value
    ? file.value.size >= 1024 * 1024
      ? `${(file.value.size / (1024 * 1024)).toFixed(1)} MiB`
      : `${Math.max(1, Math.round(file.value.size / 1024))} KiB`
    : "",
);
const canRun = computed(
  () =>
    hasInput.value && online.value && chosenCanvasReady.value && !apiError.value && !running.value,
);
const job = ref<ModelJob>();
const liveChat = computed(() => splitQwenOutput(job.value?.partial ?? ""));
const chatThinking = computed(() =>
  job.value?.partial !== undefined
    ? liveChat.value.thinking
    : ((job.value?.result as { thinking?: string } | undefined)?.thinking ?? ""),
);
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
  if ((id === "file" && hasInput.value) || id === "canvas") return "done";
  if (id === "model" && job.value?.status === "completed") return "done";
  if (id === "output" && (output.value || png.value)) return "done";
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
    canvas.value = { ...defaultMossCanvas };
    job.value = undefined;
    jobModel.value = undefined;
    loaded.value = undefined;
    inputText.value = "";
    chatHistory.value = [];
    pendingChat = undefined;
    fileError.value = "";
    dropDepth.value = 0;
    format.value =
      translating.value || chatting.value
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
    loaded.value = undefined;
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
  if (task?.status !== "completed" || !target || target.runtime === "moss") return;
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

function selectFile(files?: ArrayLike<File> | null) {
  if (running.value || !files?.length) return;
  if (files.length !== 1) {
    fileError.value = "每次仅接受一份文件。";
    return;
  }
  const first = files[0];
  if (!first || !definition.value) return;
  if (!first.size || first.size > inputLimit.value) {
    fileError.value = "文件为空或超过该模型的大小限制。";
    return;
  }
  if (!definition.value.inputTypes.includes(first.type || "application/octet-stream")) {
    fileError.value = `当前模型接受 ${definition.value.inputTypes.join("、")}。`;
    return;
  }
  file.value = first;
  fileError.value = "";
  error.value = "";
}

function pickFile(event: Event) {
  const field = event.target as HTMLInputElement;
  selectFile(field.files);
  field.value = "";
}

function clearInput() {
  file.value = undefined;
  inputText.value = "";
  fileError.value = "";
}

function dragEnter(event: DragEvent) {
  if (!running.value && event.dataTransfer?.types.includes("Files")) dropDepth.value++;
}
function dragOver(event: DragEvent) {
  if (event.dataTransfer) event.dataTransfer.dropEffect = running.value ? "none" : "copy";
}
function dropFile(event: DragEvent) {
  dropDepth.value = 0;
  selectFile(event.dataTransfer?.files);
}
function runShortcut(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229 || event.repeat) return;
  const send = chatting.value ? !event.shiftKey && !event.altKey : event.ctrlKey || event.metaKey;
  if (send) {
    event.preventDefault();
    void run();
  }
}

async function run(again = false) {
  if (running.value || (!again && !canRun.value)) return;
  const target = again ? jobModel.value : model.value;
  const currentText = inputText.value.trim();
  const input = textInput.value
    ? inputBytes.value > 0
      ? chatting.value
        ? new File(
            [
              JSON.stringify({
                messages: [...chatHistory.value, { role: "user", content: currentText }],
                thinking: thinkingMode.value,
              }),
            ],
            "chat.json",
            { type: "application/json" },
          )
        : new File([currentText], "input.txt", { type: "text/plain" })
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
        configurableCanvas.value ? { ...canvas.value } : undefined,
      );
      if (session.signal.aborted) return;
      jobModel.value = target;
      job.value = { id, status: "queued" };
      if (chatting.value) pendingChat = { id, text: currentText };
    }
    if (!id) return;
    let streamed: ModelJob | undefined;
    if (isTextChat(target.runtime)) {
      try {
        streamed = await streamModelJob(target, id, session.signal, (status) => {
          job.value = status;
        });
      } catch {
        if (session.signal.aborted) return;
        notice.value = "流式连接中断，继续等待完整结果。";
      }
    }
    const expires = Date.now() + (painting.value ? 32 : 20) * 60_000;
    while (!session.signal.aborted && Date.now() < expires) {
      const status = streamed ?? (await readModelJob(target, id, abort()));
      streamed = undefined;
      if (session.signal.aborted) return;
      job.value = status;
      if (status.status === "completed" || status.status === "failed") {
        if (status.status === "completed" && pendingChat?.id === id) {
          const answer = (status.result as { response?: unknown } | undefined)?.response;
          if (typeof answer === "string") {
            chatHistory.value.push(
              { role: "user", content: pendingChat.text },
              { role: "assistant", content: answer },
            );
            inputText.value = "";
          }
          pendingChat = undefined;
        }
        return;
      }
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
  const panel = resultPanel.value;
  const area = panel?.parentElement;
  if (!panel || !area) return;
  panel.focus({ preventScroll: true });
  area.scrollTop += panel.getBoundingClientRect().top - area.getBoundingClientRect().top;
}

const png = computed(() => {
  const value = (job.value?.result as { png?: unknown } | undefined)?.png;
  return painting.value ? modelPngBlob(value) : undefined;
});
const previewState = computed(() => {
  if (readingOutput.value) return "读取结果中";
  if (running.value && !job.value) return "提交中";
  return job.value ? jobLabels[job.value.status] : "未运行";
});
const previewBusy = computed(
  () =>
    readingOutput.value ||
    running.value ||
    job.value?.status === "queued" ||
    job.value?.status === "running",
);
const resultFilename = computed(() =>
  modelResultName(
    jobModel.value?.id ?? "model",
    job.value?.id ?? "",
    painting.value ? "png" : (output.value?.extension ?? "txt"),
  ),
);
const previewError = computed(
  () =>
    error.value ||
    job.value?.error ||
    outputError.value ||
    (painting.value && job.value?.status === "completed" && !png.value
      ? "模型已结束，未返回可查看的 PNG。"
      : ""),
);
function openResult() {
  const path = png.value
    ? requestModelImageViewer(resultFilename.value, png.value)
    : output.value
      ? requestModelTextViewer(resultFilename.value, output.value.text)
      : undefined;
  if (path) requestWindow({ type: "open", target: path });
  else notice.value = "无法在查看器打开，仍可尝试保存结果。";
}

function copyResult() {
  const current = output.value;
  if (current)
    void copyText(current.text, () => output.value === current).then((ok) => {
      if (output.value === current) notice.value = ok ? "结果已复制" : "复制失败";
    });
}

const savingOutput = ref(false);
const savedOutput = ref<SavedDownload>();
const outputExtension = computed(() =>
  png.value ? "PNG" : (output.value?.extension ?? "TXT").toUpperCase(),
);

async function saveOutput() {
  if (savingOutput.value) return;
  const result = output.value;
  const blob = png.value ?? (result && new Blob([result.text], { type: result.mime }));
  if (!blob) return;
  const current = job.value?.id;
  const filename = resultFilename.value;
  savingOutput.value = true;
  try {
    const status = await downloadFile(filename, blob);
    if (current === job.value?.id && filename === resultFilename.value) {
      savedOutput.value = status;
      notice.value = downloadMessage(status);
    }
  } catch (error) {
    if (current === job.value?.id && filename === resultFilename.value)
      notice.value = error instanceof Error ? error.message : "下载失败";
  } finally {
    savingOutput.value = false;
  }
}
async function showSavedOutput() {
  if (!savedOutput.value) return;
  try {
    await revealDownload(savedOutput.value);
  } catch (error) {
    notice.value = error instanceof Error ? error.message : "无法打开位置";
  }
}
watch([format, () => job.value?.id], () => {
  savedOutput.value = undefined;
  notice.value = "";
});
</script>

<template>
  <div
    data-workflow-workspace
    class="@container/model-flow flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface"
  >
    <header
      class="flex h-10 min-w-0 shrink-0 items-center gap-2 border-b border-line bg-paper/70 px-3"
    >
      <span class="flex shrink-0 items-center gap-1.5 text-xs font-medium text-ink">
        <CircuitBoard :size="15" aria-hidden="true" />接口
      </span>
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
        class="shrink-0 @min-[640px]/model-flow:hidden"
        @click="showResult"
      >
        <ArrowDown :size="14" aria-hidden="true" />查看结果
      </AppButton>
    </header>

    <div data-workflow-content class="flow-content">
      <section
        data-workflow-input
        aria-labelledby="model-flow-input"
        class="flow-input flex min-h-0 min-w-0 flex-col overflow-hidden border-line"
      >
        <header
          class="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line px-3"
        >
          <h3 id="model-flow-input" class="flex items-center gap-2 text-xs font-semibold text-ink">
            <FileInput :size="15" aria-hidden="true" />{{ inputLabel }}
          </h3>
          <span class="text-xs text-ink-soft">{{
            painting
              ? "文生图"
              : translating
                ? "日语 → 中文"
                : chatting
                  ? `已完成 ${chatHistory.length / 2} 轮`
                  : "单文件"
          }}</span>
        </header>
        <div class="flow-scroll flex min-h-0 flex-1 flex-col gap-3 p-3 @min-[640px]/model-flow:p-4">
          <div
            v-if="textInput"
            class="flex min-h-42 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-paper ring-accent/15 motion-safe:transition-[border-color,box-shadow] focus-within:border-accent/75 focus-within:ring-3"
          >
            <label for="local-model-input" class="sr-only">{{ inputLabel }}</label>
            <textarea
              id="local-model-input"
              v-model="inputText"
              :disabled="running"
              :lang="translating ? 'ja' : 'zh'"
              :placeholder="
                painting
                  ? '描述主体、场景和光线，例如薄雾中的山间车站…'
                  : chatting
                    ? '输入问题或需要处理的文本…'
                    : '粘贴或输入日文原文，支持多行…'
              "
              spellcheck="false"
              class="min-h-28 w-full flex-1 resize-none bg-transparent px-3 py-3 text-sm leading-7 text-ink outline-none"
              @keydown.enter="runShortcut"
            ></textarea>
            <label
              v-if="chatting"
              class="flex items-center gap-2 border-t border-line px-3 py-2 text-xs text-ink-soft"
            >
              <input v-model="thinkingMode" type="checkbox" :disabled="running"> 思考模式
            </label>
            <footer
              class="flex h-9 shrink-0 items-center justify-between gap-2 border-t border-line px-2 text-[11px] text-ink-soft"
            >
              <span class="pl-1 tabular-nums" :class="inputTooLarge && 'text-danger'">
                {{ inputBytes.toLocaleString() }} / {{ inputLimit.toLocaleString() }} B
              </span>
              <AppButton
                v-if="chatting"
                size="sm"
                variant="ghost"
                :disabled="running || !chatHistory.length"
                @click="chatHistory = []"
                >新对话</AppButton
              >
              <AppButton
                size="sm"
                variant="ghost"
                icon-label="清空输入"
                :disabled="running || !inputText"
                @click="clearInput"
                ><X :size="14" aria-hidden="true" /></AppButton
              >
            </footer>
          </div>
          <!-- biome-ignore lint/a11y/noStaticElementInteractions: 文件拖放区的等价操作是卡内支持键盘的选择按钮。 -->
          <div
            v-else-if="definition"
            data-model-file-drop
            :data-dragging="dragging || undefined"
            class="group flex self-center w-full max-w-[42rem] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-paper px-3 py-3 text-center motion-safe:transition-colors data-[dragging=true]:border-accent data-[dragging=true]:bg-accent-soft"
            @dragenter.prevent="dragEnter"
            @dragover.prevent="dragOver"
            @dragleave.prevent="dropDepth = Math.max(0, dropDepth - 1)"
            @drop.prevent="dropFile"
          >
            <div
              class="grid h-24 w-full place-items-center overflow-hidden rounded-lg bg-paper-deep/45 @min-[900px]/model-flow:h-48"
            >
              <img
                v-if="fileImageUrl && !inputImageFailed"
                :src="fileImageUrl"
                alt="选中的输入文件预览"
                class="h-full max-h-full max-w-full object-contain"
                @load="inputImageLoaded"
                @error="inputImageFailed = true"
              >
              <span
                v-else
                class="grid size-10 place-items-center rounded-lg bg-accent-soft text-accent motion-safe:transition-transform group-data-[dragging=true]:-translate-y-1"
              >
                <Image v-if="file" :size="19" aria-hidden="true" />
                <Upload v-else :size="19" aria-hidden="true" />
              </span>
            </div>
            <span class="max-w-full truncate text-xs font-medium text-ink" :title="file?.name">
              {{ file?.name ?? "拖入一份本地文件" }}
            </span>
            <span class="text-[11px] text-ink-soft">{{
              file ? [fileSize, fileDimensions].filter(Boolean).join(" · ") : allowedInputFormats
            }}</span>
            <div class="flex flex-wrap items-center justify-center gap-1.5">
              <AppButton size="sm" :disabled="running" @click="fileField?.click()">
                {{ file ? "换一份" : "选择本地文件" }}
              </AppButton>
              <ImageClipboardImport
                v-if="definition.inputTypes.some((type) => type.startsWith('image/'))"
                :key="modelId"
                :disabled="running"
                @files="selectFile"
              />
              <AppButton
                v-if="file"
                size="sm"
                variant="ghost"
                icon-label="移除文件"
                :disabled="running"
                @click="clearInput"
                ><X :size="14" aria-hidden="true" /></AppButton
              >
            </div>
            <input
              ref="fileField"
              type="file"
              hidden
              :disabled="running"
              :accept="definition.inputTypes.join(',')"
              @change="pickFile"
            >
          </div>
          <p v-else class="text-xs text-ink-soft">先从清单选择一个模型。</p>
          <p
            v-if="painting && loaded && !configurableCanvas"
            class="text-xs leading-5 text-ink-soft"
          >
            当前模型接口未提供画布设置，将使用服务默认尺寸。内置服务可停止后重新启动以加载新版。
          </p>
          <p v-if="fileError" role="alert" class="text-xs leading-5 text-danger">{{ fileError }}</p>
        </div>
        <footer
          class="flex h-12 shrink-0 items-center justify-between gap-2 border-t border-line bg-paper/60 px-3"
        >
          <span
            class="min-w-0 truncate text-[11px] text-ink-soft"
            :title="apiError || (!online ? '请先启动模型服务' : undefined)"
          >
            {{
              apiError
                ? "读取接口失败"
                : !online
                  ? "请先启动模型服务"
                  : inputTooLarge
                    ? "输入超过限制"
                    : textInput
                      ? chatting
                        ? "Enter 发送 · Shift + Enter 换行"
                        : "Ctrl / ⌘ + Enter"
                      : hasInput
                        ? "文件已准备"
                        : "等待输入"
            }}
          </span>
          <AppButton
            size="sm"
            variant="primary"
            class="model-run min-w-25 shrink-0"
            :busy="running"
            :disabled="!canRun"
            @click="run()"
            ><Play v-if="!running" :size="14" aria-hidden="true" />{{ runLabel }}</AppButton
          >
        </footer>
      </section>

      <section
        aria-label="处理步骤"
        data-workflow-flow
        class="flow-steps flex min-h-0 min-w-0 flex-col overflow-hidden border-line bg-paper/40"
      >
        <header class="flex h-11 shrink-0 items-center justify-between border-b border-line px-3">
          <h3 class="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <CircuitBoard :size="15" aria-hidden="true" />处理步骤
          </h3>
          <span class="text-[11px] text-ink-soft">{{ definition?.stages.length ?? 0 }} 步</span>
        </header>
        <div class="flow-scroll min-h-0 flex-1 px-3 py-3">
          <ol
            v-if="definition"
            class="flow-stage-list"
            :style="{ '--stage-count': definition.stages.length }"
          >
            <li
              v-for="(step, index) in definition.stages"
              :key="step.id"
              :data-workflow-step="step.id"
              :data-state="stepState(step.id)"
              :aria-current="stepState(step.id) === 'current' ? 'step' : undefined"
              class="group flex min-w-0 gap-2"
            >
              <div class="flex w-6 shrink-0 flex-col items-center" aria-hidden="true">
                <span
                  class="grid size-6 shrink-0 place-items-center rounded-full border border-line bg-paper text-[11px] font-semibold text-ink-soft motion-safe:transition-colors group-data-[state=current]:border-accent group-data-[state=current]:bg-accent-soft group-data-[state=current]:text-accent group-data-[state=done]:border-accent/35 group-data-[state=done]:text-accent"
                >
                  <Check v-if="stepState(step.id) === 'done'" :size="13" />
                  <template v-else>{{ index + 1 }}</template>
                </span>
                <span
                  v-if="index < definition.stages.length - 1"
                  class="stage-link mt-1 w-px flex-1 bg-line"
                ></span>
              </div>
              <div class="min-w-0 flex-1 pb-2">
                <h4 class="text-xs leading-6 font-semibold text-ink">
                  {{ step.name
                  }}<span v-if="stepState(step.id) === 'done'" class="sr-only">（已完成）</span>
                </h4>
                <MossCanvasNode
                  v-if="step.id === 'canvas' && configurableCanvas"
                  v-model="canvas"
                  :disabled="running"
                />
                <p v-else class="text-[11px] leading-4 text-ink-soft">{{ step.detail }}</p>
              </div>
            </li>
          </ol>
          <p v-if="apiError" role="alert" class="mt-2 break-words text-xs leading-5 text-danger">
            {{ apiError }}
          </p>
        </div>
      </section>

      <section
        ref="resultPanel"
        tabindex="-1"
        aria-labelledby="model-workflow-output-heading"
        data-workflow-output
        class="flow-output @container/workflow-output flex min-h-0 min-w-0 flex-col overflow-hidden bg-paper/40"
      >
        <header
          class="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line px-3"
        >
          <h3
            id="model-workflow-output-heading"
            class="flex shrink-0 items-center gap-2 text-xs font-semibold text-ink"
          >
            <SquareTerminal :size="15" aria-hidden="true" />模型输出
          </h3>
          <span class="flex min-w-0 items-center gap-1.5 text-xs text-ink-soft" role="status">
            <span
              class="size-1.5 shrink-0 rounded-full"
              :class="
                previewBusy
                  ? 'bg-accent motion-safe:animate-pulse'
                  : job?.status === 'completed'
                    ? 'bg-accent'
                    : 'bg-line'
              "
              aria-hidden="true"
            ></span>
            <span class="truncate">{{ previewState }}</span>
          </span>
        </header>

        <div
          data-workflow-result-toolbar
          class="flex h-10 min-w-0 shrink-0 items-center justify-between gap-2 border-b border-line px-3"
        >
          <nav
            v-if="!painting && definition && definition.formats.length > 1"
            aria-label="输出格式"
            class="segmented shrink-0"
            data-workflow-format
          >
            <AppButton
              v-for="value in definition.formats"
              :key="value"
              variant="segment"
              size="sm"
              :aria-pressed="format === value"
              :aria-label="formats[value]"
              :title="formats[value]"
              @click="format = value"
              >{{
                formatsShort[value]
              }}</AppButton
            >
          </nav>
          <span
            v-else
            class="shrink-0 rounded bg-paper px-2 py-1 font-mono text-xs text-ink-soft"
            >{{
              painting ? "PNG" : formatsShort[format]
            }}</span
          >
          <code
            class="min-w-0 truncate text-[11px] text-ink-soft"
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
        </div>

        <div class="flow-scroll min-h-0 flex-1 px-3 py-3 @min-[640px]/model-flow:px-4">
          <details
            v-if="chatting && chatThinking"
            open
            class="mb-3 rounded-xl border border-line bg-paper p-3 text-sm"
          >
            <summary class="cursor-pointer text-ink-soft">思考过程</summary>
            <pre
              class="mt-2 whitespace-pre-wrap break-words font-sans text-xs leading-6"
            >{{ chatThinking }}</pre>
          </details>
          <p
            v-if="previewError"
            role="alert"
            class="mb-3 break-words rounded-lg border border-danger/20 bg-paper px-3 py-2 text-xs leading-5 text-danger"
          >
            {{ previewError }}
          </p>
          <LocalModelResultPreview
            :image="png"
            :image-mode="painting"
            :text="
              painting
                ? undefined
                : chatting && job?.partial !== undefined
                  ? liveChat.response || undefined
                  : output?.text
            "
            :prose="format === 'text' || format === 'tags'"
            :thinking="!!previewBusy"
            :waiting="readingOutput ? '正在读取输出' : '模型正在处理'"
            :empty="
              previewError
                ? '可查看上方提示，或重新运行。'
                : painting
                  ? '生成后的 PNG 会显示在这里。'
                  : '运行后可阅读、复制或保存结果。'
            "
            @open="openResult"
          />
        </div>
        <footer
          class="flex min-h-12 shrink-0 flex-wrap items-center gap-1.5 border-t border-line bg-paper/60 px-3 py-1.5"
        >
          <AppButton
            size="sm"
            class="shrink-0"
            :disabled="savingOutput || (!png && !output)"
            @click="saveOutput"
          >
            <Download :size="14" aria-hidden="true" />{{
              savingOutput ? "正在下载" : painting ? "下载 PNG" : `下载 ${outputExtension}`
            }}
          </AppButton>
          <AppButton
            v-if="savedOutput"
            size="sm"
            variant="ghost"
            title="打开下载文件位置"
            @click="showSavedOutput"
            ><FolderOpen :size="14" />位置</AppButton
          >
          <AppButton size="sm" variant="ghost" :disabled="!png && !output" @click="openResult">
            <ArrowUpRight :size="14" aria-hidden="true" />{{
              painting ? "图片查看器" : "文本查看器"
            }}
          </AppButton>
          <AppButton
            v-if="!painting"
            size="sm"
            variant="ghost"
            :disabled="!output"
            @click="copyResult"
          >
            <Copy :size="14" aria-hidden="true" />复制
          </AppButton>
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
          <span
            class="min-w-0 flex-1 truncate text-[11px] text-ink-soft"
            :title="notice"
            role="status"
            >{{
              notice
            }}</span
          >
        </footer>
      </section>
    </div>
  </div>
</template>

<style scoped>
.flow-content {
  display: grid;
  min-width: 0;
  min-height: 0;
  flex: 1;
  align-content: start;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: clamp(16rem, 43vh, 24rem) 13rem clamp(16rem, 47vh, 26rem);
  grid-template-areas: "input" "steps" "output";
  overflow: auto;
  overscroll-behavior: contain;
}

.flow-input {
  grid-area: input;
  border-bottom-width: 1px;
}
.flow-steps {
  grid-area: steps;
  border-bottom-width: 1px;
}
.flow-output {
  grid-area: output;
}
.flow-content:has([data-moss-canvas]) {
  grid-template-rows: clamp(16rem, 43vh, 24rem) 18rem clamp(16rem, 47vh, 26rem);
}
.flow-steps .flow-scroll {
  overflow: auto;
  overscroll-behavior: contain;
}
.flow-stage-list {
  display: grid;
  gap: 0.5rem;
}

@container model-flow (min-width: 640px) {
  .flow-content {
    align-content: stretch;
    grid-template-columns: minmax(16rem, 5fr) minmax(0, 6fr);
    grid-template-rows: 8rem minmax(0, 1fr);
    grid-template-areas: "steps steps" "input output";
    overflow: hidden;
  }
  .flow-content:has([data-moss-canvas]) {
    grid-template-rows: 11rem minmax(0, 1fr);
  }
  .flow-input {
    border-right-width: 1px;
    border-bottom-width: 0;
  }
  .flow-scroll {
    overflow: auto;
    overscroll-behavior: contain;
  }
  .flow-stage-list {
    grid-template-columns: repeat(var(--stage-count, 3), minmax(0, 1fr));
  }
  .stage-link {
    display: none;
  }
}

@container model-flow (min-width: 1180px) {
  .flow-content {
    grid-template-columns: minmax(17rem, 4fr) clamp(11rem, 13cqi, 15rem) minmax(22rem, 6fr);
    grid-template-rows: minmax(0, 1fr);
    grid-template-areas: "input steps output";
  }
  .flow-content:has([data-moss-canvas]) {
    grid-template-rows: minmax(0, 1fr);
  }
  .flow-steps {
    border-right-width: 1px;
    border-bottom-width: 0;
  }
  .flow-stage-list {
    grid-template-columns: minmax(0, 1fr);
  }
  .stage-link {
    display: block;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .model-run > svg {
    transition: transform 150ms ease-out;
  }
  .model-run:hover:not(:disabled) > svg {
    transform: translateX(2px);
  }
  .model-run:active:not(:disabled) > svg {
    transform: translateX(1px) scale(0.9);
  }
}
</style>
