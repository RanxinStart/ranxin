<script setup lang="ts">
import { ArrowDown, ArrowLeft, ArrowUp, LocateFixed } from "@lucide/vue";
import type { InsightSource, Location } from "@shared/insights";
import { computed, nextTick, ref, watch } from "vue";
import { fetchInsightSource } from "@/apiMap";

const props = defineProps<{ where: Location }>();
const emit = defineEmits<{ close: [] }>();
const data = ref<InsightSource>();
const error = ref("");
const jump = ref(1);
const line = ref(1);
const code = ref<HTMLElement>();
const end = computed(() => (data.value?.start ?? 1) + (data.value?.lines.length ?? 0) - 1);
function go(n: number) {
  if (!data.value || !Number.isFinite(n)) return;
  line.value = Math.max(1, Math.min(data.value.total, Math.floor(n)));
  jump.value = line.value;
}
watch(
  () => props.where,
  (where) => {
    line.value = Math.max(1, where.line);
    jump.value = line.value;
  },
  { immediate: true },
);
watch(
  [() => props.where.path, line],
  async ([path, n], _, onCleanup) => {
    const abort = new AbortController();
    onCleanup(() => abort.abort());
    error.value = "";
    data.value = undefined;
    try {
      const result = await fetchInsightSource({ path, line: n }, abort.signal);
      if (abort.signal.aborted) return;
      data.value = result;
      await nextTick();
      const highlight = code.value?.querySelector<HTMLElement>("[aria-current]");
      if (highlight && code.value)
        code.value.scrollTop = highlight.offsetTop - code.value.clientHeight * 0.38;
    } catch {
      if (!abort.signal.aborted) error.value = "当前文件无法预览。请检查路径、文件大小和读取权限。";
    }
  },
  { immediate: true },
);
</script>
<template>
  <section class="flex h-full min-h-0 flex-col bg-surface">
    <div class="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
      <button type="button" class="btn-quiet" @click="emit('close')">
        <ArrowLeft :size="15" />返回
      </button>
      <strong class="font-mono text-sm break-all">{{ where.path }}</strong>
      <span class="ml-auto text-xs text-ink-soft">只读 · 工作区文件</span>
      <RouterLink class="text-xs text-accent" :to="{ path: '/git', query: { history: where.path } }"
        >Git 文件历史 ↗</RouterLink
      >
    </div>
    <div v-if="error" class="m-auto text-ochre">{{ error }}</div>
    <template v-else-if="data">
      <div
        class="flex flex-wrap items-center gap-2 border-b border-line bg-paper px-5 py-2 text-xs"
      >
        <label
          >转到行
          <input
            v-model.number="jump"
            @keydown.enter.prevent="go(jump)"
            class="ml-2 w-20 rounded border border-line bg-surface px-2 py-1"
            type="number"
            min="1"
            :max="data.total"
            required
          ></label
        >
        <button class="btn-quiet" type="button" @click="go(jump)" title="跳转">
          <LocateFixed :size="14" />
        </button>
        <button
          class="btn-quiet ml-auto disabled:opacity-40"
          type="button"
          :disabled="data.start <= 1"
          @click="go(data.start - 1)"
        >
          <ArrowUp :size="14" />上段
        </button>
        <span class="font-mono text-ink-soft">{{ data.start }} – {{ end }} / {{ data.total }}</span>
        <button
          class="btn-quiet disabled:opacity-40"
          type="button"
          :disabled="end >= data.total"
          @click="go(end + 1)"
        >
          下段<ArrowDown :size="14" />
        </button>
      </div>
      <div ref="code" class="relative flex-1 overflow-auto py-4 font-mono text-[13px] leading-6">
        <div
          v-for="(text, i) in data.lines"
          :key="i + data.start"
          class="flex w-max min-w-full pr-8 hover:bg-paper"
          :aria-current="i + data.start === line ? 'location' : undefined"
          :class="{ 'bg-accent-soft text-accent': i + data.start === line }"
        >
          <span
            class="sticky left-0 mr-5 w-20 shrink-0 border-r border-line bg-surface pr-3 text-right text-ink-soft select-none"
            >{{
              i + data.start
            }}</span
          >
          <code class="whitespace-pre">{{ text }}</code>
        </div>
      </div>
    </template>
    <p v-else class="m-auto text-ink-soft">正在读取源码…</p>
  </section>
</template>
