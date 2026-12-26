<script setup lang="ts">
import { RefreshCw } from "@lucide/vue";
import { computed, onMounted, provide, ref } from "vue";
import AutomationAction from "@/components/automation/AutomationAction.vue";
import AutomationRunPanel from "@/components/automation/AutomationRunPanel.vue";
import AutomationScriptList from "@/components/automation/AutomationScriptList.vue";
import AutomationTargetsPanel from "@/components/automation/AutomationTargetsPanel.vue";
import AutomationTerminal from "@/components/automation/AutomationTerminal.vue";
import AppButton from "@/components/base/AppButton.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import { useAutomation } from "@/composables/useAutomation";

const {
  repositoryRoot,
  scripts,
  targets,
  runs,
  capabilities,
  maxConcurrent,
  loading,
  error,
  selectedScriptId,
  selectedScript,
  selectedRunId,
  activeRunCount,
  logEvents,
  viewedRun,
  loadingRun,
  streamConnected,
  refresh,
  openScript,
  openRun,
} = useAutomation();

provide("automationRoot", repositoryRoot);
const activeTab = ref<"workbench" | "targets">("workbench");
const mobilePane = ref<"list" | "params" | "terminal">("list");
const recent = computed(() => runs.value.find((run) => run.scriptId === selectedScriptId.value));
onMounted(() => {
  void refresh();
});
function selectScript(id: string) {
  openScript(id);
  mobilePane.value = "params";
}

function selectRun(id: string) {
  void openRun(id);
  mobilePane.value = "terminal";
}

function refreshViewedRun() {
  if (selectedRunId.value) void openRun(selectedRunId.value);
}
</script>

<template>
  <AppWorkspace label="自动化脚本" :scroll="false">
    <template #toolbar>
      <div class="segmented">
        <button
          type="button"
          class="segment px-2.5 py-0.5 text-xs"
          :aria-pressed="activeTab === 'workbench'"
          @click="activeTab = 'workbench'"
        >
          脚本工作台
        </button>
        <button
          type="button"
          class="segment px-2.5 py-0.5 text-xs"
          :aria-pressed="activeTab === 'targets'"
          @click="activeTab = 'targets'"
        >
          SSH 连接 {{ targets.length }}
        </button>
      </div>
      <AutomationAction
        v-if="activeTab === 'workbench'"
        action="automation-register"
        label="复制给 AI 登记脚本"
      />
      <AutomationAction v-else action="automation-target-register" label="复制给 AI 登记连接" />
      <AppButton
        size="sm"
        variant="ghost"
        class="ml-auto"
        icon-label="刷新自动化脚本数据"
        :busy="loading"
        @click="refresh()"
      >
        <RefreshCw :size="14" />
      </AppButton>
    </template>

    <div class="flex h-full min-h-0 flex-col">
      <p
        v-if="error"
        role="alert"
        class="max-h-24 shrink-0 overflow-auto bg-danger-soft px-3 py-2 text-xs text-danger"
      >
        {{ error }}
      </p>

      <AutomationTargetsPanel
        v-if="activeTab === 'targets'"
        class="min-h-0 flex-1"
        :targets="targets"
        :scripts="scripts"
      />

      <div
        v-else
        class="grid min-h-0 flex-1 grid-cols-1 @min-[860px]/app:grid-cols-[230px_minmax(255px,320px)_minmax(0,1fr)] @min-[1180px]/app:grid-cols-[245px_minmax(285px,340px)_minmax(0,1fr)]"
      >
        <div
          class="min-h-0 min-w-0 border-line @min-[860px]/app:block @min-[860px]/app:border-r"
          :class="mobilePane === 'list' ? 'block' : 'hidden'"
        >
          <AutomationScriptList
            :scripts="scripts"
            :runs="runs"
            :targets="targets"
            :selected-script-id="selectedScriptId"
            :selected-run-id="selectedRunId"
            @select-script="selectScript"
            @select-run="selectRun"
          />
        </div>

        <div
          class="min-h-0 min-w-0 border-line @min-[860px]/app:block @min-[860px]/app:border-r"
          :class="mobilePane === 'params' ? 'block' : 'hidden'"
        >
          <AutomationRunPanel
            :script="selectedScript"
            :targets="targets"
            :recent="recent"
            @history="selectRun"
            @back="mobilePane = 'list'"
          />
        </div>

        <div class="min-h-0 min-w-0" :class="mobilePane === 'terminal' ? 'block' : 'hidden'">
          <AutomationTerminal
            :run="viewedRun"
            :events="logEvents"
            :loading="loadingRun"
            :streaming="streamConnected"
            show-back
            @back="mobilePane = selectedScript ? 'params' : 'list'"
            @refresh="refreshViewedRun"
          />
        </div>
      </div>
    </div>

    <template #status>
      <span>运行中 {{ activeRunCount }} / {{ maxConcurrent }}</span>
      <span class="hidden items-center gap-2 sm:inline">
        <span :class="capabilities.powershell ? 'text-accent' : 'opacity-45'">PowerShell</span>
        <span :class="capabilities.bash ? 'text-accent' : 'opacity-45'">Bash</span>
        <span :class="capabilities.ssh ? 'text-accent' : 'opacity-45'">SSH</span>
      </span>
      <span class="ml-auto hidden @min-[680px]/app:inline"
        >仅执行已登记脚本 · 敏感值不落盘 · SSH 使用本机密钥或 Agent</span
      >
    </template>
  </AppWorkspace>
</template>
