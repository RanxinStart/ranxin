import type {
  AutomationCapabilities,
  AutomationLogEvent,
  AutomationRun,
  AutomationScript,
  AutomationTarget,
} from "@shared/automation";
import { redactText, secretVariants } from "@shared/automation";
import { useIntervalFn } from "@vueuse/core";
import { isAxiosError } from "axios";
import { computed, inject, onScopeDispose, type Ref, ref, watch } from "vue";
import { errorMessage } from "@/api";
import {
  fetchAutomationRunApi,
  fetchAutomationState,
  saveAutomationEnvironment,
  startAutomationRunApi,
  stopAutomationRunApi,
} from "@/apiAutomation";
import { lastEventSeq, mergeLogEvents } from "@/lib/automation";

export function useAutomation() {
  const windowVisible = inject<Ref<boolean>>("v5WindowVisible", ref(true));
  const repositoryRoot = ref("");
  const scripts = ref<AutomationScript[]>([]);
  const targets = ref<AutomationTarget[]>([]);
  const runs = ref<AutomationRun[]>([]);
  const savedSecrets = ref<Record<string, string[]>>({});

  const capabilities = ref<AutomationCapabilities>({ powershell: false, bash: false, ssh: false });
  const maxConcurrent = ref(8);
  const loading = ref(false);
  const submitting = ref(false);
  const stoppingRunId = ref("");

  const error = ref("");
  const startError = ref("");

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
    else runs.value.unshift(run);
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

  async function startRun(
    script: AutomationScript,
    values: Record<string, string>,
    remember: boolean,
  ) {
    if (
      submitting.value ||
      runs.value.some((run) => run.scriptId === script.id && run.state === "running")
    )
      return null;
    submitting.value = true;
    startError.value = "";
    try {
      const run = await startAutomationRunApi(script.id, script.revision, values, true, remember);
      // 旧的刷新请求不能覆盖刚创建的运行记录。
      ++refreshGeneration;
      loading.value = false;
      upsertRun(run);
      await openRun(run.id);
      void refresh(true);
      return run.id;
    } catch (reason) {
      const secrets = script.params
        .filter((param) => param.secret)
        .map((param) => values[param.name] ?? "")
        .filter(Boolean);
      startError.value =
        isAxiosError(reason) && !reason.response
          ? "未确认是否已启动，请先刷新并核对运行记录，不要直接重试。"
          : redactText(errorMessage(reason), secretVariants(secrets));
      return null;
    } finally {
      submitting.value = false;
    }
  }

  async function stopRun(runId: string) {
    if (stoppingRunId.value || viewedRun.value?.id !== runId || viewedRun.value.state !== "running")
      return;
    stoppingRunId.value = runId;
    startError.value = "";
    try {
      const run = await stopAutomationRunApi(runId);
      ++refreshGeneration;
      // A completion SSE may arrive before the stop response; do not resurrect a completed run.
      const current = runs.value.find((item) => item.id === runId);
      if (current?.state === "running" || run.state !== "running") upsertRun(run);
      await syncRun(runId);
      void refresh(true);
    } catch (reason) {
      startError.value =
        isAxiosError(reason) && !reason.response
          ? "未确认停止请求，请刷新记录核对当前状态。"
          : errorMessage(reason);
    } finally {
      stoppingRunId.value = "";
    }
  }

  async function saveEnvironment(script: AutomationScript, values: Record<string, string>) {
    if (submitting.value) return false;
    submitting.value = true;
    startError.value = "";
    try {
      const names = await saveAutomationEnvironment(script.id, script.revision, values);
      ++refreshGeneration;
      savedSecrets.value = { ...savedSecrets.value, [script.id]: names };
      return true;
    } catch {
      startError.value = "加密环境保存失败，请核对版本、运行服务及存储权限。";
      return false;
    } finally {
      submitting.value = false;
      void refresh(true);
    }
  }

  function openScript(scriptId: string) {
    startError.value = "";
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
      savedSecrets.value = state.savedSecrets ?? {};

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
    submitting,

    error,
    startError,
    selectedScriptId,
    selectedRunId,
    selectedScript,
    activeRunCount,

    logEvents,
    viewedRun,
    loadingRun,
    streamConnected,

    refresh,
    startRun,
    stopRun,
    stoppingRunId,
    savedSecrets,
    saveEnvironment,
    openScript,
    openRun,

    closeStream,
  };
}
