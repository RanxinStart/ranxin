<script setup lang="ts">
import {
  Activity,
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  Copy,
  Cpu,
  FileInput,
  FolderOpen,
  GitBranch,
  HardDrive,
  Settings,
} from "@lucide/vue";
import { localModelFolderKey, modelModeKey } from "@shared/preferences";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import AppSelect from "@/components/base/AppSelect.vue";
import ImageClipboardImport from "@/components/base/ImageClipboardImport.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import LocalModelResultPreview from "@/components/local-models/LocalModelResultPreview.vue";
import LocalModelWorkflow from "@/components/local-models/LocalModelWorkflow.vue";
import { modelResultName } from "@/components/local-models/modelResult";
import { useWindowCommands } from "@/composables/useWindowCommands";
import { copyText } from "@/lib/copyText";
import { usePreference } from "@/lib/desktopPreferences";
import {
  downloadFile,
  downloadMessage,
  revealDownload,
  type SavedDownload,
} from "@/lib/fileDownload";
import { endpoint, readModelJob, submitModelFile, workflowFor } from "@/lib/localModelWorkflow";
import { modelPngBlob, requestModelImageViewer } from "@/lib/mediaViewer";
import { requestModelTextViewer } from "@/lib/textViewer";
import {
  LOCAL_MODELS,
  type LocalModel,
  type LocalModelStatus,
  MODEL_API_PROTOCOL,
  type ModelDownload,
  modelDownloadActive,
  type PerformanceMode,
  performanceModes,
} from "../../../shared/local-models";

const root = ref("");
const folder = usePreference(localModelFolderKey, "");
const mode = usePreference<PerformanceMode>(modelModeKey, "balanced");
const modeOptions = (Object.keys(performanceModes) as PerformanceMode[]).map((value) => ({
  value,
  label: performanceModes[value].label + "模式",
}));
const requestWindow = useWindowCommands();
const inventory = ref<LocalModelStatus[]>([]);
const online = ref<Record<string, number>>({});
const compute = ref<Record<string, string>>({});
const queue = ref<Record<string, { id: string; status: string }[]>>({});
const busy = ref(false);
const error = ref("");
const feedback = ref("");
const slots = computed(() =>
  LOCAL_MODELS.map((model) => ({
    model,
    status: inventory.value.find(({ id }) => id === model.id),
  })),
);
const selected = ref<string>(LOCAL_MODELS[0]?.id ?? "");
const operation = ref<"launch" | "workflow">("launch");
const workflowMounted = ref(false);
function openWorkflow() {
  workflowMounted.value = true;
  operation.value = "workflow";
}
const detail = computed(() => slots.value.find(({ model }) => model.id === selected.value));
const readyCount = computed(
  () => slots.value.filter(({ status }) => status?.files.every((file) => file.present)).length,
);
const serviceCount = computed(() => Object.keys(online.value).length);
const queuedCount = computed(() =>
  Object.values(online.value).reduce((sum, count) => sum + count, 0),
);
const inventoryLoaded = ref(false);
let refreshPending = false;
let timer: ReturnType<typeof setInterval> | undefined;

type Action =
  | { download: string }
  | { cancel: string }
  | { start: string; provider: "cpu" | "dml" | "cuda" }
  | { stop: string };
const provider = ref<"cpu" | "dml" | "cuda">("cpu");
watch(selected, () => {
  provider.value =
    detail.value?.model.runtime === "moss" ||
    detail.value?.model.translationProfile === "galtransl-v4"
      ? "cuda"
      : "cpu";
});

async function refresh(directory?: string, action?: Action, quiet = false) {
  if (busy.value) return;
  const expectedFolder = folder.value;
  busy.value = true;
  if (!quiet) error.value = "";
  try {
    const res = await fetch(
      "/api/local-models",
      directory === undefined
        ? undefined
        : {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Ranxin-Action": "local-models" },
            body: JSON.stringify({
              root: directory,
              ...action,
              mode: action && "start" in action ? mode.value : undefined,
            }),
          },
    );
    const data = await res.json();
    if (folder.value !== expectedFolder) return;
    if (!res.ok) throw new Error(data.error ?? "无法读取模型目录");
    if (
      !Array.isArray(data.models) ||
      data.models.some((model: LocalModelStatus) => typeof model.runtimeAvailable !== "boolean")
    )
      throw new Error("工作台后端尚未更新，请使用「刷新工作台」加载新的模型管理服务。");
    root.value = data.root;
    inventory.value = data.models;
    inventoryLoaded.value = true;
  } catch (cause) {
    if (folder.value === expectedFolder)
      error.value = cause instanceof Error ? cause.message : "模型目录请求失败";
  } finally {
    busy.value = false;
    if (refreshPending) {
      refreshPending = false;
      void refresh(folder.value || undefined);
    }
  }
}

watch(folder, () => {
  root.value = "";
  inventory.value = [];
  inventoryLoaded.value = false;
  if (busy.value) refreshPending = true;
  else void refresh(folder.value || undefined);
});

async function probe() {
  const statuses = await Promise.all(
    LOCAL_MODELS.map(async (model) => {
      try {
        const res = await fetch(`${endpoint(model)}/health`, { signal: AbortSignal.timeout(1200) });
        const data = await res.json();
        return res.ok && data.protocol === MODEL_API_PROTOCOL && data.id === model.id
          ? ([model.id, data.pending, data.provider] as const)
          : undefined;
      } catch {
        return undefined;
      }
    }),
  );
  online.value = Object.fromEntries(
    statuses.flatMap((status) => (status ? [[status[0], status[1]]] : [])),
  );
  compute.value = Object.fromEntries(
    statuses.flatMap((status) => (status ? [[status[0], status[2]]] : [])),
  );
  const model = detail.value?.model;
  if (!model || online.value[model.id] === undefined) return;
  try {
    const response = await fetch(`${endpoint(model)}${workflowFor(model).paths.submit}`, {
      signal: AbortSignal.timeout(1200),
    });
    const jobs = await response.json();
    if (response.ok && Array.isArray(jobs)) queue.value[model.id] = jobs;
  } catch {
    // 保留上次读到的队列，下一轮重新读取。
  }
}

onMounted(() => {
  void refresh(folder.value || undefined);
  void probe();
  timer = setInterval(() => {
    if (document.hidden) return;
    void probe();
    if (
      inventory.value.some(
        ({ download, service }) =>
          modelDownloadActive(download) ||
          service?.state === "starting" ||
          service?.state === "stopping" ||
          service?.state === "ready",
      )
    ) {
      void refresh(root.value, undefined, true);
    }
    if (call.value?.state === "queued" || call.value?.state === "running") void updateCall();
  }, 1500);
});
onUnmounted(() => clearInterval(timer));

async function copy(text: string) {
  feedback.value = (await copyText(text)) ? "已复制" : "复制失败，请检查剪贴板权限";
}

function copyResearch() {
  return copy(
    "请为 Ranxin 工作台「本地模型」调研我需要的本地模型。核实用途、官方发行版本、许可证、权重文件的精确字节数和 SHA-256、计算资源及耗电，并注明实测或估算。在清单登记独立端口、输入类型和运行方式。只有支持该模型输入输出的运行适配器才能部署。",
  );
}

function copyDownload(model: LocalModel, status?: LocalModelStatus) {
  const target = status?.directory ?? `${root.value} / ${model.id}`;
  const files = model.files.map(
    (file) =>
      `${file.name}（${file.size}） ${file.url ?? `${model.source}/resolve/${model.revision}/${file.name}`} SHA-256 ${file.sha256}`,
  );
  return copy(
    [
      `请帮我下载 ${model.name}。`,
      `实际目标文件夹：${target}`,
      ...files,
      "保留官方文件名，先写临时文件并校验再落盘，保留已有完整文件。工作台会按目录和文件识别，无需生成标记文件。完成后报告路径和校验结果。",
    ].join("\n"),
  );
}

const call = ref<{
  model: LocalModel;
  id: string;
  state: string;
  output?: string;
  image?: Blob;
  error?: string;
}>();
const submitting = ref(false);
function submit(event: Event, model: LocalModel) {
  const input = event.target as HTMLInputElement;
  void submitFiles(input.files, model);
  input.value = "";
}
async function submitFiles(files: ArrayLike<File> | null, model: LocalModel) {
  if (
    !files?.length ||
    submitting.value ||
    !modelOnline.value ||
    service.value?.state === "stopping"
  )
    return;
  if (files.length !== 1) {
    feedback.value = "每次仅接受一份文件。";
    return;
  }
  const image = files[0];
  if (!image) return;
  feedback.value = "";
  submitting.value = true;
  try {
    const id = await submitModelFile(model, image, AbortSignal.timeout(30_000));
    call.value = { model, id, state: "queued" };
    await updateCall();
  } catch (cause) {
    feedback.value = cause instanceof Error ? cause.message : "提交失败";
  } finally {
    submitting.value = false;
  }
}

async function updateCall() {
  const current = call.value;
  if (!current) return;
  try {
    const data = await readModelJob(current.model, current.id, AbortSignal.timeout(1500));
    if (call.value !== current) return;
    const image =
      current.model.runtime === "moss" && data.status === "completed"
        ? modelPngBlob((data.result as { png?: unknown } | undefined)?.png)
        : undefined;
    call.value = {
      ...current,
      state: data.status,
      image,
      error:
        data.error ??
        (current.model.runtime === "moss" && data.status === "completed" && !image
          ? "模型已结束，未返回可查看的 PNG。"
          : undefined),
      output:
        data.status === "completed" && current.model.runtime !== "moss"
          ? (data.output?.text ?? JSON.stringify(data.result, null, 2))
          : undefined,
    };
  } catch (cause) {
    if (call.value === current)
      feedback.value = cause instanceof Error ? cause.message : "无法读取任务结果";
  }
}
function openJob(model: LocalModel, job: { id: string; status: string }) {
  call.value = { model, id: job.id, state: job.status };
  void updateCall();
}

const downloadLabels: Record<ModelDownload["state"], string> = {
  verifying: "校验文件",
  downloading: "下载中",
  cancelling: "正在取消",
  cancelled: "已取消",
  completed: "下载完成",
  failed: "下载失败",
};
const serviceLabels: Record<string, string> = {
  starting: "正在加载模型",
  ready: "托管服务在线",
  stopping: "等待队列完成后停止",
  failed: "启动或运行失败",
  stopped: "服务未运行",
};
const computeLabels: Record<string, string> = {
  cpu: "CPU",
  cuda: "CUDA",
  dml: "DirectML",
  external: "外部适配器",
};
function dataSize(bytes: number) {
  return bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toFixed(1)} MB`
    : `${Math.round(bytes / 1000)} KB`;
}

const stateLabels: Record<string, string> = {
  queued: "排队中",
  running: "运行中",
  completed: "已完成",
  failed: "失败",
};

const pane = ref<"files" | "service">("files");
const modelOptions = LOCAL_MODELS.map(({ id, name }) => ({ value: id, label: name }));
const modelStatus = computed(() => detail.value?.status);
const download = computed(() => modelStatus.value?.download);
const downloading = computed(() => modelDownloadActive(download.value));
const filesReady = computed(() => modelStatus.value?.files.filter(({ present }) => present).length);
const service = computed(() => modelStatus.value?.service);
const modelOnline = computed(
  () => detail.value && online.value[detail.value.model.id] !== undefined,
);
const managedService = computed(() =>
  ["starting", "ready", "stopping"].includes(service.value?.state ?? ""),
);
const canStart = computed(
  () =>
    !!root.value &&
    !busy.value &&
    !!modelStatus.value?.runtimeAvailable &&
    modelStatus.value.files.every(({ present }) => present) &&
    !modelOnline.value &&
    !downloading.value,
);
const modelQueue = computed(() =>
  detail.value && modelOnline.value ? (queue.value[detail.value.model.id] ?? []) : [],
);
const currentCall = computed(() =>
  call.value?.model.id === selected.value ? call.value : undefined,
);
const savingCall = ref(false);
const savedCall = ref<SavedDownload>();
watch(
  () => currentCall.value?.id,
  () => {
    savedCall.value = undefined;
  },
);
async function downloadCallResult() {
  const item = currentCall.value;
  if (savingCall.value || !item) return;
  const blob =
    item.image ??
    (item.output !== undefined
      ? new Blob([item.output], { type: "application/json;charset=utf-8" })
      : undefined);
  if (!blob) return;
  savingCall.value = true;
  try {
    const result = await downloadFile(
      modelResultName(item.model.id, item.id, item.image ? "png" : "json"),
      blob,
    );
    if (currentCall.value?.id === item.id) {
      savedCall.value = result;
      feedback.value = downloadMessage(result);
    }
  } catch (error) {
    if (currentCall.value?.id === item.id)
      feedback.value = error instanceof Error ? error.message : "下载失败";
  } finally {
    savingCall.value = false;
  }
}
async function showSavedCall() {
  if (!savedCall.value) return;
  try {
    await revealDownload(savedCall.value);
  } catch (error) {
    feedback.value = error instanceof Error ? error.message : "无法打开位置";
  }
}
function openCallResult() {
  const item = currentCall.value;
  if (!item) return;
  const path = item.image
    ? requestModelImageViewer(modelResultName(item.model.id, item.id, "png"), item.image)
    : item.output !== undefined
      ? requestModelTextViewer(modelResultName(item.model.id, item.id, "json"), item.output)
      : undefined;
  if (path) requestWindow({ type: "open", target: path });
  else feedback.value = "无法在查看器打开此输出。";
}
const listStatus = computed(() =>
  error.value ? "读取失败" : !inventoryLoaded.value ? "正在读取" : "已同步",
);
const downloadLabel = computed(() =>
  download.value
    ? downloadLabels[download.value.state]
    : !inventoryLoaded.value
      ? error.value
        ? "状态未知"
        : "读取状态"
      : filesReady.value === detail.value?.model.files.length
        ? "文件已就绪"
        : "等待下载",
);
const serviceLabel = computed(() =>
  modelOnline.value && service.value?.state !== "stopping"
    ? service.value?.state === "ready"
      ? "托管在线"
      : "独立运行"
    : !inventoryLoaded.value && !error.value
      ? "检查中"
      : serviceLabels[service.value?.state ?? "stopped"],
);
</script>

<template>
  <AppWorkspace label="本地模型" :scroll="false">
    <template #toolbar>
      <div class="flex w-full min-w-0 items-center justify-between gap-2">
        <span
          class="hidden min-w-0 items-center gap-2 text-xs font-medium text-ink-soft @min-[600px]/app:flex"
        >
          <Cpu :size="15" class="shrink-0" aria-hidden="true" />
          <span class="truncate">模型管理</span>
        </span>
        <div class="flex min-w-0 flex-wrap items-center gap-1">
          <div class="w-28" title="所有模型在下次启动时使用所选模式">
            <AppSelect v-model="mode" label="性能模式，重启模型服务后生效" :options="modeOptions" />
          </div>
          <AppButton
            size="sm"
            variant="ghost"
            @click="requestWindow({ type: 'open', target: { path: '/resource-monitor' } })"
          >
            <Activity :size="15" aria-hidden="true" />查看监控
          </AppButton>
          <AppButton
            size="sm"
            variant="ghost"
            class="hidden @min-[580px]/app:inline-flex"
            @click="copyResearch"
            ><Copy :size="14" aria-hidden="true" />新增模型 · 复制给 AI</AppButton
          >
          <AppButton
            size="sm"
            variant="ghost"
            class="@min-[580px]/app:hidden"
            icon-label="新增模型 · 复制给 AI"
            @click="copyResearch"
            ><Copy :size="15" aria-hidden="true" /></AppButton
          >
          <AppButton
            variant="ghost"
            size="sm"
            icon-label="本地模型设置"
            @click="
              requestWindow({
                type: 'open',
                target: { path: '/settings', query: { section: 'local-models' } },
              })
            "
            ><Settings :size="17" aria-hidden="true" /></AppButton
          >
        </div>
      </div>
    </template>

    <div
      data-model-workspace
      class="grid h-full min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden @min-[560px]/app:grid-cols-[clamp(11rem,21cqi,16rem)_minmax(0,1fr)] @min-[560px]/app:grid-rows-[minmax(0,1fr)]"
    >
      <aside
        aria-label="模型清单"
        data-model-catalog
        class="flex min-h-0 min-w-0 flex-col overflow-hidden border-line bg-paper @min-[560px]/app:border-r"
      >
        <div
          class="hidden h-11 shrink-0 items-center justify-between gap-2 border-b border-line px-3 @min-[560px]/app:flex"
        >
          <h2 class="text-xs font-semibold text-ink">模型清单</h2>
          <span class="rounded bg-surface px-1.5 py-0.5 text-xs text-ink-soft tabular-nums">{{
            modelOptions.length
          }}</span>
        </div>
        <div
          class="flex h-11 min-w-0 items-center gap-2 border-b border-line px-3 @min-[560px]/app:hidden"
        >
          <span class="shrink-0 text-xs font-medium text-ink">选择模型</span>
          <AppSelect
            v-if="modelOptions.length"
            v-model="selected"
            label="选择模型"
            :options="modelOptions"
          />
          <span v-else class="text-xs text-ink-soft">暂无登记</span>
        </div>
        <div
          class="hidden min-h-0 flex-1 overflow-auto overscroll-contain p-2 @min-[560px]/app:block"
        >
          <button
            v-for="{ model, status } in slots"
            :key="model.id"
            type="button"
            :aria-pressed="selected === model.id"
            class="mb-1 flex min-h-16 w-full min-w-0 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            :class="
              selected === model.id
                ? 'border-accent/25 bg-accent-soft'
                : 'border-transparent hover:bg-surface'
            "
            @click="selected = model.id"
          >
            <span
              class="grid size-8 shrink-0 place-items-center rounded-md border border-line bg-surface text-accent"
              ><Cpu :size="17" aria-hidden="true" /></span
            >
            <span class="min-w-0">
              <span
                class="block line-clamp-2 leading-4 text-xs font-semibold text-ink"
                :title="model.name"
                >{{
                  model.name
                }}</span
              >
              <span class="mt-1 block truncate text-[11px] text-ink-soft">
                {{
                  modelDownloadActive(status?.download)
                    ? "处理中"
                    : status?.files.every(({ present }) => present)
                      ? "文件就绪"
                      : status
                        ? "待下载"
                        : error
                          ? "状态未知"
                          : "读取中"
                }}
                {{ online[model.id] !== undefined ? " · 服务在线" : "" }}
              </span>
            </span>
          </button>
          <p v-if="!slots.length" class="p-2 text-xs leading-5 text-ink-soft">
            还没有登记模型。使用上方「新增模型」复制调研指令。
          </p>
        </div>
        <dl
          class="hidden shrink-0 grid-cols-2 gap-2 border-t border-line px-3 py-2 text-xs tabular-nums @min-[560px]/app:grid"
        >
          <div class="min-w-0">
            <dt class="truncate text-ink-soft">文件就绪</dt>
            <dd class="mt-0.5 font-semibold text-ink">
              {{ inventoryLoaded ? readyCount : "—" }} / {{ slots.length }}
            </dd>
          </div>
          <div class="min-w-0">
            <dt class="truncate text-ink-soft">服务在线</dt>
            <dd class="mt-0.5 font-semibold text-ink">{{ serviceCount }}</dd>
          </div>
        </dl>
      </aside>

      <main
        data-model-inspector
        aria-label="模型检视"
        class="flex min-h-0 min-w-0 flex-col overflow-hidden bg-surface"
      >
        <header
          class="flex h-14 min-w-0 shrink-0 items-center gap-3 border-b border-line bg-paper px-3"
        >
          <div class="min-w-0 flex-1">
            <h2 class="truncate text-sm font-semibold text-ink" :title="detail?.model.name">
              {{ detail?.model.name ?? "未选择模型" }}
            </h2>
            <p class="mt-0.5 truncate text-[11px] text-ink-soft" :title="detail?.model.purpose">
              {{ detail?.model.purpose ?? "选择模型查看文件与调用信息" }}
            </p>
          </div>
          <nav aria-label="模型检视分区" class="segmented shrink-0 @min-[1080px]/app:hidden">
            <AppButton
              variant="segment"
              size="sm"
              :aria-pressed="pane === 'files'"
              @click="pane = 'files'"
              >文件</AppButton
            >
            <AppButton
              variant="segment"
              size="sm"
              :aria-pressed="pane === 'service'"
              @click="pane = 'service'"
              >操作</AppButton
            >
          </nav>
        </header>

        <div
          class="grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] @min-[1080px]/app:grid-cols-[clamp(17rem,22cqi,26rem)_minmax(0,1fr)]"
        >
          <section
            aria-labelledby="local-model-files-heading"
            data-model-files
            class="@container/model-files min-h-0 min-w-0 flex-col overflow-hidden border-line @min-[1080px]/app:flex @min-[1080px]/app:border-r"
            :class="pane === 'files' ? 'flex' : 'hidden'"
          >
            <header
              class="flex h-11 min-w-0 shrink-0 items-center justify-between gap-2 border-b border-line px-3"
            >
              <h3
                id="local-model-files-heading"
                class="flex shrink-0 items-center gap-2 text-xs font-semibold text-ink"
              >
                <HardDrive :size="15" aria-hidden="true" />模型文件
              </h3>
              <span class="truncate text-xs text-ink-soft tabular-nums"
                >{{ filesReady ?? "—" }} / {{ detail?.model.files.length ?? 0 }} 已就绪</span
              >
            </header>
            <div
              class="flex h-11 min-w-0 shrink-0 items-center gap-1.5 overflow-auto overscroll-contain border-b border-line bg-paper/60 px-3"
            >
              <AppButton
                :disabled="!detail || !root || busy || downloading"
                size="sm"
                variant="primary"
                class="min-w-24 shrink-0"
                @click="detail && refresh(root, { download: detail.model.id })"
                ><ArrowDownToLine :size="14" aria-hidden="true" />{{
                  download?.state === "failed" || download?.state === "cancelled"
                    ? "重试下载"
                    : detail && filesReady === detail.model.files.length
                      ? "校验文件"
                      : "一键下载"
                }}</AppButton
              >
              <AppButton
                size="sm"
                class="shrink-0"
                :disabled="!detail || busy || !downloading || download?.state === 'cancelling'"
                @click="detail && refresh(root, { cancel: detail.model.id })"
                >取消下载</AppButton
              >
              <AppButton
                size="sm"
                variant="ghost"
                class="shrink-0"
                :disabled="!detail || !root"
                @click="detail && copyDownload(detail.model, detail.status)"
                title="复制给 AI 下载"
                ><Copy :size="14" aria-hidden="true" />
                <span class="sr-only @min-[320px]/model-files:not-sr-only">复制给 AI 下载</span>
              </AppButton>
            </div>
            <div
              class="min-h-0 flex-1 overflow-auto overscroll-contain px-3 py-3 @min-[1080px]/app:px-4"
            >
              <div v-if="detail" class="space-y-4">
                <ul
                  class="divide-y divide-line overflow-hidden rounded-lg border border-line bg-paper"
                >
                  <li
                    v-for="file in detail.model.files"
                    :key="file.name"
                    class="flex min-h-10 min-w-0 items-center gap-2 px-3 py-1.5"
                  >
                    <Check
                      v-if="
                        detail.status?.files.some((item) => item.name === file.name && item.present)
                      "
                      :size="15"
                      class="shrink-0 text-accent"
                      aria-label="已就绪"
                    />
                    <ArrowDownToLine
                      v-else
                      :size="15"
                      class="shrink-0 text-ink-soft"
                      aria-hidden="true"
                    />
                    <code class="min-w-0 flex-1 break-all text-xs text-ink">{{ file.name }}</code>
                    <span class="shrink-0 text-xs text-ink-soft tabular-nums">{{ file.size }}</span>
                  </li>
                </ul>
                <div class="space-y-2 rounded-lg border border-line bg-paper px-3 py-2.5">
                  <div class="flex min-w-0 items-baseline justify-between gap-2 text-xs">
                    <span class="min-w-0 truncate font-medium text-ink" :title="download?.file"
                      >{{ downloadLabel }}{{
                        downloading && download?.file ? ` · ${download.file}` : ""
                      }}</span
                    >
                    <span v-if="download" class="shrink-0 text-ink-soft tabular-nums"
                      >{{ dataSize(download.bytes) }} / {{ dataSize(download.totalBytes) }}</span
                    >
                    <span v-else class="shrink-0 text-ink-soft">传输 / 校验</span>
                  </div>
                  <progress
                    aria-label="模型下载进度"
                    class="model-progress block h-1.5 w-full overflow-hidden rounded-full"
                    :value="download?.bytes ?? (filesReady === detail.model.files.length ? 1 : 0)"
                    :max="download?.totalBytes || 1"
                  />
                  <p
                    v-if="download?.error"
                    role="alert"
                    class="break-all text-xs leading-5 text-danger"
                  >
                    {{ download.error }}
                  </p>
                </div>
                <dl class="divide-y divide-line border-y border-line text-xs">
                  <div class="grid grid-cols-[4rem_minmax(0,1fr)] gap-2 py-2.5">
                    <dt class="font-medium text-ink">运行资源</dt>
                    <dd class="min-w-0 text-ink-soft">{{ detail.model.resourceEstimate }}</dd>
                  </div>
                  <div class="grid grid-cols-[4rem_minmax(0,1fr)] gap-2 py-2.5">
                    <dt class="font-medium text-ink">模型目录</dt>
                    <dd class="min-w-0 break-all text-ink-soft">
                      {{ detail.status?.directory ?? "等待读取模型目录" }}
                    </dd>
                  </div>
                  <div class="grid grid-cols-[4rem_minmax(0,1fr)] gap-2 py-2.5">
                    <dt class="font-medium text-ink">来源许可</dt>
                    <dd class="min-w-0 text-ink-soft">
                      <a
                        :href="detail.model.source"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="text-accent underline underline-offset-2"
                        >模型来源</a
                      >
                      · {{ detail.model.license }}
                    </dd>
                  </div>
                </dl>
                <p v-if="error" role="alert" class="break-all text-xs leading-5 text-danger">
                  {{ error }}
                </p>
              </div>
              <p v-else class="px-2 py-5 text-xs text-ink-soft">从模型清单选择一个模型。</p>
            </div>
          </section>

          <section
            aria-label="模型操作"
            data-model-operations
            class="min-h-0 min-w-0 flex-col overflow-hidden @min-[1080px]/app:flex"
            :class="pane === 'service' ? 'flex' : 'hidden'"
          >
            <header
              class="flex h-11 min-w-0 shrink-0 items-center justify-between gap-2 border-b border-line px-3"
            >
              <nav aria-label="模型操作模式" class="segmented shrink-0">
                <AppButton
                  variant="segment"
                  size="sm"
                  :aria-pressed="operation === 'launch'"
                  @click="operation = 'launch'"
                  ><Activity :size="14" aria-hidden="true" />启动</AppButton
                >
                <AppButton
                  variant="segment"
                  size="sm"
                  :aria-pressed="operation === 'workflow'"
                  @click="openWorkflow"
                  ><GitBranch :size="14" aria-hidden="true" />工作流</AppButton
                >
              </nav>
              <span class="flex min-w-0 items-center gap-1.5 text-xs text-ink-soft">
                <span
                  class="size-1.5 shrink-0 rounded-full"
                  :class="modelOnline ? 'bg-accent' : 'bg-line'"
                  aria-hidden="true"
                ></span>
                <span class="truncate" :title="serviceLabel"
                  >{{ serviceLabel }}{{
                    service?.mode
                      ? " · " +
                        performanceModes[service.mode].label +
                        (service.mode !== mode ? "（重启生效）" : "")
                      : ""
                  }}</span
                >
              </span>
            </header>
            <div
              v-show="operation === 'launch'"
              data-model-service
              class="@container/model-launch flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
            >
              <div
                class="flex h-11 min-w-0 shrink-0 items-center gap-1.5 overflow-auto overscroll-contain border-b border-line bg-paper/60 px-3"
              >
                <AppButton
                  size="sm"
                  class="min-w-22 shrink-0"
                  :variant="managedService ? 'secondary' : 'primary'"
                  :disabled="managedService ? busy || service?.state === 'stopping' : !canStart"
                  @click="
                    detail &&
                      (managedService
                        ? refresh(root, { stop: detail.model.id })
                        : refresh(root, { start: detail.model.id, provider }))
                  "
                  >{{
                    managedService ? "停止服务" : "启动服务"
                  }}</AppButton
                >
                <div class="w-33 shrink-0">
                  <span v-if="detail?.model.runtime === 'moss'" class="text-xs text-ink-soft"
                    >CUDA · CPU 卸载</span
                  >
                  <AppSelect
                    v-else-if="detail && detail.model.runtime !== 'external' && !modelOnline"
                    v-model="provider"
                    label="计算设备"
                    :options="[
                      { value: 'cpu', label: 'CPU' },
                      detail.model.runtime === 'galtransl' ||
                      detail.model.runtime === 'qwen-chat' ||
                      detail.model.runtime === 'lfm-chat'
                        ? { value: 'cuda', label: 'CUDA（NVIDIA）' }
                        : { value: 'dml', label: 'DirectML（Windows GPU）' },
                    ]"
                  />
                  <span v-else class="block truncate text-xs text-ink-soft">{{
                    detail && modelOnline
                      ? (computeLabels[compute[detail.model.id] ?? ""] ?? "本地")
                      : detail
                        ? "外部适配器"
                        : "—"
                  }}</span>
                </div>
                <AppButton
                  v-if="detail?.model.inputTypes.includes('text/plain')"
                  @click="openWorkflow"
                  >{{
                    detail.model.runtime === "moss"
                      ? "输入提示词"
                      : detail.model.runtime === "qwen-chat" || detail.model.runtime === "lfm-chat"
                        ? "输入对话"
                        : "输入日文"
                  }}</AppButton
                >
                <label
                  v-else
                  class="relative flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-line bg-paper px-2 text-xs font-medium text-ink focus-within:outline-2 focus-within:outline-accent"
                  :class="
                    detail && modelOnline && service?.state !== 'stopping' && !submitting
                      ? 'cursor-pointer hover:bg-accent-soft'
                      : 'opacity-50'
                  "
                >
                  <FileInput :size="14" aria-hidden="true" />选择文件并提交
                  <input
                    class="sr-only"
                    type="file"
                    :accept="detail?.model.inputTypes.join(',')"
                    :disabled="
                      !detail || !modelOnline || service?.state === 'stopping' || submitting
                    "
                    @change="detail && submit($event, detail.model)"
                  >
                </label>
                <ImageClipboardImport
                  v-if="detail?.model.inputTypes.some((type) => type.startsWith('image/'))"
                  :key="detail.model.id"
                  label="粘贴图片并提交"
                  :disabled="!modelOnline || service?.state === 'stopping' || submitting"
                  @files="submitFiles($event, detail.model)"
                />
              </div>
              <div class="flex h-10 min-w-0 shrink-0 items-center gap-2 border-b border-line px-3">
                <code
                  class="min-w-0 flex-1 truncate text-[11px] text-ink-soft"
                  :title="detail && endpoint(detail.model) + workflowFor(detail.model).paths.submit"
                  >{{
                    detail
                      ? endpoint(detail.model) + workflowFor(detail.model).paths.submit
                      : "暂无模型接口"
                  }}</code
                >
                <AppButton
                  size="sm"
                  variant="ghost"
                  class="shrink-0"
                  :disabled="!detail"
                  @click="
                    detail && copy(endpoint(detail.model) + workflowFor(detail.model).paths.submit)
                  "
                  ><Copy :size="14" aria-hidden="true" />复制地址</AppButton
                >
              </div>
              <div
                class="grid min-h-0 min-w-0 flex-1 grid-rows-[minmax(0,2fr)_minmax(0,3fr)] overflow-hidden @min-[700px]/model-launch:grid-cols-[clamp(13rem,29cqi,22rem)_minmax(0,1fr)] @min-[700px]/model-launch:grid-rows-[minmax(0,1fr)]"
              >
                <section
                  aria-label="任务队列"
                  data-model-queue
                  class="flex min-h-0 min-w-0 flex-col overflow-hidden border-b border-line @min-[700px]/model-launch:border-r @min-[700px]/model-launch:border-b-0"
                >
                  <div
                    class="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line bg-paper/60 px-3 text-xs"
                  >
                    <h4 class="font-semibold text-ink">任务队列</h4>
                    <span class="truncate text-ink-soft tabular-nums">{{
                      detail && modelOnline ? `${online[detail.model.id]} 个待处理` : "服务离线"
                    }}</span>
                  </div>
                  <div class="min-h-0 flex-1 overflow-auto overscroll-contain">
                    <ul v-if="detail && modelQueue.length" class="divide-y divide-line">
                      <li v-for="job in modelQueue" :key="job.id">
                        <button
                          type="button"
                          class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                          :class="currentCall?.id === job.id ? 'bg-accent-soft' : 'hover:bg-paper'"
                          :aria-pressed="currentCall?.id === job.id"
                          @click="openJob(detail.model, job)"
                        >
                          <code>{{ job.id.slice(0, 8) }}</code
                          ><span>{{ stateLabels[job.status] ?? job.status }}</span>
                        </button>
                      </li>
                    </ul>
                    <p v-else class="px-3 py-2.5 text-xs leading-5 text-ink-soft">
                      {{
                        modelStatus?.runtimeAvailable === false
                          ? "需要先部署外部适配器。"
                          : modelOnline
                            ? "暂无任务。提交后可在此查看。"
                            : "启动服务后可提交任务并查看队列。"
                      }}
                    </p>
                    <p
                      v-if="service?.error || error"
                      role="alert"
                      class="px-3 pb-2.5 break-all text-xs leading-5 text-danger"
                    >
                      {{ service?.error || error }}
                    </p>
                  </div>
                </section>
                <section
                  aria-label="调用结果"
                  data-model-result
                  class="flex min-h-0 min-w-0 flex-col overflow-hidden bg-paper/50"
                >
                  <div
                    class="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line px-3 text-xs"
                  >
                    <h4 class="shrink-0 font-semibold text-ink">调用结果</h4>
                    <span class="min-w-0 flex-1 truncate text-ink-soft">{{
                      currentCall
                        ? (stateLabels[currentCall.state] ?? currentCall.state)
                        : "未选任务"
                    }}</span>
                    <AppButton
                      size="sm"
                      variant="ghost"
                      class="shrink-0"
                      :disabled="!currentCall"
                      @click="updateCall"
                      >刷新结果</AppButton
                    >
                  </div>
                  <div class="min-h-0 flex-1 overflow-auto overscroll-contain px-3 py-3">
                    <p
                      v-if="currentCall?.error"
                      role="alert"
                      class="mb-2 break-words text-xs text-danger"
                    >
                      {{ currentCall.error }}
                    </p>
                    <LocalModelResultPreview
                      :image="currentCall?.image"
                      :text="currentCall?.output"
                      :image-mode="detail?.model.runtime === 'moss'"
                      :thinking="
                        currentCall?.state === 'queued' || currentCall?.state === 'running'
                      "
                      waiting="等待模型返回结果"
                      :empty="currentCall ? '可在上方刷新结果。' : '提交任务或在队列中选择任务。'"
                      @open="openCallResult"
                    />
                  </div>
                  <footer
                    class="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-t border-line bg-paper/60 px-3 py-1.5"
                  >
                    <AppButton
                      size="sm"
                      :disabled="
                        savingCall || (!currentCall?.image && currentCall?.output === undefined)
                      "
                      @click="downloadCallResult"
                    >
                      <ArrowDownToLine :size="14" aria-hidden="true" />{{
                        savingCall
                          ? "正在下载"
                          : detail?.model.runtime === "moss"
                            ? "下载 PNG"
                            : "下载 JSON"
                      }}
                    </AppButton>
                    <AppButton
                      v-if="savedCall"
                      size="sm"
                      variant="ghost"
                      title="打开下载文件位置"
                      @click="showSavedCall"
                      ><FolderOpen :size="14" />位置</AppButton
                    >
                    <AppButton
                      size="sm"
                      variant="ghost"
                      :disabled="!currentCall?.image && currentCall?.output === undefined"
                      @click="openCallResult"
                      ><ArrowUpRight :size="14" aria-hidden="true" />{{
                        detail?.model.runtime === "moss" ? "图片查看器" : "文本查看器"
                      }}</AppButton
                    >
                  </footer>
                </section>
              </div>
            </div>
            <LocalModelWorkflow
              v-if="workflowMounted"
              v-show="operation === 'workflow'"
              :model-id="selected"
              :online="online"
            />
          </section>
        </div>
      </main>
    </div>

    <template #status>
      <div data-model-status class="flex h-4 w-full min-w-0 items-center gap-2">
        <span class="inline-flex shrink-0 items-center gap-1 tabular-nums"
          ><Activity :size="12" aria-hidden="true" />待处理 {{ queuedCount }}</span
        >
        <span class="hidden shrink-0 @min-[560px]/app:inline">{{ listStatus }}</span>
        <span
          class="inline-flex min-w-0 flex-1 items-center gap-1"
          :title="error || feedback || root || '正在读取模型目录'"
        >
          <FolderOpen :size="12" class="shrink-0" aria-hidden="true" />
          <span class="truncate" role="status">{{
            error || feedback || root || "读取模型目录…"
          }}</span>
        </span>
        <button
          type="button"
          class="shrink-0 truncate rounded text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
          :disabled="busy"
          @click="refresh(folder || undefined)"
        >
          {{ error ? "重试" : "刷新" }}
        </button>
      </div>
    </template>
  </AppWorkspace>
</template>

<style scoped>
.model-progress {
  appearance: none;
  background: var(--color-line);
}
.model-progress::-webkit-progress-bar {
  background: var(--color-line);
}
.model-progress::-webkit-progress-value {
  border-radius: 9999px;
  background: var(--color-accent);
}
.model-progress::-moz-progress-bar {
  border-radius: 9999px;
  background: var(--color-accent);
}
</style>
