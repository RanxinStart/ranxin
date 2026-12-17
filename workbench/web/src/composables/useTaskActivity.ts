import {
  createSharedComposable,
  useDocumentVisibility,
  useEventListener,
  useIntervalFn,
} from "@vueuse/core";
import { ref, watch } from "vue";
import { errorMessage, fetchActivity } from "@/api";
import type { ActivityDto } from "@/types/aiTasks";

export const useTaskActivity = createSharedComposable(() => {
  const activity = ref<ActivityDto>();
  const activityError = ref("");
  const visibility = useDocumentVisibility();
  let pending: Promise<void> | undefined;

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

  // 桌面与任务 App 共享一次拉取；项目图仍在自己的低频刷新周期。
  useIntervalFn(poll, 4000);
  useEventListener("focus", poll);
  watch(visibility, poll, { immediate: true });
  return { activity, activityError, refreshActivity };
});
