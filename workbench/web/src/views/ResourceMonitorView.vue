<script setup lang="ts">
import {
  Activity,
  ArrowUpRight,
  Cpu,
  Layers,
  MemoryStick,
  Monitor,
  Pause,
  Play,
} from "@lucide/vue";
import { type PerformanceMode, performanceModes, type ResourceReport } from "@shared/local-models";
import { modelModeKey } from "@shared/preferences";
import { useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { computed, onUnmounted, ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import DashboardGrid from "@/components/desktop/DashboardGrid.vue";
import type { DashboardCard } from "@/components/desktop/dashboardGrid";
import { useWindowCommands } from "@/composables/useWindowCommands";
import { usePreference } from "@/lib/desktopPreferences";

const mode = usePreference<PerformanceMode>(modelModeKey, "balanced");
const requestWindow = useWindowCommands();
const visibility = useDocumentVisibility();
const history = ref<ResourceReport[]>([]);
const data = computed(() => history.value.at(-1));
const gpu = computed(() => data.value?.gpu);
const active = computed(() => data.value?.active);
const modes = Object.keys(performanceModes) as PerformanceMode[];
const policy = computed(() => performanceModes[mode.value]);
const error = ref("");
const paused = ref(false);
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
    const value: ResourceReport = await res.json();
    if (!value.at || !value.waiting) throw Error();
    if (!paused.value && value.at !== data.value?.at)
      history.value = [...history.value.slice(-59), value];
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
const pct = (v: number | null | undefined) => (v == null ? "—" : v + "%");
const ramLoad = (v: ResourceReport) => Math.round((1 - v.free / v.ram) * 100);
function curve(get: (s: ResourceReport) => number | null | undefined) {
  return history.value
    .map((s, i) => {
      const v = get(s),
        previous = history.value[i - 1];
      if (v == null) return "";
      const x = history.value.length === 1 ? 293 : 2 + (i * 291) / (history.value.length - 1);
      const y = 102 - v;
      return !previous || get(previous) == null ? `M${x - 2} ${y}h2` : `L${x} ${y}`;
    })
    .join(" ");
}
const cards = [
  { key: "gpu", size: "2x3" },
  { key: "video", size: "2x1" },
  { key: "cpu", size: "1x2" },
  { key: "ram", size: "1x2" },
  { key: "jobs", size: "2x2" },
  { key: "policy", size: "2x2" },
] as const satisfies readonly DashboardCard[];
const series = computed(() => [
  {
    key: "cpu",
    name: "CPU",
    icon: Cpu,
    value: data.value?.cpu,
    detail: data.value ? data.value.cores + " 个逻辑处理器" : "",
    path: curve((s) => s.cpu),
    tone: "var(--color-accent)",
  },
  {
    key: "ram",
    name: "系统内存",
    icon: MemoryStick,
    value: data.value ? ramLoad(data.value) : null,
    detail: data.value ? "可用 " + gb(data.value.free) + " / " + gb(data.value.ram) + " GiB" : "",
    path: curve(ramLoad),
    tone: "#a78bfa",
  },
]);
</script>
<template>
  <AppWorkspace label="资源监控" :scroll="false">
    <template #toolbar>
      <div class="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-xs text-ink-soft">
        <Activity :size="16" class="text-accent" />
        <span>{{
          paused ? "已暂停" : error ? "连接中断" : data ? "实时采样 · 1 秒" : "正在采样"
        }}</span>
        <span class="tabular-nums">{{ data ? new Date(data.at).toLocaleTimeString() : "" }}</span>
        <AppButton class="ml-auto" size="sm" variant="ghost" @click="toggle"
          ><component :is="paused ? Play : Pause" :size="14" />{{
            paused ? "继续" : "暂停"
          }}</AppButton
        >
        <AppButton
          size="sm"
          variant="ghost"
          @click="requestWindow({ type: 'open', target: { path: '/local-models' } })"
          >本地模型<ArrowUpRight :size="14" /></AppButton
        >
      </div>
    </template>
    <div class="monitor text-ink">
      <p v-if="error" role="alert" class="mx-3 mt-2 text-xs text-ink-soft">{{ error }}</p>
      <DashboardGrid
        class="dashboard"
        :cards="cards"
        :min-column-width="145"
        :max-columns="6"
        :gap="10"
        fill
      >
        <template #gpu>
          <article class="hero">
            <header>
              <Monitor :size="16" />GPU 利用率<span class="ml-auto truncate">{{
                gpu?.name ?? "等待 NVIDIA 数据"
              }}</span>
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
              <path :d="curve((s) => s.gpu?.load)" stroke="#21b997" />
            </svg>
            <p v-else class="my-auto text-xs text-ink-soft">
              暂无显卡数据。请检查 NVIDIA 驱动与 nvidia-smi。
            </p>
            <footer>
              <span>{{ gpu?.power == null ? "—" : Math.round(gpu.power) + " W" }}</span
              ><span>{{ gpu?.temperature == null ? "—" : gpu.temperature + " °C" }}</span
              ><small>整卡读数</small>
            </footer>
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
              class="plot memory-trend flex-1"
              aria-label="显存占用趋势"
              role="img"
            >
              <path
                :d="curve((s) => (s.gpu ? (1 - s.gpu.free / s.gpu.memory) * 100 : null))"
                stroke="#21b997"
              />
            </svg>
            <div class="meter">
              <i :style="{ width: gpu ? (1 - gpu.free / gpu.memory) * 100 + '%' : '0%' }"></i>
            </div>
            <small
              >{{ gpu ? "剩余 " + gb(gpu.free) + " GiB" : "暂无读数" }} · 预留目标
              {{ gb(active ? performanceModes[active.mode].vram : policy.vram) }} GiB</small
            >
          </article>
        </template>
        <template v-for="card in series" :key="card.key" #[card.key]>
          <article class="host-metric">
            <header><component :is="card.icon" :size="16" />{{ card.name }}</header>
            <strong>{{ pct(card.value) }}</strong>
            <svg
              viewBox="0 0 295 104"
              preserveAspectRatio="none"
              class="plot flex-1"
              aria-hidden="true"
            >
              <path :d="card.path" :stroke="card.tone" />
            </svg>
            <small>{{ card.detail }}</small>
          </article>
        </template>
        <template #jobs>
          <article class="jobs">
            <header>
              <Layers :size="16" />模型任务<span class="ml-auto"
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
              <small>MOSS 采样时间占比目标 {{ policy.duty }}%，瞬时 GPU 利用率仍可达 100%。</small>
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
  --pad: clamp(10px, 1.9cqmin, 24px);
  flex: 1 0 0;
  padding: clamp(8px, 1.45cqmin, 20px);
}
.video {
  container-type: size;
}
.memory-trend {
  display: none;
}
@container (height >= 112px) {
  .memory-trend {
    display: block;
  }
}
.policy {
  justify-content: flex-start;
  gap: clamp(6px, 1.9cqmin, 24px);
}
.policy > div:last-child {
  font-size: clamp(12px, 1.6cqmin, 16px);
  line-height: 1.6;
}
article {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  min-height: 0;
  gap: clamp(5px, 1cqmin, 14px);
  padding: var(--pad);
  border-radius: clamp(10px, 1.8cqmin, 18px);
  background: var(--color-paper);
  border: 1px solid var(--color-line);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
:deep([data-dashboard-columns="1"]) article {
  min-block-size: 9rem;
}
:deep([data-dashboard-columns="1"]) .hero {
  min-block-size: 14rem;
}
header,
footer {
  display: flex;
  align-items: center;
  gap: clamp(4px, 1cqi, 12px);
  font-size: clamp(13px, 1.8cqmin, 17px);
  font-weight: 600;
}
.hero header {
  flex-wrap: wrap;
}
@container monitor (width < 410px) {
  .hero header span {
    max-width: 58%;
  }
  .hero header {
    gap: 4px;
  }
}
footer {
  justify-content: space-between;
}
small,
header span {
  font-weight: 400;
  font-size: clamp(12px, 1.45cqmin, 15px);
  color: var(--color-ink-soft);
}
strong {
  font-size: clamp(23px, 4.8cqmin, 52px);
  line-height: 1.1;
  letter-spacing: -0.04em;
}
.hero strong {
  font-size: clamp(30px, 7cqmin, 76px);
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
  height: clamp(6px, 1cqmin, 12px);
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
