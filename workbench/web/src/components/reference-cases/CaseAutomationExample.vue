<script setup lang="ts">
import type { AutomationLogEvent, AutomationRun } from "@shared/automation";
import { computed, ref } from "vue";
import AutomationTerminal from "@/components/automation/AutomationTerminal.vue";
import AppButton from "@/components/base/AppButton.vue";

const complete = ref(false);
const stopped = ref(false);
const startedAt = ref(new Date().toISOString());
const run = computed<AutomationRun>(() => ({
  id: "reference-example",
  scriptId: "example",
  scriptName: "示例构建任务",
  kind: "local-bash",
  targetId: "demo",
  targetLabel: "演示环境",
  command: "示例（不执行）",
  state: stopped.value ? "stopped" : complete.value ? "succeeded" : "running",
  startedAt: startedAt.value,
  endedAt: complete.value || stopped.value ? new Date().toISOString() : null,
  durationMs: complete.value || stopped.value ? 1200 : null,
  exitCode: complete.value ? 0 : null,
  timeoutSec: 30,
  params: [],
  lastSeq: 6,
  truncated: false,
  results: complete.value
    ? [
        { step: "build", name: "构建耗时", value: "1.2s" },
        { step: "build", name: "产物位置", value: "demo/output.zip" },
      ]
    : [],
}));
const lines = [
  ["system", "[进度] 准备资源\n"],
  ["stdout", "读取配置完成\n"],
  ["system", "[进度] 构建样例\n"],
  ["stdout", "正在处理样例资源…\n"],
  ["system", "[进度] 汇总输出\n"],
  ["stdout", "demo/output.zip\n"],
] as const;
const events = computed<AutomationLogEvent[]>(() =>
  lines
    .slice(0, complete.value ? 6 : 4)
    .map(([stream, text], i) => ({ stream, text, seq: i + 1, at: startedAt.value })),
);
function reset() {
  complete.value = false;
  stopped.value = false;
  startedAt.value = new Date().toISOString();
}
</script>
<template>
  <div class="flex h-full min-h-0 flex-col gap-2 p-3">
    <div class="flex flex-wrap gap-2">
      <AppButton size="sm" @click="reset">重置示例</AppButton
      ><AppButton size="sm" :disabled="complete || stopped" @click="complete = true"
        >模拟完成</AppButton
      >
    </div>
    <div class="min-h-0 flex-1 overflow-auto">
      <AutomationTerminal
        :run="run"
        :events="events"
        :loading="false"
        :streaming="!stopped && !complete"
        @stop="stopped = true"
        @refresh="reset"
      />
    </div>
  </div>
</template>
