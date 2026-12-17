import { useEventListener, useMutationObserver, useResizeObserver } from "@vueuse/core";
import { inject, onBeforeUnmount, onMounted, type Ref, ref, useTemplateRef, watch } from "vue";
import { browserAddress, browserRect } from "@/lib/browserAddress";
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
  location.origin === "http://127.0.0.1:4321" ||
  (import.meta.env.DEV && location.origin === "http://127.0.0.1:4311");
const bridge =
  onWorkbenchOrigin && window.top === window
    ? (window as Window & { __TAURI__?: Bridge }).__TAURI__
    : undefined;

// 工作台只有一个浏览器实例。串行派发，避免前一次关闭与下一次打开交错。
let pending = Promise.resolve();
function send(action: string, args: Record<string, unknown> = {}) {
  const task = pending.then(async () => {
    await bridge?.core.invoke("browser_action", { action, ...args });
  });
  pending = task.catch(() => {});
  return task;
}

export function useEmbeddedBrowser(address: Ref<string>) {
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
  let unlisten: (() => void) | undefined;

  function area() {
    if (!active.value || !visible.value || document.hidden || !viewport.value) return;
    if (document.querySelector("[data-app-switcher],[aria-label='快捷键检查状态']") || hasOverlay())
      return;
    // 自由窗口可能局部拖出桌面，原生区域不能遮住状态栏和 Dock。
    const workspace = viewport.value.closest("main")?.getBoundingClientRect();
    const dock = document.querySelector("[data-app-dock]")?.parentElement?.getBoundingClientRect();
    return browserRect(
      viewport.value.getBoundingClientRect(),
      innerWidth,
      Math.min(innerHeight, workspace?.bottom ?? innerHeight, dock?.top ?? innerHeight),
      devicePixelRatio,
      workspace?.top,
    );
  }
  function schedule() {
    if (stopped || !launched.value || frame || updating || opening) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      void sync();
    });
  }
  // 原生子窗口不受 DOM z-index 约束。飞入、切换、遮挡时先隐藏，不销毁会话。
  async function sync() {
    if (stopped || !launched.value || updating || opening) return;
    const moving = viewport.value
      ?.closest("[data-window]")
      ?.getAnimations()
      .some((a) => a.playState === "running");
    if (moving) schedule();
    const rect = !home.value && !moving ? area() : undefined;
    const next = rect?.join(",") ?? "";
    if (next === last) return;
    updating = true;
    try {
      await (rect ? send("layout", { rect }) : send("hide"));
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
      await send("open_embedded", { address: url.href, rect });
      if (stopped) return;
      home.value = false;
      launched.value = shown.value = true;
      last = rect.join(",");
    } finally {
      opening = false;
      void sync();
    }
  }

  if (bridge) {
    onMounted(async () => {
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
    useEventListener(window, "resize", schedule);
    useEventListener(document, "visibilitychange", sync);
    useMutationObserver(
      document.body,
      () => {
        if (launched.value && active.value && visible.value) void sync();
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
  return { bridge, error, shown, home, launched, navigate, control };
}
