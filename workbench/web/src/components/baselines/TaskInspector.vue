<script setup lang="ts">
import { ChevronRight, Copy, FileCheck2, ListPlus, PencilLine } from "@lucide/vue";
import { useIntervalFn, useNow } from "@vueuse/core";
import { DialogContent, DialogDescription, DialogOverlay, DialogRoot, DialogTitle } from "reka-ui";
import type { Component } from "vue";
import { computed, ref, watch } from "vue";
import { closeExpiredQueueTask, errorMessage, fetchUserTaskInput } from "@/api";
import AppButton from "@/components/base/AppButton.vue";
import { useTaskActivity } from "@/composables/useTaskActivity";
import { editableUserTask, leaseExpired } from "@/lib/aiTasks";
import { copyText } from "@/lib/copyText";
import { formatDateTime } from "@/lib/format";
import type { ActivityDto, CheckResultDto } from "@/types/aiTasks";

const props = defineProps<{
  task: ActivityDto["tasks"][number];
  latest?: CheckResultDto;
  activeCount: number;
  busy: boolean;
  statusLabel: string;
  statusColor: string;
  statusIcon: Component;
}>();
const emit = defineEmits<{
  compare: [baseline: string];
  history: [id: string];
  edit: [id: string];
  followup: [id: string];
}>();
const userInput = ref<string>();
const inputError = ref("");
const retryInput = ref(0);
watch(
  [() => props.task.id, () => props.task.source, () => props.task.updatedAt, retryInput],
  async ([id, source], _, onCleanup) => {
    userInput.value = undefined;
    inputError.value = "";
    if (source !== "user") return;
    const request = new AbortController();
    onCleanup(() => request.abort());
    try {
      const result = await fetchUserTaskInput(id, request.signal);
      if (!request.signal.aborted) userInput.value = result.input;
    } catch (caught) {
      if (!request.signal.aborted) inputError.value = errorMessage(caught);
    }
  },
  { immediate: true },
);
const canEdit = computed(() => editableUserTask(props.task));
const canFollowup = computed(() => props.task.status === "done" && !!props.task.displayName);
const now = useNow({ scheduler: (update) => useIntervalFn(update, 1000) });
const canCloseExpired = computed(() => leaseExpired(props.task, now.value.getTime()));
const { refreshActivity } = useTaskActivity();
const manualAction = ref<{
  id: string;
  title: string;
  status: "done" | "cancelled";
  updatedAt: string;
}>();
const manualBusy = ref(false);
const manualError = ref("");
// 在打开确认框时冻结目标与版本，避免后台刷新或切换选中项后误操作。
function requestManual(status: "done" | "cancelled") {
  if (!canCloseExpired.value || manualBusy.value || props.busy) return;
  manualError.value = "";
  manualAction.value = {
    id: props.task.id,
    title: props.task.displayName || props.task.id,
    status,
    updatedAt: props.task.updatedAt,
  };
}
function dismissManual() {
  if (!manualBusy.value) manualAction.value = undefined;
}
watch(
  () => props.task.id,
  () => {
    dismissManual();
    manualError.value = "";
  },
);
async function submitManual() {
  const action = manualAction.value;
  if (!action || manualBusy.value) return;
  manualBusy.value = true;
  manualError.value = "";
  try {
    await closeExpiredQueueTask(action.id, action.status, action.updatedAt);
    manualAction.value = undefined;
  } catch (caught) {
    manualAction.value = undefined;
    manualError.value = errorMessage(caught);
  } finally {
    manualBusy.value = false;
    await refreshActivity();
  }
}

const copyState = ref<"idle" | "ok" | "error">("idle");
const cancelCommand = computed(() => {
  const item = props.task;
  return item?.status === "queued" &&
    props.activeCount === 0 &&
    /^[a-zA-Z0-9_-]{1,50}$/.test(item.id)
    ? "bun run ai:task cancel-queued " + item.id
    : "";
});
const coverage = {
  executed: "范围内已执行",
  unknown: "覆盖未知",
  outside: "范围内无改动",
  unchecked: "范围内未执行",
  none: "暂无验证记录",
};

watch(cancelCommand, () => {
  copyState.value = "idle";
});
async function copyCancel() {
  const command = cancelCommand.value;
  if (!command) return;
  try {
    if (!(await copyText(command))) throw new Error("复制失败");
    if (command === cancelCommand.value) copyState.value = "ok";
  } catch {
    if (command === cancelCommand.value) copyState.value = "error";
  }
}
</script>

<template>
  <div class="space-y-4 p-4">
    <div>
      <div class="flex items-center gap-1.5 text-xs" :class="statusColor">
        <component :is="statusIcon" :size="15" aria-hidden="true" />
        {{ statusLabel }}
      </div>
      <h2 class="mt-1 break-words text-lg font-semibold">
        {{ task.displayName || task.id }}
      </h2>
      <p v-if="task.summary" class="mt-1 break-words text-ink-soft">{{ task.summary }}</p>
      <p v-if="task.conflicts.length" class="mt-2 break-all text-ochre">
        正在等待 · {{ task.conflicts.join("、") }}
      </p>
      <div v-if="canEdit || canFollowup || canCloseExpired" class="mt-2 flex flex-wrap gap-2">
        <AppButton v-if="canEdit" size="sm" variant="secondary" @click="emit('edit', task.id)">
          <PencilLine :size="14" aria-hidden="true" />
          编辑需求
        </AppButton>
        <AppButton
          v-if="canFollowup"
          size="sm"
          variant="secondary"
          @click="emit('followup', task.id)"
        >
          <ListPlus :size="14" aria-hidden="true" />
          创建后续草稿
        </AppButton>
        <AppButton
          v-if="canCloseExpired"
          size="sm"
          variant="secondary"
          :disabled="busy || manualBusy"
          @click="requestManual('done')"
        >
          手动完成
        </AppButton>
        <AppButton
          v-if="canCloseExpired"
          size="sm"
          variant="danger"
          :disabled="busy || manualBusy"
          @click="requestManual('cancelled')"
        >
          手动取消
        </AppButton>
      </div>
      <p v-if="canCloseExpired" class="mt-2 text-xs text-ink-soft">
        租约已到期。手动关闭仅更新任务状态，不代表代码验证通过。
      </p>
      <p v-if="manualError" class="mt-2 text-xs text-ochre" role="alert">{{ manualError }}</p>
      <p v-if="task.manualClosure" class="mt-2 text-xs text-ink-soft">
        {{ task.status === "done" ? "用户手动标记完成" : "用户手动取消" }} ·
        原因：租约到期。此操作不产生验证记录。
      </p>
    </div>
    <section v-if="task.source === 'user'" class="space-y-1.5">
      <h3 class="text-xs font-semibold text-ink-soft">输入</h3>
      <div v-if="inputError" role="alert" class="flex items-center gap-2 text-xs text-ochre">
        {{ inputError }} <AppButton size="sm" variant="ghost" @click="retryInput++">重试</AppButton>
      </div>
      <p v-else-if="userInput === undefined" role="status" class="text-xs text-ink-soft">
        正在读取输入…
      </p>
      <p
        v-else
        class="whitespace-pre-wrap wrap-anywhere rounded-lg border border-line bg-paper/45 p-3"
      >
        {{ userInput }}
      </p>
    </section>
    <dl class="divide-y divide-line rounded-xl border border-line bg-paper/45 px-3 text-xs">
      <div class="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 py-2">
        <dt class="text-ink-soft">任务 ID</dt>
        <dd class="break-all font-mono">{{ task.id }}</dd>
      </div>
      <div class="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 py-2">
        <dt class="text-ink-soft">最近更新</dt>
        <dd>
          <time :datetime="task.updatedAt">{{ formatDateTime(task.updatedAt) }}</time>
        </dd>
      </div>
      <div class="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 py-2">
        <dt class="text-ink-soft">分配</dt>
        <dd class="break-all">{{ task.owner || "待分配" }}</dd>
      </div>
      <div class="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 py-2">
        <dt class="text-ink-soft">来源</dt>
        <dd>{{ task.source === "user" ? "用户" : "未记录" }}</dd>
      </div>
      <div class="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 py-2">
        <dt class="text-ink-soft">任务范围</dt>
        <dd>
          {{
            task.status === "draft"
              ? "草稿，尚未确认"
              : task.status === "pending"
                ? "待确认，尚未加入排队"
                : task.readOnly
                  ? "只读任务"
                  : task.source === "user" && !task.pathCount
                    ? "待 AI 核对"
                    : task.pathCount + " 个路径范围"
          }}
        </dd>
      </div>
    </dl>
    <div v-if="task.baseline || latest" class="flex flex-wrap gap-2">
      <AppButton
        v-if="task.baseline"
        size="sm"
        variant="secondary"
        :disabled="busy"
        @click="emit('compare', task.baseline)"
      >
        比较基线
      </AppButton>
      <AppButton v-if="latest" size="sm" variant="ghost" @click="emit('history', latest.id)">
        <FileCheck2 :size="14" aria-hidden="true" />
        {{ latest.freshness === "stale" ? "已过期 · " : "" }}{{ coverage[task.coverage] }}
        <ChevronRight :size="14" aria-hidden="true" />
      </AppButton>
    </div>
    <DialogRoot
      :open="!!manualAction"
      @update:open="
        (open) => {
          if (!open) dismissManual();
        }
      "
    >
      <DialogOverlay class="pointer-events-auto fixed inset-0 z-80 bg-black/35" />
      <DialogContent
        class="pointer-events-auto fixed inset-0 z-81 m-auto flex h-fit max-h-[calc(100%-1rem)] w-[calc(100%-1rem)] max-w-sm flex-col gap-3 overflow-auto rounded-xl border border-line bg-surface p-4 text-ink shadow-2xl focus:outline-none"
        @interact-outside.prevent
        @escape-key-down="
          (event) => {
            event.preventDefault();
            dismissManual();
          }
        "
      >
        <DialogTitle class="font-semibold">{{
          manualAction?.status === "done" ? "确认手动完成" : "确认手动取消"
        }}</DialogTitle>
        <DialogDescription class="break-words text-sm text-ink-soft">
          {{ manualAction?.title }}
          的租约已经到期。关闭后旧执行者无法续期或完成，原分配和历史记录将保留。此操作不代表任务已经验证通过。
        </DialogDescription>
        <div class="flex flex-wrap justify-end gap-2">
          <AppButton size="sm" variant="secondary" :disabled="manualBusy" @click="dismissManual"
            >返回</AppButton
          >
          <AppButton
            size="sm"
            :variant="manualAction?.status === 'done' ? 'primary' : 'danger'"
            :busy="manualBusy"
            @click="submitManual"
          >
            {{ manualAction?.status === "done" ? "确认完成" : "确认取消" }}
          </AppButton>
        </div>
      </DialogContent>
    </DialogRoot>
    <div v-if="cancelCommand" class="flex flex-wrap items-center gap-2 border-t border-line pt-3">
      <AppButton size="sm" variant="ghost" @click="copyCancel">
        <Copy :size="14" aria-hidden="true" />
        {{ copyState === "ok" ? "已复制，未执行" : "复制取消命令" }}
      </AppButton>
      <span class="text-xs text-ink-soft">命令仅取消排队，保留历史。</span>
      <code
        v-if="copyState === 'error'"
        class="basis-full select-all break-all text-xs"
        role="alert"
        >{{
          cancelCommand
        }}</code
      >
    </div>
  </div>
</template>
