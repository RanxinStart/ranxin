<script setup lang="ts">
import { ArrowLeft, CircleAlert, Info, Search, ShieldCheck, TriangleAlert } from "@lucide/vue";
import type { Finding, Insights, Location } from "@shared/insights";
import { computed, ref, watch } from "vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";

import { confidenceNames } from "@/lib/mapModel";

const details = ref<HTMLElement>();
const showDetail = ref(false);
function choose(finding: Finding) {
  selected.value = finding;
  showDetail.value = true;
  if (details.value) details.value.scrollTop = 0;
}
const props = defineProps<{ data: Insights; project: string }>();
const emit = defineEmits<{ source: [where: Location] }>();
const severity = ref(""),
  confidence = ref(""),
  query = ref("");
const selected = ref<Finding>();
const titles = { error: "错误", warning: "警告", info: "提示" };
const icons = { error: CircleAlert, warning: TriangleAlert, info: Info };
const tones = {
  error: "text-red-700 dark:text-red-300",
  warning: "text-ochre",
  info: "text-accent",
};
const grades = ["error", "warning", "info"] as const;
const scoped = computed(() =>
  props.data.findings.filter((n) => !props.project || n.project === props.project),
);
const stats = computed(() =>
  grades.map((level) => ({
    level,
    count: scoped.value.filter((n) => n.severity === level).length,
  })),
);
const matches = computed(() =>
  scoped.value
    .filter(
      (n) =>
        (!severity.value || n.severity === severity.value) &&
        (!confidence.value || n.confidence === confidence.value) &&
        [n.title, n.detail, n.project, n.path, n.rule]
          .join(" ")
          .toLowerCase()
          .includes(query.value.trim().toLowerCase()),
    )
    .sort((a, b) => grades.indexOf(a.severity) - grades.indexOf(b.severity)),
);
const current = computed(
  () =>
    matches.value.find(
      (n) =>
        n.project === selected.value?.project &&
        n.title === selected.value.title &&
        n.rule === selected.value.rule &&
        n.detail === selected.value.detail &&
        n.path === selected.value.path &&
        n.line === selected.value.line,
    ) ?? matches.value[0],
);
const hotspots = computed(() =>
  props.data.projects
    .filter((p) => !props.project || p.dir === props.project)
    .flatMap((p) => p.hotspots)
    .sort((a, b) => b.complexity - a.complexity)
    .slice(0, 15),
);
watch(
  () => props.project,
  () => {
    showDetail.value = false;
    selected.value = undefined;
    query.value = "";
    severity.value = "";
    confidence.value = "";
  },
);
</script>
<template>
  <div class="flex min-h-0 min-w-0 flex-1">
    <section
      aria-label="诊断列表"
      class="min-h-0 min-w-0 flex-1 flex-col bg-surface @min-[720px]/app:flex"
      :class="showDetail ? 'hidden' : 'flex'"
    >
      <header class="shrink-0 space-y-1.5 border-b border-line p-2">
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            :aria-pressed="query === 'Archify'"
            class="rounded-md px-2 py-1 text-accent hover:bg-accent-soft"
            :class="{ 'bg-accent-soft': query === 'Archify' }"
            @click="
              query = query === 'Archify' ? '' : 'Archify';
              severity = '';
              confidence = '';
            "
          >
            {{ query === "Archify" ? "显示全部" : "只看 Archify" }} ·
            {{ scoped.filter((n) => n.title.startsWith("Archify")).length }}
          </button>
          <RouterLink
            class="text-accent"
            :to="{ path: '/jobs', query: { project: project || 'workbench' } }"
            >运行分析 ↗</RouterLink
          >
          <button
            type="button"
            class="rounded-md px-1 py-1 text-accent hover:bg-accent-soft @min-[720px]/app:hidden"
            @click="showDetail = true"
          >
            详情与扫描范围 ›
          </button>
          <span class="ml-auto text-ink-soft">{{ matches.length }} 项</span>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <button
            v-for="s in stats"
            :key="s.level"
            type="button"
            :aria-pressed="s.level === severity"
            :class="[
              tones[s.level],
              s.level === severity ? 'border-accent bg-accent-soft' : 'border-transparent',
            ]"
            class="flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs hover:bg-paper"
            @click="severity = severity === s.level ? '' : s.level"
          >
            <component :is="icons[s.level]" :size="15" />{{ titles[s.level] }}
            <b class="font-mono">{{ s.count }}</b>
          </button>
        </div>
        <div class="flex items-center gap-1.5">
          <div
            class="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-paper px-2"
          >
            <Search :size="15" />
            <input
              v-model="query"
              aria-label="搜索诊断"
              class="min-w-0 flex-1 bg-transparent py-1 text-[13px]"
              type="search"
              placeholder="搜索问题、文件或规则"
            >
          </div>
          <SearchSelect
            v-model="confidence"
            size="compact"
            aria-label="证据强度"
            :options="[
              { value: '', label: '全部证据' },
              ...Object.entries(confidenceNames).map(([value, label]) => ({ value, label })),
            ]"
          />
        </div>
      </header>
      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
        <p v-if="!matches.length" class="p-4 text-sm text-ink-soft">
          当前范围没有匹配的诊断项，请结合扫描限制判断。
        </p>
        <button
          v-for="(n, i) in matches"
          :key="n.path + n.title + n.line + i"
          type="button"
          class="mb-0.5 flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left"
          :aria-pressed="n === current"
          :class="n === current ? 'bg-accent-soft text-accent' : 'hover:bg-paper'"
          @click="choose(n)"
        >
          <component
            :is="icons[n.severity]"
            :class="tones[n.severity]"
            class="mt-0.5 shrink-0"
            :size="16"
          />
          <span class="min-w-0 flex-1"
            ><strong class="block truncate text-[13px] font-medium" :title="n.title">{{
              n.title
            }}</strong><span class="block truncate font-mono text-xs text-ink-soft"
              >{{ n.path || n.project }} {{ n.line > 0 ? ` · L${n.line}` : "" }}</span
            ></span
          >
          <span class="shrink-0 text-xs text-ink-soft">{{ confidenceNames[n.confidence] }}</span>
        </button>
      </div>
    </section>
    <aside
      ref="details"
      aria-label="诊断详情"
      class="min-h-0 min-w-0 flex-1 space-y-4 overflow-auto overscroll-contain bg-paper px-3 pb-3 text-[13px] @min-[720px]/app:block @min-[720px]/app:w-[44%] @min-[720px]/app:flex-none @min-[720px]/app:border-l @min-[720px]/app:border-line @min-[720px]/app:p-4"
      :class="{ hidden: !showDetail }"
    >
      <div class="sticky top-0 border-b border-line bg-paper py-1.5 @min-[720px]/app:hidden">
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-md px-1 py-1 text-xs text-accent hover:bg-accent-soft"
          @click="showDetail = false"
        >
          <ArrowLeft :size="14" />
          返回诊断列表
        </button>
      </div>
      <section v-if="current" class="space-y-2 text-[13px] leading-5 wrap-anywhere">
        <p class="flex items-center gap-2 text-xs font-medium text-ink-soft">
          <ShieldCheck :size="16" />{{ current.project }} · {{ titles[current.severity] }} ·
          {{ confidenceNames[current.confidence] }}
        </p>
        <h2 class="text-base font-semibold">{{ current.title }}</h2>
        <p class="text-ink-soft">{{ current.detail }}</p>
        <h3 class="text-[13px] font-semibold">建议处理</h3>
        <p>{{ current.fix }}</p>
        <button
          v-if="current.path"
          type="button"
          class="block text-left font-mono text-xs break-all text-accent hover:underline"
          @click="emit('source', current)"
        >
          {{ current.path }}:{{ current.line }}
        </button>
        <RouterLink
          v-if="current.rule"
          :to="{ name: 'rules', params: { id: current.rule } }"
          class="inline-block text-sm text-accent hover:underline"
          >查看规则 · {{ current.rule }} ↗</RouterLink
        >
      </section>
      <section class="space-y-2 border-t border-line pt-3">
        <h3 class="text-[13px] font-semibold">扫描范围</h3>
        <p class="text-xs text-ink-soft">
          {{ data.coverage.engine }} · 全仓 {{ data.coverage.scanned }} 已扫描 /
          {{ data.coverage.skipped }} 跳过 / {{ data.coverage.cached }} 命中缓存
        </p>
        <p
          v-for="limit in data.coverage.limits"
          :key="limit"
          class="text-xs leading-5 text-ink-soft"
        >
          {{ limit }}
        </p>
      </section>
      <section v-if="hotspots.length" class="border-t border-line pt-4">
        <h3 class="text-[13px] font-semibold">复杂度热点</h3>
        <p class="mb-2 text-xs text-ink-soft">
          当前范围前 {{ hotspots.length }} 项 · 导入 / 被依赖 / 复杂度
        </p>
        <button
          v-for="h in hotspots"
          :key="h.path + h.line"
          type="button"
          class="flex w-full items-center gap-2 border-b border-line py-2 text-left font-mono text-xs hover:text-accent"
          @click="emit('source', h)"
        >
          <span class="min-w-0 flex-1 break-all">{{ h.path }}:{{ h.line }}</span
          ><span class="shrink-0"
            >{{ h.imports }}
            / {{ h.dependents }} / <b>{{ h.complexity }}</b></span
          >
        </button>
      </section>
    </aside>
  </div>
</template>
