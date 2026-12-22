import type { SkillSyncState } from "@shared/local-skills";
import { useIntervalFn } from "@vueuse/core";
import { onMounted, onScopeDispose, ref } from "vue";
import { client } from "@/api";

const headers = { "x-ranxin-action": "skill-sync" };

export function useSkillSync(onComplete: () => void) {
  const state = ref<SkillSyncState | null>(null);
  const starting = ref(false);
  const error = ref("");
  let pending = false;
  let generation = 0;
  onScopeDispose(() => {
    generation++;
  });
  async function refresh() {
    if (pending) return;
    pending = true;
    const request = generation;
    try {
      const before = state.value?.status;
      const next = (await client.get<SkillSyncState>("/local-skills/sync", { headers })).data;
      if (request !== generation) return;
      state.value = next;
      error.value = "";
      if (before === "running" && state.value.status !== "running") onComplete();
      if (state.value.status === "running") resume();
      else pause();
    } catch {
      if (request === generation && state.value?.status === "running")
        error.value = "暂时无法读取同步进度，正在重试。";
    } finally {
      pending = false;
    }
  }
  const { pause, resume } = useIntervalFn(refresh, 950, { immediate: false });
  async function start() {
    if (starting.value || state.value?.status === "running") return;
    starting.value = true;
    const request = ++generation;
    error.value = "";
    try {
      const next = (await client.post<SkillSyncState>("/local-skills/sync", {}, { headers })).data;
      if (request !== generation) return;
      state.value = next;
      if (state.value.status === "running") resume();
      else onComplete();
    } catch {
      if (request === generation)
        error.value = "未能启动同步，请确认工作台已重开且本机技能库客户端可用。";
    } finally {
      if (request === generation) starting.value = false;
    }
  }
  onMounted(refresh);
  return { state, starting, error, start };
}
