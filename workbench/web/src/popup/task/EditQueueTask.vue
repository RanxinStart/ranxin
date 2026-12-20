<script setup lang="ts">
import { usePopupAll } from "@stardev/fn-component-gen";
import { useEventListener } from "@vueuse/core";
import { DialogContent, DialogDescription, DialogOverlay, DialogRoot, DialogTitle } from "reka-ui";
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { errorMessage, fetchUserTaskInput, updateUserQueueTask } from "@/api";
import AppButton from "@/components/base/AppButton.vue";
import type { UserTaskStatus } from "@/types/aiTasks";

const props = defineProps<{
  signal: AbortSignal;
  task: {
    id: string;
    displayName?: string;
    status: UserTaskStatus;
    updatedAt: string;
  };
}>();
const { visible, confirm, close } = usePopupAll();
const title = ref(props.task.displayName ?? "");
const input = ref("");
const initialInput = ref("");
const loading = ref(true);
const loadError = ref("");
const busy = ref(false);
const error = ref("");
const titleField = ref<HTMLInputElement>();
const dirty = computed(
  () => title.value.trim() !== (props.task.displayName ?? "") || input.value !== initialInput.value,
);
let controller: AbortController | undefined;

function dismiss() {
  if (busy.value) return;
  if (dirty.value) confirm(true);
  else close("cancel");
}
function abort() {
  close("cancel");
}
useEventListener(props.signal, "abort", abort);
onMounted(() => {
  if (props.signal.aborted) {
    abort();
    return;
  }
  void load();
});
onBeforeUnmount(() => controller?.abort());

async function load() {
  loadError.value = "";
  loading.value = true;
  controller?.abort();
  const current = new AbortController();
  controller = current;
  try {
    const result = await fetchUserTaskInput(props.task.id, current.signal);
    if (current.signal.aborted) return;
    input.value = result.input;
    initialInput.value = result.input;
    loading.value = false;
    await nextTick();
    titleField.value?.focus();
  } catch (caught) {
    if (current.signal.aborted) return;
    loadError.value = errorMessage(caught);
    loading.value = false;
  }
}

async function submit(status?: UserTaskStatus) {
  if (busy.value || loading.value || !title.value.trim() || !input.value.trim()) return;
  busy.value = true;
  error.value = "";
  try {
    await updateUserQueueTask(props.task.id, {
      title: title.value.trim(),
      input: input.value,
      expectedUpdatedAt: props.task.updatedAt,
      ...(status ? { status } : {}),
    });
    close("ok");
  } catch (caught) {
    error.value = errorMessage(caught);
  } finally {
    busy.value = false;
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
        <DialogTitle class="font-semibold">编辑任务</DialogTitle>
        <DialogDescription class="mt-1 text-xs text-ink-soft"
          >补充需求后再决定保存、待确认或加入排队。已被领取的内容不会被旧窗口覆盖。</DialogDescription
        >
      </div>
      <form class="flex min-h-0 flex-col" @submit.prevent="submit()">
        <div class="min-h-0 space-y-3 overflow-auto p-4 text-sm">
          <div v-if="loadError" role="alert" class="flex items-center gap-2 text-xs text-ochre">
            {{ loadError }} <AppButton size="sm" variant="ghost" @click="load">重试</AppButton>
          </div>
          <p v-else-if="loading" role="status" class="text-xs text-ink-soft">正在读取原始输入…</p>
          <label class="grid gap-1.5">
            <span class="font-medium">标题</span>
            <input
              ref="titleField"
              v-model="title"
              class="field w-full"
              required
              maxlength="48"
              placeholder="给任务起个短名字"
              :disabled="busy || loading"
            >
          </label>
          <label class="grid gap-1.5">
            <span class="font-medium">输入</span>
            <textarea
              v-model="input"
              class="field min-h-32 w-full resize-y"
              required
              maxlength="4000"
              rows="6"
              :disabled="busy || loading"
              placeholder="写下这次要 AI 做什么。多轮对话只放最新一条用户输入。"
            />
          </label>
          <p class="text-xs text-ink-soft">
            当前状态：{{
              task.status === "draft" ? "草稿" : task.status === "pending" ? "待确认" : "排队中"
            }}。草稿和待确认不会进入可领取收件箱。
          </p>
          <p v-if="error" role="alert" class="text-xs text-ochre">{{ error }}</p>
        </div>
        <footer
          class="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-2"
        >
          <AppButton size="sm" variant="ghost" :disabled="busy" @click="dismiss">取消</AppButton>
          <template v-if="task.status === 'draft'">
            <AppButton
              size="sm"
              variant="secondary"
              type="button"
              :busy="busy"
              :disabled="loading || !title.trim() || !input.trim()"
              @click="submit('draft')"
              >保存草稿</AppButton
            >
            <AppButton
              size="sm"
              variant="secondary"
              type="button"
              :busy="busy"
              :disabled="loading || !title.trim() || !input.trim()"
              @click="submit('pending')"
              >存为待确认</AppButton
            >
            <AppButton
              size="sm"
              variant="primary"
              type="button"
              :busy="busy"
              :disabled="loading || !title.trim() || !input.trim()"
              @click="submit('queued')"
              >加入排队</AppButton
            >
          </template>
          <template v-else-if="task.status === 'pending'">
            <AppButton
              size="sm"
              variant="secondary"
              type="submit"
              :busy="busy"
              :disabled="loading || !title.trim() || !input.trim()"
              >保存修改</AppButton
            >
            <AppButton
              size="sm"
              variant="primary"
              type="button"
              :busy="busy"
              :disabled="loading || !title.trim() || !input.trim()"
              @click="submit('queued')"
              >加入排队</AppButton
            >
          </template>
          <AppButton
            v-else
            size="sm"
            variant="primary"
            type="submit"
            :busy="busy"
            :disabled="loading || !title.trim() || !input.trim()"
            >保存修改</AppButton
          >
        </footer>
      </form>
    </DialogContent>
  </DialogRoot>
</template>
