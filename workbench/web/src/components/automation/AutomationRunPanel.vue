<script setup lang="ts">
import { ChevronLeft, ChevronRight, Play, Workflow } from "@lucide/vue";
import type {
  AutomationRun,
  AutomationScript,
  AutomationStep,
  AutomationTarget,
} from "@shared/automation";
import { validateAutomationValues } from "@shared/automation";
import { computed, ref, watch } from "vue";
import AutomationAction from "@/components/automation/AutomationAction.vue";
import AutomationParamFieldList from "@/components/automation/AutomationParamFieldList.vue";
import AppButton from "@/components/base/AppButton.vue";
import {
  buildDefaultValues,
  formatShortDate,
  pickRunValues,
  runStateLabels,
  scriptTargetLabel,
} from "@/lib/automation";

const props = defineProps<{
  script: AutomationScript | null;
  targets: readonly AutomationTarget[];
  recent?: AutomationRun;
  submitting: boolean;
  scriptRunning: boolean;
  canStart: boolean;
  savedSecrets: string[];
}>();
const emit = defineEmits<{
  back: [];
  history: [id: string];
  run: [script: AutomationScript, values: Record<string, string>, remember: boolean];
  saveEnvironment: [script: AutomationScript, values: Record<string, string>];
}>();
const values = ref<Record<string, string>>({});
const validationError = ref("");
const remember = ref(true);
watch(
  () => [props.script?.id, props.script?.revision].join(":"),
  () => {
    values.value = props.script ? buildDefaultValues(props.script) : {};
    validationError.value = "";
  },
  { immediate: true },
);
function run() {
  const script = props.script;
  if (!script || props.submitting || props.scriptRunning || !props.canStart) return;
  const picked = pickRunValues(script, values.value);
  for (const param of script.params) {
    if (param.secret && !picked[param.name] && props.savedSecrets.includes(param.name))
      delete picked[param.name];
  }
  const checked = validateAutomationValues(
    { params: script.params.filter((p) => Object.hasOwn(picked, p.name)) },
    picked,
  );
  if (!checked.ok) {
    validationError.value = checked.errors.join("；");
    return;
  }
  validationError.value = "";
  for (const param of script.params) {
    if (param.secret) values.value[param.name] = "";
  }
  emit("run", script, picked, remember.value);
}
function saveEnvironment(clear = false) {
  if (!props.script || props.submitting || props.scriptRunning) return;
  const script = props.script;
  const selected = Object.fromEntries(
    script.params
      .filter((p) => p.secret && values.value[p.name])
      .map((p) => [p.name, values.value[p.name] ?? ""]),
  );
  if (!clear && !Object.keys(selected).length) return;
  const checked = validateAutomationValues(
    { params: script.params.filter((p) => Object.hasOwn(selected, p.name)) },
    selected,
  );
  if (!clear && !checked.ok) {
    validationError.value = checked.errors.join("；");
    return;
  }
  validationError.value = "";
  for (const param of script.params) if (param.secret) values.value[param.name] = "";
  emit("saveEnvironment", script, clear ? {} : selected);
}
const hasSecretInput = computed(() =>
  props.script?.params.some((p) => p.secret && values.value[p.name]),
);
const steps = computed<AutomationStep[]>(() =>
  props.script?.steps?.length
    ? props.script.steps
    : props.script
      ? [{ name: "执行脚本", body: props.script.body }]
      : [],
);
</script>
<template>
  <section
    class="h-full min-w-0 overflow-auto overscroll-contain p-3 text-xs"
    aria-label="脚本详情"
  >
    <button
      type="button"
      class="mb-3 inline-flex items-center text-accent @min-[860px]/app:hidden"
      @click="$emit('back')"
    >
      <ChevronLeft :size="14" />脚本列表
    </button>
    <template v-if="script">
      <h2 class="break-all text-sm font-semibold">{{ script.name }}</h2>
      <p class="mt-1 break-all text-ink-soft">
        {{ scriptTargetLabel(script, targets) }} · {{ script.timeoutSec }} 秒 · v{{
          script.revision
        }}
      </p>
      <p v-if="script.description" class="mt-2 whitespace-pre-wrap break-words leading-5">
        {{ script.description }}
      </p>
      <div class="my-3 flex flex-wrap gap-1">
        <AppButton
          size="sm"
          variant="primary"
          :busy="submitting"
          :disabled="scriptRunning || !canStart"
          @click="run"
        >
          <Play :size="14" />{{ scriptRunning ? "运行中" : "运行" }}
        </AppButton>
        <AutomationAction action="automation-update" :item="script" label="修改" />
        <AutomationAction action="automation-delete" :item="script" label="删除" />
      </div>
      <button
        v-if="recent"
        type="button"
        class="mb-3 flex w-full items-center justify-between gap-1 rounded-lg bg-accent-soft px-2 py-2 text-left text-accent"
        @click="$emit('history', recent.id)"
      >
        最近运行 · {{ formatShortDate(recent.startedAt) }} · {{ runStateLabels[recent.state]
        }}<ChevronRight :size="14" />
      </button>
      <AutomationParamFieldList
        v-model="values"
        :params="script.params"
        :disabled="submitting"
        :saved-secrets="savedSecrets"
      />
      <div
        v-if="script.params.some((p) => p.secret)"
        class="mt-3 flex flex-wrap items-center gap-2"
      >
        <label class="flex items-center gap-1.5"
          ><input v-model="remember" type="checkbox" :disabled="submitting">运行时保存环境</label
        >
        <AppButton
          size="sm"
          variant="ghost"
          :disabled="submitting || scriptRunning || !hasSecretInput"
          @click="saveEnvironment()"
          >保存环境</AppButton
        >
        <AppButton
          v-if="savedSecrets.length"
          size="sm"
          variant="ghost"
          :disabled="submitting || scriptRunning"
          @click="saveEnvironment(true)"
          >清除已保存环境</AppButton
        >
      </div>
      <p v-if="validationError" role="alert" class="mt-2 text-danger">{{ validationError }}</p>
      <p v-if="!canStart && !scriptRunning" class="mt-2 text-ink-soft">
        当前运行环境不可用或已达到并发上限。
      </p>
      <div class="mt-4 space-y-3 border-t border-line pt-3">
        <h3 class="font-medium">执行顺序 · {{ steps.length }} 步</h3>
        <ol class="space-y-3">
          <li
            v-for="(step, i) in steps"
            :key="script.id + '-' + i + '-' + step.name"
            class="min-w-0"
          >
            <div class="flex items-start gap-2">
              <span
                class="grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent"
                >{{
                  i + 1
                }}</span
              >
              <span class="break-all leading-5">{{ step.name }}</span>
            </div>
            <div
              v-for="field in step.extract"
              :key="field.name"
              class="mt-1 ml-2.5 border-l border-line py-1 pl-3"
            >
              <div class="flex flex-wrap items-center justify-between gap-1">
                <code class="break-all font-medium">{{ field.name }}</code>
                <span
                  class="rounded px-1.5 py-0.5 text-[10px]"
                  :class="field.show ? 'bg-accent-soft text-accent' : 'bg-paper text-ink-soft'"
                  >{{
                    field.show ? "最终展示" : "仅传递"
                  }}</span
                >
              </div>
              <p class="mt-1 break-all text-[11px] text-ink-soft">
                {{ field.path || "单行输出" }} → RX_{{ field.name }}
              </p>
            </div>
          </li>
        </ol>
      </div>
    </template>
    <div v-else class="mx-auto mt-6 max-w-xs space-y-2 leading-5 text-ink-soft">
      <Workflow :size="22" class="text-accent" />
      <h2 class="font-medium text-ink">从一条需求开始</h2>
      <p>复制登记指令给 AI，说明运行环境、命令顺序和要保留的字段。登记后由你核对参数并点击运行。</p>
      <p class="rounded-lg bg-paper p-3">
        例如，读取构建信息，将版本号传给校验步骤，最后只展示版本号与校验结果。
      </p>
    </div>
  </section>
</template>
