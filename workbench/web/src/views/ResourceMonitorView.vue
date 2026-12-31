<script setup lang="ts">
import {
  Activity,
  ArrowUpRight,
  Cpu,
  HardDrive,
  Layers,
  MemoryStick,
  Monitor,
  Network,
  Pause,
  Play,
} from "@lucide/vue";
import { type PerformanceMode, performanceModes, type ResourceReport } from "@shared/local-models";
import { modelModeKey } from "@shared/preferences";
import { type HostActivity, hostActivityRefreshMs } from "@shared/resource-monitor";
import { type StorageUsage, storageRefreshMs, type VolumeCapacity } from "@shared/storage-usage";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { computed, markRaw, onUnmounted, ref } from "vue";
import { client, errorMessage } from "@/api";
import AppButton from "@/components/base/AppButton.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import DashboardGrid from "@/components/desktop/DashboardGrid.vue";
import type { DashboardCard } from "@/components/desktop/dashboardGrid";
import { useWindowCommands } from "@/composables/useWindowCommands";
import { useWindowView } from "@/composables/windowView";
import { usePreference } from "@/lib/desktopPreferences";
import {
  mergeStorageVolumes,
  storageDashboardCardSize,
  storageVolumeLimit,
} from "@/lib/storageDashboard";
import ServiceConfirmDialog from "@/popup/service/ServiceConfirmDialog.vue";

const mode = usePreference<PerformanceMode>(modelModeKey, "balanced");
const requestWindow = useWindowCommands();
const windowView = useWindowView();
const visibility = useDocumentVisibility();
type MonitorSample = ResourceReport & { hostActivity?: HostActivity | null };
const history = ref<MonitorSample[]>([]);
const storage = ref<StorageUsage>();
const memoryCleanup = ref<{ supported: boolean; blocked: boolean }>();
const openingConfirmation = ref(false);
const cleaning = ref(false);
const cleanResult = ref("");
const cleanError = ref("");
const volumes = ref<VolumeCapacity[]>([]);
const volumeCount = computed(() => volumes.value.length);
const visibleVolumes = computed(() => volumes.value.slice(0, storageVolumeLimit));
const hiddenVolumeCount = computed(() => Math.max(0, volumes.value.length - storageVolumeLimit));
const storageMessage = computed(() => {
  const value = storage.value;
  if (volumes.value.length) return "";
  if (!value) return data.value ? "需更新工作台服务以读取磁盘空间。" : "正在连接工作台服务…";
  if (value.state === "loading") return "正在读取本地磁盘…";
  if (value.state === "unavailable") return "暂时无法读取，稍后会自动重试。";
  if (value.state === "unsupported") return "当前系统未提供磁盘监控。";
  if (!volumes.value.length) return "没有检测到可监控的本地磁盘卷。";
  return "";
});
const storageNote = computed(() => {
  const value = storage.value;
  if (
    error.value ||
    value?.state === "stale" ||
    (volumes.value.length &&
      (!value ||
        value.state === "loading" ||
        value.state === "unsupported" ||
        value.state === "unavailable"))
  )
    return "保留上次读数";
  if (value && "partial" in value && value.partial) return "部分卷读数未更新";
  return "";
});
const data = computed(() => history.value.at(-1));
const selectedGpu = ref(0);
const gpuIndex = computed(() => {
  const gpus = data.value?.gpus ?? [];
  return (
    gpus.find(({ index }) => index === selectedGpu.value)?.index ??
    gpus[0]?.index ??
    selectedGpu.value
  );
});
const gpuDetails = computed(() => data.value?.gpus?.find(({ index }) => index === gpuIndex.value));
const gpu = computed(() => gpuForSample(data.value));
const host = computed(() => data.value?.hostActivity);
const cpuDetails = computed(() => data.value?.cpuDetails);
const active = computed(() => data.value?.active);
const modes = Object.keys(performanceModes) as PerformanceMode[];
const policy = computed(() => performanceModes[mode.value]);
const error = ref("");
const paused = ref(false);
const memoryDisabled = computed(() => {
  if (error.value) return "监控连接中断，暂不可清理。";
  const state = memoryCleanup.value;
  if (!state) return data.value ? "需更新工作台服务以使用清理。" : "正在获取清理状态…";
  if (!state.supported) return "仅 Windows 可清理工作集。";
  if (state.blocked) return "托管模型或清理任务正在运行。";
  return "";
});
const life = new AbortController();
let pending = false;
async function sample() {
  if (pending || paused.value || visibility.value === "hidden") return;
  pending = true;
  try {
    const res = await fetch("/api/local-models/resources", {
      cache: "no-store",
      signal: AbortSignal.any([life.signal, AbortSignal.timeout(4500)]),
    });
    if (!res.ok) throw Error();
    const {
      storage: diskUsage,
      memoryCleanup: cleanup,
      ...value
    }: MonitorSample & {
      storage?: StorageUsage;
      memoryCleanup?: { supported: boolean; blocked: boolean };
    } = await res.json();
    if (!value.at || !value.waiting) throw Error();
    if (!paused.value) {
      storage.value = diskUsage;
      volumes.value = mergeStorageVolumes(volumes.value, diskUsage);
      memoryCleanup.value = cleanup;
      if (value.at !== data.value?.at) history.value = [...history.value.slice(-59), value];
    }
    error.value = "";
  } catch {
    error.value = "监控连接中断，正在重试。请确认工作台已加载最新后端。";
  } finally {
    pending = false;
  }
}
useIntervalFn(sample, 1000, { immediateCallback: true });
onUnmounted(() => life.abort());
function toggle() {
  paused.value = !paused.value;
  if (!paused.value) void sample();
}
const gb = (value: number) => (value / 1024).toFixed(1);
type CleanupResult = {
  attempted: number;
  trimmed: number;
  beforeBytes: number;
  afterBytes: number;
};

async function confirmMemoryCleanup() {
  if (memoryDisabled.value || openingConfirmation.value || cleaning.value) return;
  openingConfirmation.value = true;
  try {
    const approved = await useFunctionComponent({
      viewId: windowView ?? "default",
      component: markRaw(ServiceConfirmDialog),
      props: {
        title: "清理内存工作集？",
        description: "只裁剪当前用户会话中有窗口且可操作的普通应用，不结束进程。",
        lines: [
          "应用再次读取这部分内存时可能短暂变慢。",
          "跳过工作台和系统进程；有托管模型或模型文件任务时不运行。",
        ],
        confirmText: "确认清理",
      },
    });
    if (approved !== true || life.signal.aborted || memoryDisabled.value) return;
    cleaning.value = true;
    cleanResult.value = "";
    cleanError.value = "";
    const { data: result } = await client.post<CleanupResult>(
      "/local-models/resources/memory-cleanup",
      { confirmed: true },
      {
        headers: { "x-ranxin-action": "resource-memory-cleanup" },
        timeout: 12000,
        signal: life.signal,
      },
    );
    const nowAvailable = `${diskSize(result.beforeBytes)} → ${diskSize(result.afterBytes)}`;
    cleanResult.value =
      result.trimmed > 0
        ? `已处理 ${result.trimmed}/${result.attempted} 个 · 可用 ${nowAvailable}`
        : result.attempted
          ? `未裁剪任何进程，可能权限不足 · 可用 ${nowAvailable}`
          : "没有可清理的当前会话普通应用。";
    void sample();
  } catch (err) {
    if (!life.signal.aborted) cleanError.value = errorMessage(err);
  } finally {
    openingConfirmation.value = false;
    cleaning.value = false;
  }
}
const diskPercent = ({ totalBytes, freeBytes }: VolumeCapacity) =>
  Math.round(1000 * (1 - freeBytes / totalBytes)) / 10;
const diskUnits = ["B", "KiB", "MiB", "GiB", "TiB"] as const;
const diskSize = (bytes: number) => {
  let unit = 0;
  let value = bytes;
  while (value >= 1024 && unit < diskUnits.length - 1) {
    unit++;
    value /= 1024;
  }
  return `${value.toFixed(unit ? 1 : 0)} ${diskUnits[unit]}`;
};
const pct = (v: number | null | undefined) => (v == null ? "—" : v + "%");
const availableRam = (s: MonitorSample) => s.hostActivity?.availableMemoryBytes ?? s.free * 2 ** 20;
const ramLoad = (s: MonitorSample) =>
  s.ram > 0 ? Math.max(0, Math.round((1 - availableRam(s) / (s.ram * 2 ** 20)) * 100)) : null;
const pagingLoad = (s: MonitorSample) => {
  const paging = s.hostActivity?.paging;
  return paging?.totalBytes ? Math.min(100, (100 * paging.usedBytes) / paging.totalBytes) : null;
};
const rate = (value: number | null | undefined) => (value == null ? "—" : `${diskSize(value)}/s`);
const uptime = computed(() => {
  if (!cpuDetails.value) return "—";
  const minutes = Math.floor(cpuDetails.value.uptime / 60);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  return `${days ? `${days} 天 ` : ""}${hours} 小时 ${minutes % 60} 分`;
});
function gpuForSample(sample: MonitorSample | undefined) {
  if (sample?.gpus) return sample.gpus.find(({ index }) => index === gpuIndex.value);
  return gpuIndex.value === 0 ? sample?.gpu : null;
}
function videoMemoryLoad(sample?: MonitorSample) {
  const device = gpuForSample(sample);
  return device ? (1 - device.free / device.memory) * 100 : null;
}
function curve(get: (s: MonitorSample) => number | null | undefined, scale = 100) {
  return history.value
    .map((s, i) => {
      const v = get(s),
        previous = history.value[i - 1];
      if (v == null) return "";
      const x = history.value.length === 1 ? 293 : 2 + (i * 291) / (history.value.length - 1);
      const y = 102 - Math.min(100, (100 * v) / scale);
      return !previous || get(previous) == null ? `M${x - 2} ${y}h2` : `L${x} ${y}`;
    })
    .join(" ");
}
const ioCards = [
  {
    key: "diskActivity",
    title: "磁盘读写",
    icon: HardDrive,
    first: "读取",
    second: "写入",
    detail: "块设备",
  },
  {
    key: "network",
    title: "网络流量",
    icon: Network,
    first: "接收",
    second: "发送",
    detail: "非回环接口",
  },
] as const;
type ActivityKey = (typeof ioCards)[number]["key"];
function ioRows(key: ActivityKey, sample?: HostActivity | null) {
  if (key === "diskActivity") {
    return sample?.disks?.map((disk) => ({
      name: disk.name,
      first: disk.readBytesPerSecond,
      second: disk.writeBytesPerSecond,
      operations: disk.readOperationsPerSecond + disk.writeOperationsPerSecond,
    }));
  }
  return sample?.network?.map((adapter) => ({
    name: adapter.name,
    first: adapter.receiveBytesPerSecond,
    second: adapter.sendBytesPerSecond,
    operations: null,
  }));
}
function ioTotal(key: ActivityKey, direction: "first" | "second", sample?: HostActivity | null) {
  return ioRows(key, sample)?.reduce((sum, row) => sum + row[direction], 0);
}
const ioCharts = computed(() =>
  ioCards.map((card) => {
    const rows = ioRows(card.key, host.value);
    const first = (sample: MonitorSample) => ioTotal(card.key, "first", sample.hostActivity);
    const second = (sample: MonitorSample) => ioTotal(card.key, "second", sample.hostActivity);
    const scale = Math.max(
      1,
      ...history.value.map((sample) => Math.max(first(sample) ?? 0, second(sample) ?? 0)),
    );
    return {
      ...card,
      rows,
      scale,
      firstCurve: curve(first, scale),
      secondCurve: curve(second, scale),
    };
  }),
);
const staticCards = [
  { key: "gpu", size: "2x2" },
  { key: "video", size: "2x1" },
  { key: "jobs", size: "2x2" },
  { key: "cpu", size: "1x1" },
  { key: "ram", size: "2x1" },
  { key: "policy", size: "2x1" },
] as const satisfies readonly DashboardCard[];
const cards = (columns: number, columnWidth: number): readonly DashboardCard[] => [
  ...staticCards,
  { key: "storage", size: storageDashboardCardSize(volumeCount.value, columns, columnWidth) },
  { key: "cpuDetails", size: "2x2" },
  { key: "paging", size: "2x1" },
  { key: "diskActivity", size: "2x2" },
  { key: "network", size: "2x2" },
];
const memoryStatus = computed(
  () =>
    cleanError.value || cleanResult.value || memoryDisabled.value || "只调整工作集，不结束程序。",
);
</script>
<template>
  <AppWorkspace label="资源监控" :scroll="false">
    <template #toolbar>
      <div class="flex min-w-0 flex-1 items-center gap-2 text-xs text-ink-soft">
        <Activity :size="16" class="shrink-0 text-accent" />
        <span class="min-w-0 truncate" :title="error || undefined">{{
          paused ? "已暂停" : error ? "连接中断 · 重试中" : data ? "实时采样 · 1 秒" : "正在采样"
        }}</span>
        <span v-if="error" class="sr-only" role="alert">{{ error }}</span>
        <span class="shrink-0 tabular-nums">{{
          data ? new Date(data.at).toLocaleTimeString() : "—"
        }}</span>
        <AppButton class="ml-auto shrink-0" size="sm" variant="ghost" @click="toggle"
          ><component :is="paused ? Play : Pause" :size="14" />{{
            paused ? "继续" : "暂停"
          }}</AppButton
        >
        <AppButton
          class="shrink-0"
          size="sm"
          variant="ghost"
          @click="requestWindow({ type: 'open', target: { path: '/local-models' } })"
          >本地模型<ArrowUpRight :size="14" /></AppButton
        >
      </div>
    </template>
    <div class="monitor text-ink">
      <DashboardGrid
        class="dashboard"
        :cards="cards"
        :min-column-width="145"
        :max-column-width="196"
        :gap="10"
        :square-rows="{ minHeight: 156 }"
      >
        <template #gpu>
          <article class="hero">
            <header>
              <Monitor :size="16" />GPU 利用率
              <select
                v-if="(data?.gpus?.length ?? 0) > 1"
                :value="gpuIndex"
                class="ml-auto max-w-full rounded-md border border-line bg-paper px-2 py-1 text-xs"
                aria-label="选择显卡"
                @change="selectedGpu = Number(($event.target as HTMLSelectElement).value)"
              >
                <option v-for="device in data?.gpus" :key="device.index" :value="device.index">
                  GPU {{ device.index }} · {{ device.name }}
                </option>
              </select>
              <span v-else class="ml-auto truncate">{{ gpu?.name ?? "等待 NVIDIA 数据" }}</span>
            </header>
            <div class="flex flex-wrap items-end justify-between gap-1">
              <strong>{{ pct(gpu?.load) }}</strong><small>最近 {{ history.length }} 次采样</small>
            </div>
            <svg
              v-if="gpu"
              viewBox="0 0 295 104"
              preserveAspectRatio="none"
              class="plot flex-1"
              role="img"
              aria-label="GPU 利用率历史"
            >
              <path :d="curve((s) => gpuForSample(s)?.load)" stroke="#21b997" />
            </svg>
            <p v-else class="my-auto text-xs text-ink-soft">
              暂无显卡数据。请检查 NVIDIA 驱动与 nvidia-smi。
            </p>
            <footer>
              <span>{{ gpu?.power == null ? "—" : Math.round(gpu.power) + " W" }}</span
              ><span>{{ gpu?.temperature == null ? "—" : gpu.temperature + " °C" }}</span
              ><small>整卡读数</small>
            </footer>
            <small v-if="gpuDetails" class="flex flex-wrap gap-x-3">
              <span>风扇 {{ pct(gpuDetails.fan) }}</span>
              <span>核心频率 {{ gpuDetails.clock == null ? "—" : `${gpuDetails.clock} MHz` }}</span>
              <span>显存活动 {{ pct(gpuDetails.memoryActivity) }}</span>
            </small>
          </article>
        </template>
        <template #video>
          <article class="video">
            <header>
              显存
              <span class="ml-auto">{{
                gpu ? gb(gpu.memory - gpu.free) + " / " + gb(gpu.memory) + " GiB" : "—"
              }}</span>
            </header>
            <svg
              v-if="gpu"
              viewBox="0 0 295 104"
              preserveAspectRatio="none"
              class="plot flex-1"
              aria-label="显存占用趋势"
              role="img"
            >
              <path :d="curve(videoMemoryLoad)" stroke="#21b997" />
            </svg>
            <div class="meter">
              <i :style="{ width: `${videoMemoryLoad(data) ?? 0}%` }"></i>
            </div>
            <small>
              {{ gpu ? "剩余 " + gb(gpu.free) + " GiB" : "暂无读数" }}
              <span v-if="gpuIndex === 0">
                · 预留目标 {{ gb(active ? performanceModes[active.mode].vram : policy.vram) }} GiB
              </span>
            </small>
          </article>
        </template>
        <template #cpu>
          <article>
            <header><Cpu :size="16" />CPU</header>
            <strong>{{ pct(data?.cpu) }}</strong>
            <svg
              viewBox="0 0 295 104"
              preserveAspectRatio="none"
              class="plot flex-1"
              aria-hidden="true"
            >
              <path :d="curve((s) => s.cpu)" stroke="var(--color-accent)" />
            </svg>
            <small>{{ data ? data.cores + " 个逻辑处理器" : "" }}</small>
          </article>
        </template>
        <template #ram>
          <article class="memory-card">
            <header>
              <MemoryStick :size="16" />系统内存
              <AppButton
                class="ml-auto shrink-0"
                size="sm"
                variant="secondary"
                :busy="cleaning"
                :disabled="Boolean(memoryDisabled) || openingConfirmation"
                @click="confirmMemoryCleanup"
                >清理内存</AppButton
              >
            </header>
            <div class="memory-body">
              <div>
                <strong>{{ pct(data ? ramLoad(data) : null) }}</strong>
                <small class="block whitespace-nowrap">{{
                  data
                    ? "可用 " + gb(availableRam(data) / 2 ** 20) + " / " + gb(data.ram) + " GiB"
                    : "暂无读数"
                }}</small>
              </div>
              <svg
                viewBox="0 0 295 104"
                preserveAspectRatio="none"
                class="plot"
                role="img"
                aria-label="系统内存利用率历史"
              >
                <path :d="curve(ramLoad)" stroke="#a78bfa" />
              </svg>
            </div>
            <small class="memory-status" :class="{ 'text-ochre': cleanError }" role="status">{{
              memoryStatus
            }}</small>
          </article>
        </template>

        <template #cpuDetails>
          <article class="detail-card">
            <header><Cpu :size="16" />逻辑处理器</header>
            <small v-if="cpuDetails?.model" :title="cpuDetails.model" class="truncate">{{
              cpuDetails.model
            }}</small>
            <ul
              v-if="cpuDetails?.loads.length"
              class="core-list min-h-0 flex-1 overflow-auto"
              aria-label="逐逻辑处理器利用率"
            >
              <li v-for="(load, index) in cpuDetails.loads" :key="index" class="min-w-0 space-y-1">
                <div class="flex justify-between gap-1 text-xs">
                  <span>CPU {{ index }}</span><span>{{ pct(load) }}</span>
                </div>
                <div class="meter" aria-hidden="true">
                  <i :style="{ width: `${load ?? 0}%` }"></i>
                </div>
              </li>
            </ul>
            <small v-else class="flex-1">暂无逐核读数</small>
            <div class="flex flex-wrap gap-x-3">
              <small>运行时长 {{ uptime }}</small>
              <small>进程 {{ host?.processes ?? "—" }}</small>
            </div>
            <small v-if="cpuDetails?.loadAverage" class="whitespace-normal">
              1 / 5 / 15 分钟负载
              {{ cpuDetails.loadAverage.map((value) => value.toFixed(2)).join(" / ") }}
            </small>
          </article>
        </template>
        <template #paging>
          <article>
            <header><MemoryStick :size="16" />交换空间 / 分页文件</header>
            <template v-if="host?.paging?.totalBytes">
              <small
                >已用 {{ diskSize(host.paging.usedBytes) }} /
                {{ diskSize(host.paging.totalBytes) }}</small
              >
              <svg
                viewBox="0 0 295 104"
                preserveAspectRatio="none"
                class="plot flex-1"
                role="img"
                aria-label="交换空间或分页文件占用趋势"
              >
                <path :d="curve(pagingLoad)" stroke="#a78bfa" />
              </svg>
            </template>
            <small v-else>{{ host?.paging ? "系统未配置" : "暂无读数" }}</small>
          </article>
        </template>
        <template v-for="card in ioCharts" :key="card.key" #[card.key]>
          <article class="detail-card">
            <header><component :is="card.icon" :size="16" />{{ card.title }}</header>
            <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              <span
                >{{ card.first }}
                <b class="io-first">{{ rate(ioTotal(card.key, "first", host)) }}</b></span
              >
              <span
                >{{ card.second }}
                <b class="io-second">{{ rate(ioTotal(card.key, "second", host)) }}</b></span
              >
            </div>
            <svg
              viewBox="0 0 295 104"
              preserveAspectRatio="none"
              class="plot io-plot"
              role="img"
              aria-label="双向速率趋势"
            >
              <path :d="card.firstCurve" class="io-first" stroke="currentColor" />
              <path :d="card.secondCurve" class="io-second" stroke="currentColor" />
            </svg>
            <ul
              v-if="card.rows?.length"
              class="min-h-0 flex-1 space-y-1 overflow-auto"
              :aria-label="card.detail"
            >
              <li
                v-for="row in card.rows"
                :key="row.name"
                class="border-t border-line py-1 text-xs"
              >
                <b class="block truncate" :title="row.name">{{ row.name }}</b>
                <div class="flex flex-wrap gap-x-3 text-ink-soft">
                  <span>{{ card.first }} {{ rate(row.first) }}</span>
                  <span>{{ card.second }} {{ rate(row.second) }}</span>
                  <span v-if="row.operations != null">{{ Math.round(row.operations) }} IOPS</span>
                </div>
              </li>
            </ul>
            <small v-else class="flex-1">{{
              card.rows ? `未检测到${card.detail}` : "正在等待采样或系统暂未提供读数"
            }}</small>
            <small>
              {{ card.key === "network" ? "接口合计（含虚拟网卡）" : card.detail }} · 约
              {{ hostActivityRefreshMs / 1000 }} 秒更新
              <span v-if="card.firstCurve || card.secondCurve">
                · 曲线上限 {{ rate(card.scale) }}</span
              >
            </small>
          </article>
        </template>
        <template #jobs>
          <article class="jobs">
            <header>
              <Layers :size="16" />模型任务<span class="ml-auto whitespace-nowrap"
                >等待 {{ data?.waiting.length ?? 0 }}</span
              >
            </header>
            <div class="min-h-0 flex-1 space-y-2 overflow-auto">
              <b>{{ active?.model ?? (data ? "当前无运行任务" : "正在连接") }}</b>
              <div v-if="active">
                <small
                  >{{ active.phase === "load" ? "加载中" : "推理中" }} ·
                  {{ performanceModes[active.mode].label }} ·
                  {{ Math.max(0, Math.floor(((data?.at ?? 0) - active.since) / 1000)) }} 秒</small
                >
                <template v-if="active.steps"
                  ><div class="meter my-2">
                    <i :style="{ width: (100 * (active.step ?? 0)) / active.steps + '%' }"></i>
                  </div>
                  <small>采样 {{ active.step }} / {{ active.steps }}</small></template
                >
              </div>
              <div
                v-for="task in data?.waiting"
                :key="task.model"
                class="border-t border-line pt-2 text-xs"
              >
                {{ task.model }} · {{ task.reason }}
              </div>
            </div>
            <small>仅统计各托管服务正在申请或占用资源的任务。</small>
          </article>
        </template>

        <template #storage>
          <article class="storage">
            <header>
              <HardDrive :size="16" />磁盘空间
              <span class="ml-auto whitespace-nowrap">约 {{ storageRefreshMs / 1000 }} 秒更新</span>
            </header>
            <p v-if="storageMessage" class="flex-1 text-xs text-ink-soft">{{ storageMessage }}</p>
            <ul
              v-else
              class="volume-list"
              :class="{ 'volume-list--multi': volumes.length >= 5 }"
              aria-label="各磁盘卷"
            >
              <li v-for="disk in visibleVolumes" :key="disk.id">
                <div class="volume-heading">
                  <b class="truncate" :title="disk.label">{{ disk.label }}</b>
                  <span>{{ diskPercent(disk) }}%</span>
                </div>
                <div class="meter" aria-hidden="true">
                  <i :style="{ width: diskPercent(disk) + '%' }"></i>
                </div>
                <div class="volume-amounts">
                  <small>已用 {{ diskSize(disk.totalBytes - disk.freeBytes) }}</small>
                  <small>剩余 {{ diskSize(disk.freeBytes) }}</small>
                  <small>总计 {{ diskSize(disk.totalBytes) }}</small>
                </div>
              </li>
            </ul>
            <small class="volume-footer" aria-live="polite">
              <span v-if="hiddenVolumeCount">另有 {{ hiddenVolumeCount }} 个卷未展示 · </span>
              <span>{{
                storageNote ||
                (volumeCount || storage?.state === "ready"
                  ? `${volumeCount} 个磁盘卷`
                  : "磁盘卷数量暂未知")
              }}</span>
            </small>
          </article>
        </template>
        <template #policy>
          <article class="policy">
            <header>性能模式<span class="ml-auto">下次启动服务生效</span></header>
            <div class="flex flex-wrap gap-1">
              <AppButton
                v-for="key in modes"
                :key="key"
                size="sm"
                :variant="key === mode ? 'primary' : 'secondary'"
                :aria-pressed="key === mode"
                @click="mode = key"
                >{{
                  performanceModes[key].label
                }}</AppButton
              >
            </div>
            <div class="overflow-auto text-xs leading-5">
              <p>推理线程 {{ policy.threads }} · 显存预留 {{ gb(policy.vram) }} GiB</p>
              <p>
                内存预留 {{ gb(policy.ram) }} GiB ·
                {{ mode === "full" ? "正常" : mode === "balanced" ? "低于正常" : "低" }}优先级
              </p>
              <small>MOSS 采样占比目标 {{ policy.duty }}%；瞬时 GPU 可达 100%。</small>
            </div>
          </article>
        </template>
      </DashboardGrid>
    </div>
  </AppWorkspace>
</template>
<style scoped>
.monitor {
  container: monitor / size;
  block-size: 100%;
  overflow-y: auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
}
.dashboard {
  flex: 1 0 0;
  padding: clamp(8px, 1.15cqi, 20px);
}
.dashboard :deep([data-dashboard-card]) {
  container-type: inline-size;
}
.policy {
  justify-content: flex-start;
  gap: 4px;
  padding-block: 8px;
}
.policy > div:last-child {
  font-size: clamp(12px, 4.15cqi, 14px);
  line-height: 1.35;
}
.policy small {
  font-size: 12px;
}
article {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  min-height: 0;
  gap: clamp(5px, 2.4cqi, 12px);
  padding: clamp(10px, 4.5cqi, 18px);
  border-radius: clamp(10px, 5cqi, 18px);
  background: var(--color-paper);
  border: 1px solid var(--color-line);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
:deep([data-dashboard-columns="1"]) article {
  min-block-size: 10rem;
}
:deep([data-dashboard-columns="1"]) .hero {
  min-block-size: 14rem;
}
:deep([data-dashboard-columns="1"]) .jobs {
  block-size: 12rem;
}
:deep([data-dashboard-columns="1"]) .detail-card {
  block-size: 17rem;
}
.core-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(5rem, 100%), 1fr));
  align-content: start;
  gap: 8px 12px;
}
.io-plot {
  height: clamp(32px, 17cqi, 72px);
  flex-shrink: 0;
}
.io-first {
  color: var(--color-accent);
}
.io-second {
  color: #a78bfa;
}
.storage {
  justify-content: flex-start;
  padding-block: 10px;
  gap: 5px;
}
:deep([data-dashboard-columns="1"]) .storage {
  min-block-size: 0;
}
.volume-footer {
  font-size: 11px;
  margin-top: auto;
}
.memory-card {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) 2rem;
  gap: 4px;
}
.memory-body {
  display: grid;
  grid-template-columns: minmax(0, auto) minmax(0, 1fr);
  align-items: end;
  gap: 10px;
}
.memory-body .plot {
  align-self: stretch;
  height: 100%;
}
.memory-card strong {
  font-size: clamp(24px, 11cqi, 34px);
}
.memory-status {
  align-self: start;
  overflow: auto;
  max-height: 2rem;
  font-size: 12px;
  line-height: 1.25;
}
.volume-list,
.volume-list li {
  display: grid;
  align-content: start;
  min-width: 0;
}
.volume-list {
  gap: 5px 14px;
}
.volume-list li {
  gap: 3px;
  padding-block: 3px;
  border-top: 1px solid var(--color-line);
}
.volume-list li:first-child {
  border-top-color: transparent;
}
@container (width >= 560px) {
  .volume-list--multi {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .volume-list--multi li:nth-child(2) {
    border-top-color: transparent;
  }
}
.volume-heading,
.volume-amounts {
  display: flex;
  justify-content: space-between;
  gap: 4px;
}
.volume-heading {
  font-size: 13px;
}
.volume-heading b {
  min-width: 0;
}
.volume-heading span {
  flex-shrink: 0;
}
.volume-list .meter {
  height: 6px;
}
.volume-amounts {
  flex-wrap: wrap;
}
.volume-amounts small {
  white-space: nowrap;
  font-size: 11px;
}
header,
footer {
  display: flex;
  align-items: center;
  gap: clamp(4px, 2.7cqi, 10px);
  font-size: clamp(13px, 5.1cqi, 16px);
  font-weight: 600;
}
.hero header {
  flex-wrap: wrap;
}
.policy header {
  flex-wrap: wrap;
  row-gap: 2px;
}
footer {
  justify-content: space-between;
}
small,
header span {
  font-weight: 400;
  font-size: clamp(12px, 4.2cqi, 14px);
  color: var(--color-ink-soft);
}
strong {
  font-size: clamp(23px, 22cqi, 44px);
  line-height: 1.1;
  letter-spacing: -0.04em;
}
.hero strong {
  font-size: clamp(30px, 16cqi, 66px);
}
.plot {
  width: 100%;
  min-height: 24px;
  height: 0;
  background: repeating-linear-gradient(to bottom, var(--color-line) 0 1px, transparent 1px 25%);
}
path {
  fill: none;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}
.meter {
  background: var(--color-line);
  height: clamp(5px, 2.3cqi, 9px);
  flex-shrink: 0;
  border-radius: 8px;
  overflow: hidden;
}
.meter i {
  display: block;
  background: #21b997;
  height: 100%;
}
</style>
