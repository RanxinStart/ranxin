<script setup lang="ts">
import { Copy, Plus } from "@lucide/vue";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { useTimeoutFn } from "@vueuse/core";
import { computed, markRaw, onBeforeUnmount, ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import { useServices, withDesktopEndpoint } from "@/components/services/api";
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
  return withDesktopEndpoint(
    `请领取并完成工作台中待分配的用户任务。规则：docs/guides/ai-workflows.md「用户任务收件箱」。\n仓库：${root}`,
  );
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
