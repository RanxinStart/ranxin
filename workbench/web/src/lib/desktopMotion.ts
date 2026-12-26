import type { Frame } from "@/composables/useWorkspace";

export function pauseDesktopScene(
  visibility: DocumentVisibilityState,
  focus: boolean,
  phone: boolean,
  frames: readonly Pick<Frame, "mode" | "minimized">[],
) {
  return (
    visibility !== "visible" ||
    focus ||
    frames.some((frame) => !frame.minimized && (phone || frame.mode === "full"))
  );
}

// 布局不变时，Dock 可能已请求下一帧，不再重复挂计时器。
export function browserRefreshMode(eligible: boolean, moving: boolean, framePending: boolean) {
  if (!eligible || framePending) return "stop";
  return moving ? "frame" : "idle";
}
