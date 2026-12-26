import type {
  AutomationCapabilities,
  AutomationLogEvent,
  AutomationRun,
  AutomationScript,
  AutomationTarget,
} from "@shared/automation";
import { useIntervalFn } from "@vueuse/core";
import { computed, inject, onScopeDispose, type Ref, ref, watch } from "vue";
import { errorMessage } from "@/api";
import { fetchAutomationRunApi, fetchAutomationState } from "@/apiAutomation";
import { lastEventSeq, mergeLogEvents } from "@/lib/automation";

export function useAutomation() {
  const windowVisible = inject<Ref<boolean>>("v5WindowVisible", ref(true));
  const repositoryRoot = ref("");
  const scripts = ref<AutomationScript[]>([]);
  const targets = ref<AutomationTarget[]>([]);
  const runs = ref<AutomationRun[]>([]);

  const capabilities = ref<AutomationCapabilities>({ powershell: false, bash: false, ssh: false });
  const maxConcurrent = ref(8);
  const loading = ref(false);

  const error = ref("");

  const selectedScriptId = ref("");
  const selectedRunId = ref("");

  const logEvents = ref<AutomationLogEvent[]>([]);
  const viewedRun = ref<AutomationRun | null>(null);
  const loadingRun = ref(false);
  const streamConnected = ref(false);

  const selectedScript = computed(
    () => scripts.value.find((item) => item.id === selectedScriptId.value) ?? null,
  );
  const activeRunCount = computed(() => runs.value.filter((run) => run.state === "running").length);

  let refreshGeneration = 0;
  let runGeneration = 0;
  let streamSource: EventSource | null = null;
  let streamRunId = "";

  function closeStream() {
    if (streamSource) {
      streamSource.close();
      streamSource = null;
    }
    streamRunId = "";
    streamConnected.value = false;
  }

  function upsertRun(run: AutomationRun) {
    const index = runs.value.findIndex((item) => item.id === run.id);
    if (index >= 0) runs.value[index] = run;
    if (viewedRun.value?.id === run.id) viewedRun.value = run;
  }

  function openStream(runId: string) {
    if (streamSource && streamRunId === runId) return;
    closeStream();
    const after = lastEventSeq(logEvents.value);
    const source = new EventSource(
      `/api/automation/runs/${encodeURIComponent(runId)}/events?after=${after}`,
    );
    streamSource = source;
    streamRunId = runId;

    source.onopen = () => {
      if (streamSource === source) streamConnected.value = true;
    };
    source.addEventListener("logs", (event) => {
      if (streamSource !== source) return;
      try {
        const parsed = JSON.parse((event as MessageEvent).data) as {
          events?: AutomationLogEvent[];
        };
        if (Array.isArray(parsed.events)) {
          logEvents.value = mergeLogEvents(logEvents.value, parsed.events);
        }
      } catch {
        // 忽略单帧解析异常，后续快照同步兜底
      }
    });
    source.addEventListener("run", (event) => {
      if (streamSource !== source) return;
      try {
        const parsed = JSON.parse((event as MessageEvent).data) as { run?: AutomationRun };
        if (parsed.run) upsertRun(parsed.run);
      } catch {
        // 状态事件失败由 done 或轮询补齐
      }
    });
    source.addEventListener("done", () => {
      if (streamSource !== source) return;
      closeStream();
      void syncRun(runId);
    });
    source.onerror = () => {
      if (streamSource === source) streamConnected.value = false;
    };
  }

  async function syncRun(runId: string) {
    if (selectedRunId.value !== runId) return;
    try {
      const snapshot = await fetchAutomationRunApi(runId);
      if (selectedRunId.value !== runId) return;
      logEvents.value = mergeLogEvents(logEvents.value, snapshot.events);
      upsertRun(snapshot.run);
      if (snapshot.run.state !== "running" && streamRunId === runId) closeStream();
      else if (snapshot.run.state === "running" && !streamSource) openStream(runId);
    } catch {
      // 轮询容错，保留已有终端内容
    }
  }

  async function openRun(runId: string) {
    if (selectedRunId.value !== runId) {
      viewedRun.value = null;
      logEvents.value = [];
    }
    selectedRunId.value = runId;
    const generation = ++runGeneration;
    loadingRun.value = true;
    closeStream();
    try {
      const snapshot = await fetchAutomationRunApi(runId);
      if (generation !== runGeneration || selectedRunId.value !== runId) return;
      if (scripts.value.some((s) => s.id === snapshot.run.scriptId))
        selectedScriptId.value = snapshot.run.scriptId;
      viewedRun.value = snapshot.run;
      logEvents.value = mergeLogEvents([], snapshot.events);
      upsertRun(snapshot.run);
      if (snapshot.run.state === "running") openStream(runId);
    } catch (reason) {
      if (generation === runGeneration) error.value = errorMessage(reason);
    } finally {
      if (generation === runGeneration) loadingRun.value = false;
    }
  }

  function openScript(scriptId: string) {
    selectedScriptId.value = scriptId;
    const run = runs.value.find((item) => item.scriptId === scriptId);
    if (run) {
      void openRun(run.id);
      return;
    }
    ++runGeneration;
    closeStream();
    selectedRunId.value = "";
    viewedRun.value = null;
    logEvents.value = [];
    loadingRun.value = false;
  }
  async function refresh(silent = false) {
    const generation = ++refreshGeneration;
    if (!silent) loading.value = true;
    try {
      const state = await fetchAutomationState();
      if (generation !== refreshGeneration) return;
      repositoryRoot.value = state.repositoryRoot;
      const previousLatest = runs.value.find((run) => run.scriptId === selectedScriptId.value)?.id;
      scripts.value = state.scripts;
      targets.value = state.targets;
      runs.value = state.runs;

      capabilities.value = state.capabilities;
      maxConcurrent.value = state.maxConcurrent;
      error.value = "";
      if (
        !selectedScriptId.value ||
        !state.scripts.some((item) => item.id === selectedScriptId.value)
      ) {
        if (state.scripts[0]) {
          openScript(state.scripts[0].id);
        } else {
          selectedScriptId.value = "";
        }
      }
      // 跟随当前脚本的最新运行，保留用户正在回看的旧记录。
      const latest = state.runs.find((run) => run.scriptId === selectedScriptId.value);
      if (
        latest &&
        latest.id !== selectedRunId.value &&
        (!selectedRunId.value || selectedRunId.value === previousLatest)
      )
        void openRun(latest.id);
      if (viewedRun.value && state.runs.some((run) => run.id === viewedRun.value?.id)) {
        const fresh = state.runs.find((run) => run.id === viewedRun.value?.id);
        if (fresh && fresh.state !== "running" && viewedRun.value.state === "running")
          void syncRun(fresh.id);
        else if (fresh) viewedRun.value = fresh;
      }
    } catch (reason) {
      if (!silent) error.value = errorMessage(reason);
    } finally {
      if (!silent && generation === refreshGeneration) loading.value = false;
    }
  }

  watch(windowVisible, (visible) => {
    if (visible) {
      void refresh(true);
      if (selectedRunId.value) void syncRun(selectedRunId.value);
    }
  });

  useIntervalFn(() => {
    if (document.hidden || !windowVisible.value) return;
    void refresh(true);
  }, 6000);

  useIntervalFn(() => {
    const run = viewedRun.value;
    if (run?.state !== "running" || streamConnected.value || !windowVisible.value) return;
    void syncRun(run.id);
  }, 3000);

  onScopeDispose(() => {
    ++refreshGeneration;
    ++runGeneration;
    selectedRunId.value = "";
    closeStream();
  });

  return {
    repositoryRoot,
    scripts,
    targets,
    runs,
    capabilities,
    maxConcurrent,
    loading,

    error,
    selectedScriptId,
    selectedRunId,
    selectedScript,
    activeRunCount,

    logEvents,
    viewedRun,
    loadingRun,
    streamConnected,

    refresh,
    openScript,
    openRun,

    closeStream,
  };
}
