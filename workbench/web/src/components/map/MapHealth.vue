<script setup lang="ts">
import { CircleAlert, Info, Search, ShieldCheck, TriangleAlert } from "@lucide/vue";
import type { Finding, Insights, Location } from "@shared/insights";
import { computed, ref, watch } from "vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";

import { confidenceNames } from "@/lib/mapModel";

const details = ref<HTMLElement>();
function choose(finding: Finding) {
  selected.value = finding;
  if (details.value) {
    details.value.scrollTop = 0;
    if (details.value.parentElement?.clientWidth && details.value.parentElement.clientWidth < 790)
      details.value.scrollIntoView({ block: "nearest" });
  }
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
        n.title === selected.value?.title &&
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
    selected.value = undefined;
    query.value = "";
    severity.value = "";
    confidence.value = "";
  },
);
</script>
<template>
  <div
    class="grid min-h-0 flex-1 overflow-auto"
    :class="'grid-cols-[minmax(0,1fr)] grid-rows-[minmax(400px,1fr)_minmax(340px,1fr)] @min-[790px]:grid-cols-[minmax(440px,1.5fr)_minmax(340px,1fr)] @min-[790px]:grid-rows-1'"
  >
    <section class="min-h-0 overflow-auto bg-surface">
      <header class="sticky top-0 z-10 space-y-4 border-b border-line bg-surface p-5">
        <div class="flex flex-wrap items-center gap-3 text-xs">
          <button
            type="button"
            class="rounded-lg bg-accent-soft px-3 py-2 text-accent"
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
          <span class="text-ink-soft">{{ data.coverage.engine }}</span>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <button
            v-for="s in stats"
            :key="s.level"
            type="button"
            :aria-pressed="s.level === severity"
            :class="[
              tones[s.level],
              s.level === severity ? 'border-accent bg-accent-soft' : 'border-line',
            ]"
            class="flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm hover:bg-paper"
            @click="severity = severity === s.level ? '' : s.level"
          >
            <component :is="icons[s.level]" :size="15" />{{ titles[s.level] }}
            <b class="font-mono">{{ s.count }}</b>
          </button>
        </div>
        <div class="flex items-center gap-3">
          <div class="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-line px-3">
            <Search :size="15" />
            <input
              v-model="query"
              aria-label="搜索诊断"
              class="min-w-0 flex-1 bg-transparent py-2"
              type="search"
              placeholder="搜索问题、文件或规则"
            >
          </div>
          <SearchSelect
            v-model="confidence"
            aria-label="证据强度"
            :options="[
              { value: '', label: '全部证据' },
              ...Object.entries(confidenceNames).map(([value, label]) => ({ value, label })),
            ]"
          />
        </div>
      </header>
      <p v-if="!matches.length" class="p-6 text-ink-soft">
        当前范围没有匹配的诊断项，请结合扫描限制判断。
      </p>
      <button
        v-for="(n, i) in matches"
        :key="n.path + n.title + n.line + i"
        type="button"
        class="flex w-full items-start gap-3 border-b border-line px-5 py-4 text-left hover:bg-paper"
        :aria-pressed="n === current"
        :class="{ 'bg-accent-soft': n === current }"
        @click="choose(n)"
      >
        <component
          :is="icons[n.severity]"
          :class="tones[n.severity]"
          class="mt-1 shrink-0"
          :size="16"
        />
        <span class="min-w-0 flex-1"
          ><strong class="block">{{ n.title }}</strong
          ><span class="block truncate font-mono text-xs text-ink-soft"
            >{{ n.path || n.project }} {{ n.line > 0 ? ` · L${n.line}` : "" }}</span
          ></span
        >
        <span class="shrink-0 text-xs text-ink-soft">{{ confidenceNames[n.confidence] }}</span>
      </button>
    </section>
    <aside ref="details" class="min-h-0 space-y-6 overflow-auto border-l border-line p-5">
      <section v-if="current" class="space-y-3 break-words">
        <p class="flex items-center gap-2 text-xs font-medium text-ink-soft">
          <ShieldCheck :size="16" />{{ current.project }} · {{ titles[current.severity] }} ·
          {{ confidenceNames[current.confidence] }}
        </p>
        <h2 class="text-xl font-semibold">{{ current.title }}</h2>
        <p class="text-ink-soft">{{ current.detail }}</p>
        <h3 class="font-semibold">建议处理</h3>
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
      <section class="space-y-2 border-t border-line pt-4">
        <h3 class="font-semibold">扫描范围</h3>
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
        <h3 class="font-semibold">复杂度热点</h3>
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
          <span class="flex-1 break-all">{{ h.path }}:{{ h.line }}</span
          ><span>{{ h.imports }} / {{ h.dependents }} / <b>{{ h.complexity }}</b></span>
        </button>
      </section>
    </aside>
  </div>
</template>
