import { DESKTOP_ORIGIN, DEV_UI_ORIGIN } from "@shared/ports";
import { useEventListener, useMutationObserver, useResizeObserver } from "@vueuse/core";
import { inject, onBeforeUnmount, onMounted, type Ref, ref, useTemplateRef, watch } from "vue";
import { browserAddress, browserMask, browserRect } from "@/lib/browserAddress";
import { hasOverlay } from "./useNativeDesktop";

type Bridge = {
  core: { invoke(name: "browser_action", args: Record<string, unknown>): Promise<unknown> };
  event: {
    listen(
      name: "browser-location",
      callback: (e: { payload: unknown }) => void,
    ): Promise<() => void>;
  };
};
const onWorkbenchOrigin =
  location.origin === DESKTOP_ORIGIN || (import.meta.env.DEV && location.origin === DEV_UI_ORIGIN);
export const embeddedBridge =
  onWorkbenchOrigin && window.top === window
    ? (window as Window & { __TAURI__?: Bridge }).__TAURI__
    : undefined;

// 所有子视图共用队列；先关闭/隐藏旧视图，再挂载当前视图。
let pending = Promise.resolve();
export function useEmbeddedBrowser(address: Ref<string>, preview?: string) {
  const bridge = embeddedBridge;
  function send(action: string, args: Record<string, unknown> = {}) {
    const task = pending.then(async () => {
      await bridge?.core.invoke("browser_action", { action, preview, ...args });
    });
    pending = task.catch(() => {});
    return task;
  }
  const viewport = useTemplateRef<HTMLElement>("viewport");
  const active = inject<Ref<boolean>>("v5WindowActive", ref(true));
  const visible = inject<Ref<boolean>>("v5WindowVisible", ref(true));
  const launched = ref(false);
  const error = ref("");
  const shown = ref(false);
  const home = ref(true);
  let stopped = false,
    updating = false,
    opening = false;
  let frame = 0;
  let last = "";
  let lastBounds = "";
  let unlisten: (() => void) | undefined;

  function area() {
    if (!active.value || !visible.value || document.hidden || !viewport.value) return;
    if (document.querySelector("[aria-label='快捷键检查状态']") || hasOverlay()) return;
    const rect = browserRect(
      viewport.value.getBoundingClientRect(),
      innerWidth,
      innerHeight,
      devicePixelRatio,
    );
    if (!rect) return;
    const dock = [
      ...document.querySelectorAll(
        "[data-app-dock],[data-dock-tooltip],[data-workspace-status],[data-app-switcher]",
      ),
    ].flatMap((el) => {
      // 提示跟随 CSS 位移；动画结束后停止逐帧测量，不让遮罩停在首帧。
      if (
        el.hasAttribute("data-dock-tooltip") &&
        el.getAnimations().some((a) => a.playState === "running")
      )
        schedule();
      const radius = Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
      return browserMask(rect, el.getBoundingClientRect(), devicePixelRatio, radius);
    });
    return { rect, dock };
  }
  function schedule() {
    if (stopped || !launched.value || frame || updating || opening) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      void sync();
    });
  }
  // 选择器只裁出面板交叠处，不让整张网页闪退。真正隐藏窗口时不销毁会话。
  async function sync() {
    if (stopped || !launched.value || updating || opening) return;
    const moving = viewport.value
      ?.closest("[data-window]")
      ?.getAnimations()
      .some((a) => a.playState === "running");
    if (moving) schedule();
    const rect = !home.value && !moving ? area() : undefined;
    const next = rect ? JSON.stringify(rect) : "";
    if (next === last) return;
    updating = true;
    try {
      const nextBounds = rect ? JSON.stringify(rect.rect) : "";
      if (!rect) await send("hide");
      else if (shown.value && nextBounds === lastBounds) await send("mask", { dock: rect.dock });
      else await send("layout", rect);
      lastBounds = nextBounds;
      last = next;
      shown.value = !!rect;
    } catch (reason) {
      error.value = String(reason);
      launched.value = shown.value = false;
      home.value = true;
      await send("close").catch(() => {});
    } finally {
      updating = false;
      if (document.hidden && last) void sync();
      else schedule();
    }
  }

  async function navigate(url: URL) {
    const rect = area();
    if (!rect) throw new Error("请先切换到浏览器窗口。");
    opening = true;
    try {
      await send(preview ? "open_preview" : "open_embedded", { address: url.href, ...rect });
      if (stopped) return;
      home.value = false;
      launched.value = shown.value = true;
      last = JSON.stringify(rect);
      lastBounds = JSON.stringify(rect.rect);
    } finally {
      opening = false;
      void sync();
    }
  }

  if (bridge) {
    onMounted(async () => {
      if (preview) return;
      const stop = await bridge.event
        .listen("browser-location", ({ payload }) => {
          const url = typeof payload === "string" && browserAddress(payload);
          if (url && !document.querySelector("[data-browser-app] input:focus"))
            address.value = url.href;
        })
        .catch(() => undefined);
      if (stopped) stop?.();
      else unlisten = stop;
    });
    watch([active, visible, home], sync, { flush: "post" });
    useResizeObserver(viewport, schedule);
    useResizeObserver(() => document.querySelector("[data-app-dock]"), schedule);
    useEventListener(window, "resize", schedule);
    useEventListener(document, "visibilitychange", sync);
    useEventListener(document, "transitionrun", (event) => {
      if (!launched.value || !active.value || !visible.value) return;
      if (event.target instanceof Element && event.target.hasAttribute("data-dock-tooltip"))
        schedule();
    });
    useMutationObserver(
      document.body,
      () => {
        if (launched.value && active.value && visible.value) schedule();
      },
      {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["open", "role", "inert", "hidden", "aria-hidden", "data-state", "style"],
      },
    );
    onBeforeUnmount(() => {
      stopped = true;
      cancelAnimationFrame(frame);
      unlisten?.();
      if (launched.value || opening) void send("close").catch(() => {});
    });
  }
  async function control(action: "back" | "forward" | "reload") {
    home.value = false;
    await send(action);
  }
  function openSystemBrowser() {
    return send("open_current_system");
  }
  // 从其他 App 打开时先等窗口入场与遮挡结束，避免让原生区域在飞入动画中闪现。
  function whenVisible(callback: () => void) {
    let check = 0;
    const run = () => {
      if (stopped) return;
      if (
        !area() ||
        viewport.value
          ?.closest("[data-window]")
          ?.getAnimations()
          .some((a) => a.playState === "running")
      ) {
        check = requestAnimationFrame(run);
      } else callback();
    };
    check = requestAnimationFrame(run);
    return () => cancelAnimationFrame(check);
  }
  return {
    bridge,
    error,
    shown,
    home,
    launched,
    navigate,
    control,
    openSystemBrowser,
    whenVisible,
  };
}
