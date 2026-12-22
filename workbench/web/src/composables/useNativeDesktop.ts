import { DESKTOP_ORIGIN, DEV_UI_ORIGIN } from "@shared/ports";
import { useEventListener, useIntervalFn, useMutationObserver } from "@vueuse/core";
import { computed, onBeforeUnmount, onMounted, type Ref, ref, watch } from "vue";
import type { DockItem } from "@/components/desktop/desktopApps";
import { hasSwitchTarget, switchOrder, useSwitchSession } from "@/lib/appSwitcher";
import { createSwitchProbe, type parseSwitchProbe } from "@/lib/switchProbe";
import type { RequestWindow } from "@/lib/windowCommands";

// 只描述桌面壳开放的最小接口，不向内容窗口转发原生命令。
interface NativeWindow {
  onFocusChanged(callback: (event: { payload: boolean }) => void): Promise<() => void>;
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  isMaximized(): Promise<boolean>;
  startDragging(): Promise<void>;
  close(): Promise<void>;
}
interface DesktopBridge {
  window: { getCurrentWindow(): NativeWindow };
  core: {
    invoke(name: "set_switch_enabled", args: { enabled: boolean }): Promise<boolean>;
    invoke(name: "switch_probe", args: { active?: boolean; details: true }): Promise<unknown>;
  };
  event: {
    listen(
      name: "workbench-switch" | "workbench-switch-status",
      onEvent: (event: { payload: unknown }) => void,
    ): Promise<() => void>;
  };
}

const modalSelector =
  "dialog[open],[role=dialog],[role=alertdialog],[data-reka-popper-content-wrapper]";
export function hasOverlay() {
  // 工作台最小化或窄屏隐藏时保留 App 组件；不能把它们的隐藏弹层算成当前弹层。
  return [...document.querySelectorAll(modalSelector)].some(
    (layer) =>
      !layer.closest("[inert],[hidden],[aria-hidden=true]") &&
      layer.getClientRects().length > 0 &&
      getComputedStyle(layer).visibility === "visible",
  );
}

function isEditing(target: EventTarget | null | undefined) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      !!target.closest("input,textarea,select,[role=textbox],[role=combobox]"))
  );
}

export function useNativeDesktop(
  items: Ref<DockItem[]>,
  recent: () => readonly string[],
  requestWindow: RequestWindow,
) {
  // 正式宿主也可运行 Vite；是否有窗口能力由宿主和主窗口来源共同决定。
  const desktopOrigin =
    location.origin === DESKTOP_ORIGIN ||
    (import.meta.env.DEV && location.origin === DEV_UI_ORIGIN);
  const bridge =
    window.top === window && desktopOrigin
      ? (window as Window & { __TAURI__?: DesktopBridge }).__TAURI__
      : undefined;
  const native = bridge?.window.getCurrentWindow();
  const maximized = ref(false);
  const warning = ref("");
  const switchReady = ref(false);
  const diagnosticsOpen = ref(false);
  const lastChord = ref("");
  const nativeState = ref("未就绪");
  const probeStatus = ref<ReturnType<typeof parseSwitchProbe>>({});
  const probe = bridge
    ? createSwitchProbe(
        (args) => bridge.core.invoke("switch_probe", args),
        (status) => {
          probeStatus.value = status;
        },
      )
    : undefined;
  const checks = ref({ focus: false, modal: false, editing: false });
  function updateChecks() {
    checks.value = {
      focus: !document.hidden && document.hasFocus(),
      modal: hasOverlay(),
      editing: isEditing(document.activeElement),
    };
  }
  const diagnosticPoll = useIntervalFn(
    () => {
      updateChecks();
      void probe?.poll();
    },
    250,
    { immediate: false },
  );
  function setDiagnosticsOpen(open: boolean) {
    diagnosticsOpen.value = open;
    void probe?.setActive(open);
    lastChord.value = "";
    if (open) {
      updateChecks();
      diagnosticPoll.resume();
    } else diagnosticPoll.pause();
  }
  function reportChord(result: string) {
    if (diagnosticsOpen.value) lastChord.value = result;
  }

  const current = computed(() => items.value.find((item) => item.target?.active)?.app.path);
  const ids = computed(() => {
    const order = recent();
    return switchOrder(
      items.value.map((item) => item.app.path),
      current.value ? [current.value, ...order] : order,
    );
  });
  const session = useSwitchSession(
    () => ids.value,
    () => current.value,
    (id) => {
      if (document.hidden || !document.hasFocus() || hasOverlay()) return;
      const item = items.value.find((item) => item.app.path === id);
      const target = item?.target;
      if (!target) return;
      if (target.active) {
        reportChord("Alt+Tab：已确认当前窗口");
        return;
      }
      reportChord("Alt+Tab：已执行内部切换");
      requestWindow({ type: "activate", id: target.id });
    },
  );
  const { selected, candidates, selectSwitch, commitSwitch } = session;
  function cancel() {
    session.cancel();
  }
  function drag(event: MouseEvent) {
    if (native && event.button === 0 && event.detail === 1) void native.startDragging();
  }
  if (bridge && native) {
    const ready = ref(false);
    const visible = ref(!document.hidden);
    const overlay = ref(hasOverlay());
    const enabled = computed(
      () => ready.value && visible.value && !overlay.value && hasSwitchTarget(ids.value),
    );
    const failed = "Alt+Tab 不可用，已保留系统切换";
    let stopped = false;
    let unsubscribe: (() => void) | undefined;
    let unlistenStatus: (() => void) | undefined;
    let unlistenFocus: (() => void) | undefined;
    let request = 0;
    let syncing = false;

    function switcherKey(event: KeyboardEvent) {
      if (!event.isTrusted || event.isComposing || event.ctrlKey || event.metaKey) return;
      if (event.altKey && event.key === "Tab") {
        reportChord("Alt+Tab：到达网页，未由原生接管");
        return;
      }
      if (!selected.value || !["Escape", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.key === "Escape") cancel();
      else session.step(event.key === "ArrowLeft");
    }

    function receive({ payload }: { payload: unknown }) {
      if (!enabled.value || hasOverlay() || payload === "cancel") {
        session.cancel();
        return;
      }
      if (payload === "commit") {
        session.commitSwitch();
      } else if (payload === "next" || payload === "previous") {
        // 原生端已核对前台工作台 HWND。焦点可以在同窗口的子 WebView2 内。
        if (document.hidden) return;
        reportChord("Alt+Tab：原生已接管，收到切换事件");
        session.step(payload === "previous");
      }
    }
    function status({ payload }: { payload: unknown }) {
      if (!enabled.value) return;
      switchReady.value = payload === "ready";
      nativeState.value =
        payload === "ready" ? "已注册" : payload === "failed" ? "注册失败" : "等待前台";
      warning.value = payload === "failed" ? failed : "";
      if (!switchReady.value) session.cancel();
    }

    function syncMaximized() {
      void native?.isMaximized().then((value) => {
        maximized.value = value;
      });
    }
    function hide() {
      visible.value = false;
      cancel();
    }
    function syncOverlay() {
      overlay.value = hasOverlay();
      if (overlay.value && selected.value) cancel();
    }
    function restore() {
      syncOverlay();
      visible.value = !document.hidden;
    }
    // 这里仅声明应用是否允许切换；实际前台/后台以 Win32 顶层窗口归属为准。
    async function reconcile() {
      ++request;
      if (!enabled.value) {
        switchReady.value = false;
        nativeState.value = "未启用";
        warning.value = "";
        cancel();
      }
      if (syncing) return;
      syncing = true;
      try {
        for (;;) {
          const current = request;
          const desired = enabled.value;
          const ok = await bridge?.core
            .invoke("set_switch_enabled", { enabled: desired })
            .catch(() => false);
          // 在途请求不能覆盖失焦、关闭、弹层或快速恢复产生的新状态。
          if (current !== request) continue;
          // Worker 成功创建不等于 Win32 钩子成功安装，等原生状态事件再显示就绪。
          if (!desired || !ok) switchReady.value = false;
          if (desired && !ok) {
            nativeState.value = "不可用";
            warning.value = failed;
          }
          break;
        }
      } finally {
        syncing = false;
      }
    }
    function restoreNative() {
      const wasEnabled = enabled.value;
      restore();
      if (wasEnabled && enabled.value) void reconcile();
    }
    watch(enabled, reconcile, { flush: "sync" });
    watch(ids, session.syncOpenItems, { flush: "sync" });
    useEventListener(window, "keydown", switcherKey, { capture: true });
    useEventListener(window, "focus", restoreNative);
    useEventListener(window, "pointerdown", () => {
      if (!switchReady.value && !syncing) restoreNative();
    });
    useEventListener(window, "blur", cancel);
    useEventListener(window, "pagehide", hide);
    useEventListener(window, "pageshow", restore);
    useEventListener(window, "resize", syncMaximized);
    useEventListener(document, "visibilitychange", () => (document.hidden ? hide() : restore()));
    useMutationObserver(document.body, syncOverlay, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open", "role", "hidden", "inert", "aria-hidden", "data-state"],
    });
    onMounted(async () => {
      syncMaximized();
      try {
        const stop = await bridge.event.listen("workbench-switch", receive);
        if (stopped) return stop();
        unsubscribe = stop;
        const stopStatus = await bridge.event.listen("workbench-switch-status", status);
        if (stopped) return stopStatus();
        unlistenStatus = stopStatus;
        const stopFocus = await native.onFocusChanged(({ payload }) => {
          if (payload) restoreNative();
          // 同一 HWND 的子 WebView 把焦点交回主页面时，Tauri 的失焦通知可能晚于 next。
          // 真正离开工作台仍由页面 blur 和 Win32 前台状态立即取消切换。
          else if (!document.hasFocus()) cancel();
        });
        if (stopped) return stopFocus();
        unlistenFocus = stopFocus;
        restore();
        ready.value = true;
      } catch {
        nativeState.value = "不可用";
        warning.value = failed;
      }
    });
    onBeforeUnmount(() => {
      if (diagnosticsOpen.value) setDiagnosticsOpen(false);
      cancel();
      stopped = true;
      ready.value = false;
      unlistenStatus?.();
      unlistenFocus?.();
      unsubscribe?.();
    });
  }
  return {
    native,
    drag,
    maximized,
    selected,
    ids,
    candidates,
    selectSwitch,
    commitSwitch,
    probeStatus,
    cancel,
    warning,
    switchReady,
    diagnosticsOpen,
    setDiagnosticsOpen,
    checks,
    lastChord,
    nativeState,
  };
}
