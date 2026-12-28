import type { OnlineReading } from "@shared/online";
import { createSharedComposable, useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { onMounted, ref, shallowRef, watch } from "vue";
import { client } from "@/api";

export const useOnlineMonitor = createSharedComposable(() => {
  const online = shallowRef<OnlineReading[]>([]);
  const loading = ref(false);
  const issue = ref("");
  const visibility = useDocumentVisibility();
  async function refresh() {
    if (loading.value || visibility.value !== "visible") return;
    loading.value = true;
    try {
      online.value = (
        await client.get<OnlineReading[]>("/online/status", {
          headers: { "x-ranxin-monitor": "1" },
          timeout: 12_000,
        })
      ).data;
      issue.value = "";
    } catch {
      issue.value = "无法读取探测结果";
    } finally {
      loading.value = false;
    }
  }
  watch(visibility, refresh);
  useIntervalFn(refresh, 75_000);
  return { online, loading, issue, refresh };
});

export function useOnlineDisplay() {
  const monitor = useOnlineMonitor();
  onMounted(() => {
    if (!monitor.online.value.length) void monitor.refresh();
  });
  return monitor;
}
