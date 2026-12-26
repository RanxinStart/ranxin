<script setup lang="ts">
import { ChevronLeft, ChevronRight, Workflow } from "@lucide/vue";
import type {
  AutomationRun,
  AutomationScript,
  AutomationStep,
  AutomationTarget,
} from "@shared/automation";
import { computed } from "vue";
import AutomationAction from "@/components/automation/AutomationAction.vue";
import AutomationParamFieldList from "@/components/automation/AutomationParamFieldList.vue";
import { formatShortDate, runStateLabels, scriptTargetLabel } from "@/lib/automation";

const props = defineProps<{
  script: AutomationScript | null;
  targets: readonly AutomationTarget[];
  recent?: AutomationRun;
}>();
defineEmits<{ back: []; history: [id: string] }>();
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
        <AutomationAction action="automation-run" :item="script" label="复制运行指令" />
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
      <AutomationParamFieldList :params="script.params" />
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
      <p>
        复制登记指令给
        AI，说明运行环境、命令顺序和要保留的字段。登记后可在这里核对，运行需另行授权。
      </p>
      <p class="rounded-lg bg-paper p-3">
        例如，读取构建信息，将版本号传给校验步骤，最后只展示版本号与校验结果。
      </p>
    </div>
  </section>
</template>
