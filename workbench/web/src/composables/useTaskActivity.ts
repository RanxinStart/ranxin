import {
  createSharedComposable,
  useDocumentVisibility,
  useEventListener,
  useIntervalFn,
} from "@vueuse/core";
import { onScopeDispose, ref, watch } from "vue";
import { errorMessage, fetchActivity } from "@/api";
import type { ActivityDto } from "@/types/aiTasks";

export const useTaskActivity = createSharedComposable(() => {
  const activity = ref<ActivityDto>();
  const activityError = ref("");
  const visibility = useDocumentVisibility();
  let pending: Promise<void> | undefined;
  let eventSource: EventSource | undefined;
  let queuedRefresh = false;
  const live = ref(false);

  function refreshActivity() {
    if (!pending) {
      pending = fetchActivity()
        .then((result) => {
          activity.value = result;
          activityError.value = "";
        })
        .catch((error) => {
          activity.value = undefined;
          activityError.value = errorMessage(error);
        })
        .finally(() => {
          pending = undefined;
        });
    }
    return pending;
  }

  function poll() {
    if (visibility.value === "visible") void refreshActivity();
  }

  function change() {
    if (queuedRefresh) return;
    queuedRefresh = true;
    // 若请求已经在途，等它结束再读取，避免吞掉刚提交的变更。
    void Promise.resolve(pending).then(() => {
      queuedRefresh = false;
      poll();
    });
  }

  function stopStream() {
    eventSource?.close();
    eventSource = undefined;
    live.value = false;
  }

  function connect() {
    if (visibility.value !== "visible") {
      stopStream();
      return;
    }
    if (!eventSource || eventSource.readyState === EventSource.CLOSED) {
      stopStream();
      eventSource = new EventSource("/api/baselines/activity-events");
      eventSource.addEventListener("queue", () => {
        live.value = true;
        change();
      });
      eventSource.onerror = () => {
        live.value = false;
      };
    }
    poll();
  }

  // 新队列增量即发；低频刷新仍涵盖独立产生的 Git 检查记录。
  useIntervalFn(() => {
    if (!live.value) poll();
  }, 4000);
  useIntervalFn(connect, 30000);
  useEventListener("focus", connect);
  watch(visibility, connect, { immediate: true });
  onScopeDispose(stopStream);
  return { activity, activityError, refreshActivity };
});
