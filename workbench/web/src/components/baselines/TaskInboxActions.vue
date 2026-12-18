<script setup lang="ts">
import { Copy, Plus } from "@lucide/vue";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { useTimeoutFn } from "@vueuse/core";
import { computed, markRaw, onBeforeUnmount, ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import { useServices } from "@/components/services/api";
import { useWindowView } from "@/composables/windowView";
import NewQueueTask from "@/popup/task/NewQueueTask.vue";

const viewId = useWindowView();
const { data } = useServices();
const opening = ref(false);
const error = ref("");
const manual = ref(false);
const copied = ref(false);
const resetCopied = useTimeoutFn(
  () => {
    copied.value = false;
  },
  2200,
  { immediate: false },
);
let lifetime: AbortController | undefined;
const instruction = computed(() => {
  const root = data.value.repositoryRoot;
  if (!root) return "";
  return [
    "请领取并完成燃芯工作台里待分配的用户任务。",
    "工作台仓库：" + root,
    "先确认能访问该目录，读取根 AGENTS.md 和 docs/guides/ai-workflows.md 的「用户任务收件箱」。不能访问就告知，不要换仓库。",
    "执行 bun run ai:task user-inbox 查询，按最早登记优先，逐项用 bun run ai:task user-input <ID> 读取当前输入，不拼接历史对话。",
    "先定位项目和适用规则，再用 bun run ai:task claim-user <ID> <代理> <仓内路径...> 原子领取；纯只读改用 --read-only。没有领取成功就不要执行，不抢占别人的任务。",
    "只做输入中明确授权的事。涉及凭证、外发、推送、部署、删除或权限不清的，按规则取得授权再处理；遇到范围冲突先跳过并报告，不强制占用。",
    "完成后验证；写入任务先 ai:report <基线>，再 ai:task done <ID> <代理> --summary <结果>。最后汇报完成与仍待处理的项。不要新建重复任务。",
  ].join("\n");
});
onBeforeUnmount(() => lifetime?.abort());

async function add(event: MouseEvent) {
  if (opening.value) return;
  const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined;
  opening.value = true;
  error.value = "";
  const request = new AbortController();
  lifetime = request;
  try {
    await useFunctionComponent({
      viewId: viewId ?? "default",
      component: markRaw(NewQueueTask),
      props: { signal: request.signal },
    });
  } catch (reason) {
    if (reason !== "cancel" && !request.signal.aborted) error.value = "无法打开新增任务，请重试。";
  } finally {
    lifetime = undefined;
    opening.value = false;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }
}
async function copyInstruction() {
  if (!instruction.value) return;
  manual.value = false;
  copied.value = false;
  resetCopied.stop();
  try {
    await navigator.clipboard.writeText(instruction.value);
    copied.value = true;
    resetCopied.start();
  } catch {
    manual.value = true;
  }
}
</script>

<template>
  <div class="flex min-w-0 flex-wrap items-center gap-1">
    <AppButton size="sm" variant="secondary" :disabled="opening" @click="add">
      <Plus :size="14" aria-hidden="true" />
      新增任务
    </AppButton>
    <AppButton
      size="sm"
      variant="ghost"
      :disabled="!instruction"
      :title="instruction ? '只复制领取指令，不启动 AI' : '等待工作台读取仓库目录'"
      @click="copyInstruction"
    >
      <Copy :size="14" aria-hidden="true" />
      {{ copied ? "已复制，未发送" : "领取任务完成" }}
    </AppButton>
    <span v-if="error" role="alert" class="basis-full text-xs text-ochre">{{ error }}</span>
    <textarea
      v-if="manual"
      aria-label="手动复制领取指令"
      class="field basis-full text-xs"
      :value="instruction"
      readonly
      rows="4"
    />
  </div>
</template>
