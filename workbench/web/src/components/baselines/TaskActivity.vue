<script setup lang="ts">
import {
  Check,
  ChevronLeft,
  CircleCheck,
  CircleMinus,
  Clock3,
  Copy,
  FileCheck2,
  GripVertical,
  Lightbulb,
  ListPlus,
  ListTodo,
  PencilLine,
  Search,
  Workflow,
} from "@lucide/vue";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { useIntervalFn, useNow } from "@vueuse/core";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuTrigger,
} from "reka-ui";
import type { CSSProperties } from "vue";
import { computed, markRaw, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { confirmUserQueueTasks, errorMessage, setUserTaskOrder } from "@/api";
import AppButton from "@/components/base/AppButton.vue";
import TaskCheckHistory from "@/components/baselines/TaskCheckHistory.vue";
import { useServices, withDesktopEndpoint } from "@/components/services/api";
import { useTaskActivity } from "@/composables/useTaskActivity";
import { useWindowView } from "@/composables/windowView";
import {
  confirmableUserTasks,
  draftUserTasks,
  leaseExpired,
  pendingUserTasks,
  queueSummary,
  recentTasks,
  userTaskClaimInstruction,
} from "@/lib/aiTasks";
import { formatDateTime } from "@/lib/format";
import { promptState } from "@/lib/promptTemplates";
import EditQueueTask from "@/popup/task/EditQueueTask.vue";
import NewQueueTask from "@/popup/task/NewQueueTask.vue";
import type { ActivityDto } from "@/types/aiTasks";
import TaskInspector from "./TaskInspector.vue";

const props = defineProps<{ data: ActivityDto; busy: boolean }>();
const emit = defineEmits<{ compare: [baseline: string] }>();
const now = useNow({ scheduler: (update) => useIntervalFn(update, 10000) });
const { data: services } = useServices();
const { refreshActivity } = useTaskActivity();
const viewId = useWindowView();
const route = useRoute();
const deepLinkMissing = ref(false);
let handledRequest = "";
const states = {
  draft: { label: "草稿", icon: Lightbulb, color: "text-ink-soft" },
  pending: { label: "待确认", icon: ListPlus, color: "text-ochre" },
  queued: { label: "排队中", icon: Clock3, color: "text-ochre" },
  active: { label: "执行中", icon: Workflow, color: "text-accent" },
  done: { label: "已完成", icon: CircleCheck, color: "text-ink-soft" },
  cancelled: { label: "已取消", icon: CircleMinus, color: "text-ink-soft" },
} as const;
type Status = keyof typeof states;
const filters = ["all", "active", "queued", "pending", "draft", "done", "cancelled"] as const;
const query = ref("");
const filter = ref<(typeof filters)[number]>("all");
const taskId = ref("");
const checkId = ref("");
const queue = ref<HTMLElement>();
const details = ref<HTMLElement>();
const back = ref<HTMLElement>();
const historyTrigger = ref<HTMLElement>();
const taskTrigger = ref<HTMLElement>();

const summary = computed(() => queueSummary(props.data, now.value.getTime()));
const repositoryRoot = computed(() => services.value.repositoryRoot);
const pendingOrder = ref<string[]>([]);
const orderKey = (ids: readonly string[]) => ids.join("\n");
// 已被本地新顺序取代的旧快照；延迟返回时忽略，避免排序结果回弹。
const staleOrders = new Set<string>();
function rememberStale(key: string) {
  staleOrders.add(key);
  if (staleOrders.size > 16) {
    const oldest = staleOrders.values().next().value;
    if (oldest !== undefined) staleOrders.delete(oldest);
  }
}
watch(
  () => props.data.userOrder,
  (order) => {
    const incoming = [...(order ?? [])];
    const key = orderKey(incoming);
    if (staleOrders.has(key)) {
      staleOrders.delete(key);
      return;
    }
    if (orderKey(pendingOrder.value) === key) return;
    pendingOrder.value = incoming;
  },
  { immediate: true },
);
const pendingUsers = computed(() => pendingUserTasks(props.data.tasks, pendingOrder.value));
const draftTasks = computed(() => draftUserTasks(props.data.tasks));
const confirmTasks = computed(() => confirmableUserTasks(props.data.tasks));
const confirmSelected = ref<string[]>([]);
const confirmBusy = ref(false);
const confirmError = ref("");
watch(
  () => confirmTasks.value.map((item) => item.id).join("\n"),
  () => {
    const available = new Set(confirmTasks.value.map((item) => item.id));
    confirmSelected.value = confirmSelected.value.filter((id) => available.has(id));
  },
);
function toggleConfirmSelect(id: string) {
  confirmSelected.value = confirmSelected.value.includes(id)
    ? confirmSelected.value.filter((item) => item !== id)
    : [...confirmSelected.value, id];
}
function confirmIndex(id: string) {
  return confirmSelected.value.indexOf(id) + 1;
}
async function confirmTasksToQueue(ids: readonly string[]) {
  if (!ids.length || confirmBusy.value) return;
  confirmBusy.value = true;
  confirmError.value = "";
  try {
    await confirmUserQueueTasks([...ids]);
    confirmSelected.value = confirmSelected.value.filter((id) => !ids.includes(id));
    await refreshActivity();
  } catch (caught) {
    confirmError.value = `加入排队失败：${errorMessage(caught)}`;
    void refreshActivity();
  } finally {
    confirmBusy.value = false;
  }
}
const editBusy = ref(false);
const editError = ref("");
async function openEdit(id: string) {
  if (editBusy.value) return;
  const item = props.data.tasks.find((entry) => entry.id === id);
  if (!item || (item.status !== "draft" && item.status !== "pending" && item.status !== "queued"))
    return;
  editBusy.value = true;
  editError.value = "";
  const request = new AbortController();
  try {
    await useFunctionComponent({
      viewId: viewId ?? "default",
      component: markRaw(EditQueueTask),
      props: {
        signal: request.signal,
        task: {
          id: item.id,
          displayName: item.displayName,
          status: item.status,
          updatedAt: item.updatedAt,
        },
      },
    });
  } catch (reason) {
    if (reason !== "cancel" && !request.signal.aborted)
      editError.value = "无法打开编辑窗口，请重试。";
  } finally {
    editBusy.value = false;
    void refreshActivity();
  }
}
const followupBusy = ref(false);
const followupError = ref("");
async function openFollowUp(id: string) {
  if (followupBusy.value) return;
  const item = props.data.tasks.find((entry) => entry.id === id);
  if (!item || item.status !== "done" || !item.displayName) return;
  followupBusy.value = true;
  followupError.value = "";
  const suffix = " 后续";
  const initialTitle = item.displayName.slice(0, 48 - suffix.length) + suffix;
  const request = new AbortController();
  try {
    await useFunctionComponent({
      viewId: viewId ?? "default",
      component: markRaw(NewQueueTask),
      props: {
        signal: request.signal,
        mode: "followup",
        fromTaskId: item.id,
        initialTitle,
      },
    });
  } catch (reason) {
    if (reason !== "cancel" && !request.signal.aborted)
      followupError.value = "无法打开后续草稿窗口，请重试。";
  } finally {
    followupBusy.value = false;
    void refreshActivity();
  }
}
const selected = ref<string[]>([]);
watch(
  () => pendingUsers.value.map((item) => item.id).join("\n"),
  () => {
    const available = new Set(pendingUsers.value.map((item) => item.id));
    selected.value = selected.value.filter((id) => available.has(id));
  },
);
function selectionIndex(id: string) {
  return selected.value.indexOf(id) + 1;
}
function toggleSelect(id: string) {
  selected.value = selected.value.includes(id)
    ? selected.value.filter((item) => item !== id)
    : [...selected.value, id];
}
const copyMessage = ref("");
const manualInstruction = ref("");
let copyReset: ReturnType<typeof setTimeout> | undefined;
function resetCopy() {
  if (copyReset) clearTimeout(copyReset);
  copyReset = undefined;
  copyMessage.value = "";
  manualInstruction.value = "";
}
async function copyInstruction(ids: readonly string[], message: string) {
  if (!repositoryRoot.value || !ids.length) return;
  resetCopy();
  const text = withDesktopEndpoint(
    userTaskClaimInstruction(repositoryRoot.value, ids, promptState.value?.store),
  );
  try {
    await navigator.clipboard.writeText(text);
    copyMessage.value = message;
    copyReset = setTimeout(() => {
      copyReset = undefined;
      copyMessage.value = "";
    }, 2200);
  } catch {
    manualInstruction.value = text;
  }
}
onBeforeUnmount(resetCopy);
const reorderBusy = ref(false);
const reorderError = ref("");
const pendingList = ref<HTMLElement | null>(null);
const draggingId = ref("");
const dragTargetIndex = ref(-1);
const dragShift = ref(0);
let dragStartIndex = -1;
let dragStartY = 0;
let dragFootprint = 0;
let dragRects: DOMRect[] = [];
function rowClass(id: string) {
  if (draggingId.value === id) return "border-accent/50 bg-surface shadow-md";
  if (selectionIndex(id)) return "border-accent/25 bg-accent-soft";
  return "border-transparent hover:bg-paper-deep";
}
// 拖动中让跟手项随指针位移，其余项按目标位置实时让位，避免松手时整列跳动。
function rowStyle(index: number): CSSProperties | undefined {
  if (!draggingId.value) return undefined;
  if (index === dragStartIndex) {
    return {
      transform: `translateY(${dragShift.value}px)`,
      transition: "none",
      position: "relative",
      zIndex: 10,
    };
  }
  const target = dragTargetIndex.value;
  let offset = 0;
  if (target > dragStartIndex && index > dragStartIndex && index <= target) {
    offset = -dragFootprint;
  } else if (target < dragStartIndex && index >= target && index < dragStartIndex) {
    offset = dragFootprint;
  }
  return { transform: `translateY(${offset}px)`, transition: "transform 160ms ease" };
}
function startDrag(event: PointerEvent, id: string) {
  if (reorderBusy.value || draggingId.value || event.button !== 0) return;
  const list = pendingList.value;
  const items = list ? [...list.querySelectorAll<HTMLElement>("li[data-task-id]")] : [];
  const index = items.findIndex((item) => item.dataset.taskId === id);
  const rects = items.map((item) => item.getBoundingClientRect());
  const rect = rects[index];
  if (index < 0 || !rect) return;
  event.preventDefault();
  const handle = event.currentTarget;
  if (handle instanceof HTMLElement) {
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      // 指针捕获失败时仍使用窗口监听
    }
  }
  const nextRect = rects[index + 1];
  const previousRect = rects[index - 1];
  const gap = nextRect
    ? nextRect.top - rect.bottom
    : previousRect
      ? rect.top - previousRect.bottom
      : 0;
  dragStartIndex = index;
  dragStartY = event.clientY;
  dragRects = rects;
  dragFootprint = rect.height + Math.max(0, gap);
  dragShift.value = 0;
  dragTargetIndex.value = index;
  draggingId.value = id;
  window.addEventListener("pointermove", onDragMove);
  window.addEventListener("pointerup", finishDrag);
  window.addEventListener("pointercancel", cancelDrag);
}
function onDragMove(event: PointerEvent) {
  if (!draggingId.value) return;
  dragShift.value = event.clientY - dragStartY;
  const origin = dragRects[dragStartIndex];
  if (!origin) return;
  const center = origin.top + origin.height / 2 + dragShift.value;
  let target = dragStartIndex;
  if (dragShift.value > 0) {
    for (let i = dragStartIndex + 1; i < dragRects.length; i++) {
      const rect = dragRects[i];
      if (rect && center > rect.top + rect.height / 2) target = i;
    }
  } else if (dragShift.value < 0) {
    for (let i = dragStartIndex - 1; i >= 0; i--) {
      const rect = dragRects[i];
      if (rect && center < rect.top + rect.height / 2) target = i;
    }
  }
  dragTargetIndex.value = target;
}
function stopDragListeners() {
  window.removeEventListener("pointermove", onDragMove);
  window.removeEventListener("pointerup", finishDrag);
  window.removeEventListener("pointercancel", cancelDrag);
}
function clearDrag() {
  stopDragListeners();
  draggingId.value = "";
  dragTargetIndex.value = -1;
  dragShift.value = 0;
  dragStartIndex = -1;
  dragRects = [];
}
function cancelDrag() {
  clearDrag();
}
function finishDrag() {
  if (!draggingId.value) return;
  const from = dragStartIndex;
  const target = dragTargetIndex.value;
  clearDrag();
  if (from < 0 || target < 0 || target === from) return;
  const ids = pendingUsers.value.map((item) => item.id);
  const moved = ids[from];
  if (!moved) return;
  const next = ids.filter((_, position) => position !== from);
  next.splice(target, 0, moved);
  void saveOrder(next);
}
async function saveOrder(next: string[]) {
  if (reorderBusy.value) return;
  const previous = pendingOrder.value;
  if (orderKey(previous) === orderKey(next)) return;
  reorderBusy.value = true;
  reorderError.value = "";
  rememberStale(orderKey(previous));
  pendingOrder.value = next;
  try {
    const result = await setUserTaskOrder(next);
    pendingOrder.value = [...result.order];
    void refreshActivity();
  } catch (caught) {
    pendingOrder.value = previous;
    staleOrders.delete(orderKey(previous));
    reorderError.value = `保存顺序失败：${errorMessage(caught)}`;
  } finally {
    reorderBusy.value = false;
  }
}
onBeforeUnmount(clearDrag);
const counts = computed(() => {
  const result: Record<Status | "all", number> = {
    all: props.data.tasks.length,
    draft: 0,
    pending: 0,
    queued: 0,
    active: 0,
    done: 0,
    cancelled: 0,
  };
  for (const task of props.data.tasks) result[task.status]++;
  return result;
});
const ordered = computed(() => recentTasks(props.data.tasks));
const visible = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase();
  return ordered.value.filter(
    (task) =>
      (filter.value === "all" || task.status === filter.value) &&
      [task.id, task.displayName, task.summary, task.owner]
        .join(" ")
        .toLocaleLowerCase()
        .includes(needle),
  );
});
const task = computed(() => visible.value.find((item) => item.id === taskId.value));
const result = computed(() => props.data.results.find((item) => item.id === checkId.value));
const latest = computed(() => props.data.results.find((item) => item.id === task.value?.checkId));
function resetFilter() {
  query.value = "";
  filter.value = "all";
}
watch([query, filter], () => {
  if (!task.value) taskId.value = "";
  queue.value?.scrollTo({ top: 0 });
});
watch(
  () => result.value?.id,
  () => details.value?.scrollTo({ top: 0 }),
);
function statusText(status: Status, expired: boolean) {
  return expired ? "租约到期，待回收" : states[status].label;
}
async function openTask(event: Event, id: string) {
  if (route.query.task) handledRequest = JSON.stringify([route.query.task, route.query.activity]);
  deepLinkMissing.value = false;
  await showTask(id, event.currentTarget as HTMLElement);
}
async function showTask(id: string, trigger?: HTMLElement) {
  taskTrigger.value = trigger;
  taskId.value = id;
  checkId.value = "";
  await nextTick();
  details.value?.scrollTo({ top: 0 });
  if (back.value?.getClientRects().length) details.value?.focus({ preventScroll: true });
}
watch(
  [() => route.query.task, () => route.query.activity, () => props.data.tasks],
  async ([id, request, tasks]) => {
    if (typeof id !== "string" || !id) {
      if (handledRequest || deepLinkMissing.value) {
        taskId.value = "";
        checkId.value = "";
      }
      handledRequest = "";
      deepLinkMissing.value = false;
      return;
    }
    const key = JSON.stringify([id, request]);
    if (key === handledRequest) return;
    if (!tasks.some((item) => item.id === id)) {
      taskId.value = "";
      checkId.value = "";
      deepLinkMissing.value = true;
      return;
    }
    handledRequest = key;
    deepLinkMissing.value = false;
    resetFilter();
    await nextTick();
    if (handledRequest !== key || JSON.stringify([route.query.task, route.query.activity]) !== key)
      return;
    const trigger = Array.from(
      queue.value?.querySelectorAll<HTMLButtonElement>("[data-queue-task-id]") ?? [],
    ).find((button) => button.dataset.queueTaskId === id);
    trigger?.scrollIntoView({ block: "nearest" });
    await showTask(id, trigger);
  },
  { immediate: true },
);
async function closeTask() {
  taskId.value = "";
  await nextTick();
  taskTrigger.value?.focus({ preventScroll: true });
}
async function openHistory(id?: string) {
  if (!id) return;
  historyTrigger.value =
    document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  checkId.value = id;
  await nextTick();
  details.value?.focus({ preventScroll: true });
}
async function closeHistory() {
  checkId.value = "";
  await nextTick();
  historyTrigger.value?.focus({ preventScroll: true });
}
</script>

<template>
  <div
    class="grid h-full min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)] text-[13px] @min-[740px]/app:grid-cols-[minmax(16rem,2fr)_minmax(0,3fr)]"
  >
    <section
      class="min-h-0 min-w-0 flex-col border-line bg-paper/65 @min-[740px]/app:border-r"
      :class="task || result ? 'hidden @min-[740px]/app:flex' : 'flex'"
      aria-label="任务队列"
    >
      <header class="shrink-0 space-y-2 border-b border-line px-2.5 py-2">
        <label
          class="field flex min-w-0 items-center gap-2 px-2 py-1.5 focus-within:ring-1 focus-within:ring-accent"
        >
          <Search :size="14" class="shrink-0 text-ink-soft" aria-hidden="true" />
          <input
            v-model="query"
            aria-label="搜索任务"
            type="search"
            class="w-full min-w-0 bg-transparent outline-none"
            placeholder="搜索任务"
          >
        </label>
        <fieldset class="flex flex-wrap gap-1" aria-label="任务状态">
          <button
            v-for="key in filters"
            :key="key"
            type="button"
            class="rounded-md px-1.5 py-1 text-xs text-ink-soft hover:bg-paper-deep focus-visible:outline-2 focus-visible:outline-accent aria-pressed:bg-accent-soft aria-pressed:font-semibold aria-pressed:text-accent"
            :aria-pressed="filter === key"
            @click="filter = key"
          >
            {{ key === "all" ? "全部" : states[key].label }}
            <span class="tabular-nums">{{ counts[key] }}</span>
          </button>
        </fieldset>
      </header>
      <p v-if="deepLinkMissing" role="status" class="shrink-0 px-3 py-2 text-xs text-ink-soft">
        尚未找到对应任务，刷新后会重试。
      </p>
      <ul v-if="visible.length" ref="queue" class="min-h-0 flex-1 space-y-0.5 overflow-auto p-1.5">
        <li v-for="item in visible" :key="item.id">
          <button
            type="button"
            class="grid min-h-10 w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left hover:bg-paper-deep focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-pressed:border-accent/25 aria-pressed:bg-accent-soft"
            :aria-pressed="task?.id === item.id"
            :data-queue-task-id="item.id"
            @click="openTask($event, item.id)"
          >
            <component
              :is="states[item.status].icon"
              :size="15"
              :class="states[item.status].color"
              aria-hidden="true"
            />
            <span class="min-w-0">
              <strong class="block truncate font-medium">{{ item.displayName || item.id }}</strong>
              <span v-if="item.summary" class="block truncate text-xs text-ink-soft">{{
                item.summary
              }}</span>
            </span>
            <span class="text-right text-[11px] text-ink-soft">
              <span
                class="block"
                :class="item.conflicts.length ? 'text-ochre' : states[item.status].color"
              >
                {{
                  item.conflicts.length
                    ? "范围冲突"
                    : statusText(item.status, leaseExpired(item, now.getTime()))
                }}
              </span>
              <time class="block tabular-nums" :datetime="item.updatedAt">{{
                formatDateTime(item.updatedAt)
              }}</time>
            </span>
          </button>
        </li>
      </ul>
      <div
        v-else
        class="grid flex-1 content-center justify-items-center gap-2 px-3 text-center text-ink-soft"
      >
        <ListTodo :size="23" aria-hidden="true" />
        <p>{{ counts.all ? "没有符合筛选的任务" : "暂无任务" }}</p>
        <AppButton v-if="counts.all" size="sm" variant="ghost" @click="resetFilter"
          >清除筛选</AppButton
        >
      </div>
      <footer
        class="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-t border-line px-2.5 py-1 text-xs text-ink-soft"
      >
        <span>{{ visible.length }} 项 · 最近更新优先</span>
        <span v-if="summary.conflicting" class="text-ochre">冲突 {{ summary.conflicting }}</span>
        <AppButton
          v-if="data.results.length"
          class="ml-auto"
          size="sm"
          variant="ghost"
          @click="openHistory(data.results[0]?.id)"
        >
          <FileCheck2 :size="14" aria-hidden="true" />
          验证记录
        </AppButton>
        <span v-if="data.invalid" class="basis-full text-ochre" role="alert"
          >已跳过 {{ data.invalid }} 条无效验证记录。</span
        >
      </footer>
    </section>
    <section
      ref="details"
      tabindex="-1"
      aria-label="任务详情"
      class="min-h-0 min-w-0 overflow-auto bg-surface/60 outline-none"
      :class="task || result ? '' : 'hidden @min-[740px]/app:block'"
    >
      <p
        v-if="editError || followupError"
        role="alert"
        class="border-b border-line px-3 py-2 text-xs text-ochre"
      >
        {{ editError || followupError }}
      </p>
      <section
        v-if="confirmTasks.length"
        aria-label="待确认的用户任务"
        class="space-y-1.5 border-b border-line bg-paper/45 px-3 py-2.5"
      >
        <div class="flex items-center gap-2 text-xs">
          <h2 class="min-w-0 font-semibold">
            待确认
            <span class="font-normal tabular-nums text-ink-soft">{{ confirmTasks.length }}</span>
            <span class="ml-1 text-[11px] font-normal text-ink-soft">确认前不进入收件箱</span>
          </h2>
          <button
            v-if="confirmSelected.length"
            type="button"
            class="ml-auto shrink-0 text-[11px] text-ink-soft hover:text-ink"
            @click="confirmSelected = []"
          >
            清除选择
          </button>
        </div>
        <ul class="max-h-48 space-y-0.5 overflow-auto" aria-label="待确认任务列表">
          <li
            v-for="item in confirmTasks"
            :key="item.id"
            class="flex min-w-0 items-center gap-1 rounded-lg border px-1 py-1"
            :class="
              confirmIndex(item.id)
                ? 'border-accent/25 bg-accent-soft'
                : 'border-transparent hover:bg-paper-deep'
            "
          >
            <button
              type="button"
              class="flex size-5 shrink-0 items-center justify-center rounded border text-[11px] tabular-nums focus-visible:outline-2 focus-visible:outline-accent"
              :class="
                confirmIndex(item.id)
                  ? 'border-accent bg-accent text-surface'
                  : 'border-line text-ink-soft hover:border-accent'
              "
              :aria-pressed="confirmIndex(item.id) > 0"
              :aria-label="
                confirmIndex(item.id)
                  ? `取消选择 ${item.displayName || item.id}（第 ${confirmIndex(item.id)} 位）`
                  : `选择 ${item.displayName || item.id}`
              "
              @click="toggleConfirmSelect(item.id)"
            >
              <template v-if="confirmIndex(item.id)">{{ confirmIndex(item.id) }}</template>
              <Check v-else :size="12" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-accent"
              :title="item.summary || item.displayName || item.id"
              @click="openTask($event, item.id)"
            >
              <strong class="block truncate text-[13px] font-medium">{{
                item.displayName || item.id
              }}</strong>
            </button>
            <button
              type="button"
              class="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-ink-soft hover:bg-paper-deep hover:text-ink disabled:opacity-40"
              :disabled="editBusy"
              @click="openEdit(item.id)"
            >
              编辑
            </button>
            <AppButton
              size="sm"
              variant="secondary"
              :disabled="confirmBusy"
              @click="confirmTasksToQueue([item.id])"
              >加入排队</AppButton
            >
          </li>
        </ul>
        <div class="flex flex-wrap items-center gap-1">
          <AppButton
            size="sm"
            variant="primary"
            :disabled="!confirmSelected.length || confirmBusy"
            title="按点击顺序批量加入排队，不重复入队，也不自动领取"
            @click="confirmTasksToQueue(confirmSelected)"
          >
            批量加入排队<template v-if="confirmSelected.length"
              >（{{ confirmSelected.length }}）</template
            >
          </AppButton>
          <span class="text-[11px] text-ink-soft">确认后进入待分配队列，不会自动领取。</span>
        </div>
        <p v-if="confirmError" role="alert" class="text-[11px] text-ochre">{{ confirmError }}</p>
      </section>
      <section
        v-if="draftTasks.length"
        aria-label="草稿用户任务"
        class="space-y-1.5 border-b border-line bg-paper/45 px-3 py-2.5"
      >
        <div class="flex items-center gap-2 text-xs">
          <h2 class="min-w-0 font-semibold">
            草稿
            <span class="font-normal tabular-nums text-ink-soft">{{ draftTasks.length }}</span>
            <span class="ml-1 text-[11px] font-normal text-ink-soft">补充需求后再确认</span>
          </h2>
        </div>
        <ul class="max-h-40 space-y-0.5 overflow-auto" aria-label="草稿任务列表">
          <li
            v-for="item in draftTasks"
            :key="item.id"
            class="flex min-w-0 items-center gap-1 rounded-lg border border-transparent px-1 py-1 hover:bg-paper-deep"
          >
            <button
              type="button"
              class="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-accent"
              :title="item.summary || item.displayName || item.id"
              @click="openTask($event, item.id)"
            >
              <strong class="block truncate text-[13px] font-medium">{{
                item.displayName || item.id
              }}</strong>
            </button>
            <button
              type="button"
              class="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-ink-soft hover:bg-paper-deep hover:text-ink disabled:opacity-40"
              :disabled="editBusy"
              @click="openEdit(item.id)"
            >
              编辑
            </button>
            <AppButton
              size="sm"
              variant="secondary"
              :disabled="confirmBusy"
              @click="confirmTasksToQueue([item.id])"
              >加入排队</AppButton
            >
          </li>
        </ul>
      </section>
      <section
        v-if="pendingUsers.length"
        aria-label="待分配的用户任务"
        class="space-y-1.5 border-b border-line bg-paper/45 px-3 py-2.5"
      >
        <div class="flex items-center gap-2 text-xs">
          <h2 class="min-w-0 font-semibold">
            待分配
            <span class="font-normal tabular-nums text-ink-soft">{{ pendingUsers.length }}</span>
            <span class="ml-1 text-[11px] font-normal text-ink-soft">拖动调整顺序 · 右键复制</span>
          </h2>
          <button
            v-if="selected.length"
            type="button"
            class="ml-auto shrink-0 text-[11px] text-ink-soft hover:text-ink"
            @click="selected = []"
          >
            清除选择
          </button>
        </div>
        <ul
          ref="pendingList"
          class="max-h-56 space-y-0.5 overflow-auto"
          :class="draggingId ? 'select-none' : ''"
          aria-label="待分配任务列表"
        >
          <li
            v-for="(item, index) in pendingUsers"
            :key="item.id"
            :data-task-id="item.id"
            :style="rowStyle(index)"
          >
            <ContextMenuRoot>
              <ContextMenuTrigger as-child>
                <div
                  class="flex min-w-0 items-center gap-1 rounded-lg border px-1 py-1"
                  :class="rowClass(item.id)"
                >
                  <button
                    type="button"
                    class="flex size-5 shrink-0 items-center justify-center rounded border text-[11px] tabular-nums focus-visible:outline-2 focus-visible:outline-accent"
                    :class="
                      selectionIndex(item.id)
                        ? 'border-accent bg-accent text-surface'
                        : 'border-line text-ink-soft hover:border-accent'
                    "
                    :aria-pressed="selectionIndex(item.id) > 0"
                    :aria-label="
                      selectionIndex(item.id)
                        ? `取消选择 ${item.displayName || item.id}（第 ${selectionIndex(item.id)} 位）`
                        : `选择 ${item.displayName || item.id}`
                    "
                    :title="
                      selectionIndex(item.id)
                        ? `已选第 ${selectionIndex(item.id)} 位`
                        : '按点击顺序选择'
                    "
                    @click="toggleSelect(item.id)"
                  >
                    <template v-if="selectionIndex(item.id)">{{
                      selectionIndex(item.id)
                    }}</template>
                    <Check v-else :size="12" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    class="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-accent"
                    :title="item.summary || item.displayName || item.id"
                    @click="openTask($event, item.id)"
                  >
                    <strong class="block truncate text-[13px] font-medium">{{
                      item.displayName || item.id
                    }}</strong>
                    <span v-if="item.summary" class="block truncate text-[11px] text-ink-soft">{{
                      item.summary
                    }}</span>
                  </button>
                  <span
                    class="flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-ink-soft hover:bg-paper-deep hover:text-ink active:cursor-grabbing"
                    title="拖动调整优先顺序"
                    aria-hidden="true"
                    @pointerdown="startDrag($event, item.id)"
                  >
                    <GripVertical :size="15" />
                  </span>
                </div>
              </ContextMenuTrigger>
              <ContextMenuPortal>
                <ContextMenuContent
                  class="z-[900] min-w-36 rounded-xl border border-line bg-surface p-1 text-sm text-ink shadow-lg"
                  :collision-padding="12"
                >
                  <ContextMenuItem
                    :disabled="!repositoryRoot"
                    class="flex min-h-8 items-center gap-2 rounded-lg px-2 outline-none data-disabled:opacity-40 data-highlighted:bg-accent-soft data-highlighted:text-accent"
                    @select="copyInstruction([item.id], '已复制，未发送')"
                  >
                    <Copy :size="14" aria-hidden="true" />
                    复制领取指令
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenuPortal>
            </ContextMenuRoot>
          </li>
        </ul>
        <div class="flex flex-wrap items-center gap-1">
          <AppButton
            size="sm"
            variant="secondary"
            :disabled="!selected.length || !repositoryRoot"
            title="按选择顺序只复制领取指令，不启动 AI"
            @click="copyInstruction(selected, `已复制所选 ${selected.length} 项，未发送`)"
          >
            <Copy :size="14" aria-hidden="true" />
            复制所选<template v-if="selected.length">（{{ selected.length }}）</template>
          </AppButton>
          <AppButton
            size="sm"
            variant="ghost"
            :disabled="!pendingUsers.length || !repositoryRoot || reorderBusy"
            title="按调整后的优先顺序复制全部待分配任务的领取指令"
            @click="
              copyInstruction(
                pendingUsers.map((item) => item.id),
                `已按优先顺序复制 ${pendingUsers.length} 项，未发送`,
              )
            "
          >
            按优先顺序领取
          </AppButton>
        </div>
        <p v-if="copyMessage" role="status" class="text-[11px] text-accent">{{ copyMessage }}</p>
        <p v-if="reorderError" role="alert" class="text-[11px] text-ochre">{{ reorderError }}</p>
        <textarea
          v-if="manualInstruction"
          aria-label="手动复制领取指令"
          class="field w-full text-xs"
          :value="manualInstruction"
          readonly
          rows="5"
        />
      </section>
      <div v-if="result" class="px-3 pb-3">
        <TaskCheckHistory
          :data="data"
          :result="result"
          @select="checkId = $event"
          @close="closeHistory"
        />
      </div>
      <template v-else-if="task">
        <header
          class="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-surface px-3 py-2"
        >
          <button
            ref="back"
            type="button"
            class="btn-quiet shrink-0 @min-[740px]/app:hidden"
            @click="closeTask"
          >
            <ChevronLeft :size="15" aria-hidden="true" />
            返回
          </button>
          <span class="text-xs font-semibold text-ink-soft">任务详情</span>
        </header>
        <TaskInspector
          :task="task"
          :latest="latest"
          :active-count="counts.active"
          :busy="busy"
          :status-label="statusText(task.status, leaseExpired(task, now.getTime()))"
          :status-color="states[task.status].color"
          :status-icon="states[task.status].icon"
          @compare="emit('compare', $event)"
          @history="openHistory"
          @edit="openEdit"
          @followup="openFollowUp"
        />
      </template>
      <div
        v-else-if="!pendingUsers.length && !confirmTasks.length && !draftTasks.length"
        class="grid h-full content-center justify-items-center gap-2 p-4 text-center text-ink-soft"
      >
        <ListTodo :size="26" aria-hidden="true" />
        <p>选择一项任务查看详情</p>
      </div>
      <p v-else class="px-3 py-5 text-center text-xs text-ink-soft">选择左侧任务查看详情</p>
    </section>
  </div>
</template>
