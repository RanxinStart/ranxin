<script setup lang="ts">
import { usePopupAll } from "@stardev/fn-component-gen";
import { useEventListener } from "@vueuse/core";
import { DialogContent, DialogDescription, DialogOverlay, DialogRoot, DialogTitle } from "reka-ui";
import { nextTick, onMounted, ref } from "vue";
import { addUserQueueTask, errorMessage } from "@/api";
import AppButton from "@/components/base/AppButton.vue";
import { useTaskActivity } from "@/composables/useTaskActivity";

const props = defineProps<{ signal: AbortSignal }>();
const { visible, confirm, close } = usePopupAll();
const { activity, refreshActivity } = useTaskActivity();
const title = ref("");
const input = ref("");
const busy = ref(false);
const error = ref("");
const count = ref(0);
const titleField = ref<HTMLInputElement>();
let last: { id: string; title: string; input: string } | undefined;

function dismiss() {
  if (busy.value) return;
  if (count.value) confirm(true);
  else close("cancel");
}
function abort() {
  close("cancel");
}
useEventListener(props.signal, "abort", abort);
onMounted(() => {
  if (props.signal.aborted) abort();
});

async function submit() {
  if (busy.value || !title.value.trim() || !input.value.trim()) return;
  const trimmed = title.value.trim();
  const body = input.value;
  if (!last || last.title !== trimmed || last.input !== body)
    last = { id: "user-" + crypto.randomUUID(), title: trimmed, input: body };
  busy.value = true;
  error.value = "";
  try {
    const { id } = await addUserQueueTask(last);
    count.value++;
    title.value = "";
    input.value = "";
    last = undefined;
    void refreshActivity().then(() => {
      if (!activity.value?.tasks.some((task) => task.id === id)) void refreshActivity();
    });
  } catch (caught) {
    error.value = errorMessage(caught);
  } finally {
    busy.value = false;
    if (!error.value) {
      await nextTick();
      titleField.value?.focus();
    }
  }
}
</script>

<template>
  <DialogRoot
    :open="visible"
    @update:open="
      (open) => {
        if (!open) dismiss();
      }
    "
  >
    <DialogOverlay class="pointer-events-auto absolute inset-0 z-80 bg-black/35" />
    <DialogContent
      class="pointer-events-auto absolute inset-0 z-81 m-auto flex h-fit max-h-[calc(100%-1rem)] w-[calc(100%-1rem)] max-w-lg flex-col overflow-hidden rounded-xl border border-line bg-surface text-ink shadow-2xl focus:outline-none"
      @interact-outside.prevent
      @escape-key-down="
        (event) => {
          event.preventDefault();
          dismiss();
        }
      "
      @open-auto-focus="
        (event) => {
          event.preventDefault();
          titleField?.focus();
        }
      "
    >
      <div class="border-b border-line px-4 py-3">
        <DialogTitle class="font-semibold">新增任务</DialogTitle>
        <DialogDescription class="mt-1 text-xs text-ink-soft"
          >由你提交，待 AI 领取。现在只加入排队，不启动任务。</DialogDescription
        >
      </div>
      <form class="flex min-h-0 flex-col" @submit.prevent="submit">
        <div class="min-h-0 space-y-3 overflow-auto p-4 text-sm">
          <label class="grid gap-1.5">
            <span class="font-medium">标题</span>
            <input
              ref="titleField"
              v-model="title"
              class="field w-full"
              required
              maxlength="48"
              placeholder="给任务起个短名字"
              :disabled="busy"
            >
          </label>
          <label class="grid gap-1.5">
            <span class="font-medium">输入</span>
            <textarea
              v-model="input"
              class="field min-h-24 w-full resize-y"
              required
              maxlength="4000"
              rows="5"
              :disabled="busy"
              placeholder="写下这次要 AI 做什么。多轮对话只放最新一条用户输入。"
            />
          </label>
          <p class="text-xs text-ink-soft">
            来源：用户 · 分配：待分配。输入仅保存在本机，不要填写凭证。
          </p>
          <p v-if="error" role="alert" class="text-xs text-ochre">{{ error }}</p>
        </div>
        <footer
          class="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-2"
        >
          <span v-if="count" role="status" class="mr-auto text-xs text-accent"
            >已加入 {{ count }} 项，可继续添加</span
          >
          <AppButton size="sm" variant="ghost" :disabled="busy" @click="dismiss">{{
            count ? "完成" : "取消"
          }}</AppButton>
          <AppButton
            size="sm"
            variant="primary"
            type="submit"
            :busy="busy"
            :disabled="!title.trim() || !input.trim()"
            >加入排队</AppButton
          >
        </footer>
      </form>
    </DialogContent>
  </DialogRoot>
</template>
