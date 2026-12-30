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
const series = computed(() => [
  {
    name: "CPU",
    icon: Cpu,
    value: data.value?.cpu,
    detail: data.value ? data.value.cores + " 个逻辑处理器" : "",
    path: curve((s) => s.cpu),
    tone: "var(--color-accent)",
  },
  {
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
  <AppWorkspace label="资源监控">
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
    <div class="mx-auto max-w-6xl p-3 text-ink">
      <p v-if="error" role="alert" class="mb-2 text-xs text-ink-soft">{{ error }}</p>
      <div class="dashboard">
        <article class="wide hero">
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
            class="plot min-h-16 flex-1"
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
        <article class="wide">
          <header>
            显存
            <span class="ml-auto">{{
              gpu ? gb(gpu.memory - gpu.free) + " / " + gb(gpu.memory) + " GiB" : "—"
            }}</span>
          </header>
          <div class="meter">
            <i :style="{ width: gpu ? (1 - gpu.free / gpu.memory) * 100 + '%' : '0%' }"></i>
          </div>
          <small
            >{{ gpu ? "剩余 " + gb(gpu.free) + " GiB" : "暂无读数" }} · 预留目标
            {{ gb(active ? performanceModes[active.mode].vram : policy.vram) }} GiB</small
          >
        </article>
        <article v-for="card in series" :key="card.name" class="tall">
          <header><component :is="card.icon" :size="16" />{{ card.name }}</header>
          <strong>{{ pct(card.value) }}</strong>
          <svg
            viewBox="0 0 295 104"
            preserveAspectRatio="none"
            class="plot min-h-12 flex-1"
            aria-hidden="true"
          >
            <path :d="card.path" :stroke="card.tone" />
          </svg>
          <small>{{ card.detail }}</small>
        </article>
        <article class="wide tall">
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
        <article class="wide tall">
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
      </div>
    </div>
  </AppWorkspace>
</template>
<style scoped>
.dashboard {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: 112px;
}
article {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 9px;
  min-width: 0;
  border-radius: 14px;
  background: var(--color-paper);
  border: 1px solid var(--color-line);
  padding: 14px;
  font-variant-numeric: tabular-nums;
}
.wide {
  grid-column: span 2;
}
.hero {
  grid-row: span 3;
}
.tall {
  grid-row: span 2;
}
header,
footer {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
}
footer {
  justify-content: space-between;
}
small,
header span {
  font-weight: 400;
  font-size: 12px;
  color: var(--color-ink-soft);
}
strong {
  font-size: clamp(24px, 4cqi, 38px);
  line-height: 1.15;
  letter-spacing: -0.04em;
}
.hero strong {
  font-size: 44px;
}
.plot {
  width: 100%;
  background: repeating-linear-gradient(to bottom, var(--color-line) 0 1px, transparent 1px 25%);
}
path {
  fill: none;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}
.meter {
  background: var(--color-line);
  height: 7px;
  border-radius: 8px;
  overflow: hidden;
}
.meter i {
  display: block;
  background: #21b997;
  height: 100%;
}
@container app (width < 680px) {
  .dashboard {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .hero {
    grid-row: span 2;
  }
}
@container app (width < 360px) {
  .dashboard {
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: 124px;
  }
  .wide {
    grid-column: span 1;
  }
}
</style>
