import type { Insights } from "@shared/insights";
import { useIntervalFn } from "@vueuse/core";
import { computed, inject, markRaw, onScopeDispose, type Ref, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { fetchMap } from "@/api";
import { fetchInsights, fetchMapHistory } from "@/apiMap";
import { changedFiles, fallback } from "@/lib/mapModel";
import type { ProjectMap } from "@/types/map";

export function useMapData() {
  const route = useRoute();
  const base = computed(() => String(route.query.base ?? ""));
  const head = computed(() => String(route.query.head ?? ""));
  const registry = ref<ProjectMap>();
  const scanned = ref<Insights>();
  const busy = ref(false);
  const history = ref<{ path: string; oldPath?: string }[]>();
  const failures = ref<string[]>([]);
  let controller: AbortController | undefined;
  async function refresh() {
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    busy.value = true;
    const [catalog, analysis, diff] = await Promise.allSettled([
      fetchMap(),
      fetchInsights(signal),
      base.value || head.value
        ? fetchMapHistory(base.value, head.value, signal)
        : Promise.resolve(undefined),
    ]);
    if (signal.aborted) return;
    const messages: string[] = [];
    if (catalog.status === "fulfilled") registry.value = markRaw(catalog.value);
    else messages.push("项目登记表不可用。");
    if (analysis.status === "fulfilled") scanned.value = markRaw(analysis.value);
    else messages.push(scanned.value ? "扫描失败，保留上次分析。" : "深度扫描暂不可用。");
    if (diff.status === "fulfilled") history.value = diff.value;
    else {
      history.value = [];
      messages.push("无法获取所选版本的差异，暂不标记变更。");
    }
    failures.value = messages;
    busy.value = false;
  }
  watch(
    [base, head],
    () => {
      history.value = [];
      void refresh();
    },
    { immediate: true },
  );
  const windowActive = inject<Ref<boolean>>("v5WindowActive", ref(true));
  useIntervalFn(() => {
    if (windowActive.value && !document.hidden && !busy.value) void refresh();
  }, 60000);
  onScopeDispose(() => controller?.abort());
  const data = computed(
    () => scanned.value ?? (registry.value ? fallback(registry.value) : undefined),
  );
  const changes = computed(() => changedFiles(registry.value, history.value));
  return { base, head, changes, busy, registry, data, failures, refresh };
}
