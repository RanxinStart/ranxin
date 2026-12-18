import type { Frame, Mode } from "@/composables/useWorkspace";

export const WORKSPACE_STATUS_HEIGHT = 32;

export function layoutMode(mode: unknown): Mode {
  return mode === "full" || mode === "left" || mode === "right" ? mode : "free";
}

export function windowModePatch(
  frame: Pick<Frame, "mode" | "beforeMaximize">,
  next: Mode,
): Pick<Frame, "mode" | "beforeMaximize"> {
  if (next === "full") {
    return frame.mode === "full"
      ? { mode: frame.beforeMaximize ?? "free", beforeMaximize: undefined }
      : { mode: "full", beforeMaximize: frame.mode };
  }
  return { mode: frame.mode === next ? "free" : next, beforeMaximize: undefined };
}

type Box = Pick<Frame, "x" | "y" | "w" | "h">;
export type WindowSize = Readonly<Pick<Box, "w" | "h">>;
type Area = WindowSize;
export type ResizeDirection = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const MIN_WINDOW_WIDTH = 460;
const MIN_WINDOW_HEIGHT = 320;

// 小窗快捷键回到自由窗口，保留原来的锚点，并把整窗挪进可用空间。
export function compactWindowPatch(
  frame: Pick<Frame, "x" | "y">,
  compact: WindowSize,
  screen: Area,
): Pick<Frame, "x" | "y" | "w" | "h" | "mode" | "beforeMaximize"> {
  const w = clamp(Math.round(compact.w), Math.min(MIN_WINDOW_WIDTH, screen.w), screen.w);
  const h = clamp(Math.round(compact.h), Math.min(MIN_WINDOW_HEIGHT, screen.h), screen.h);
  return {
    w,
    h,
    x: clamp(frame.x, 0, screen.w - w),
    y: clamp(frame.y, 0, screen.h - h),
    mode: "free",
    beforeMaximize: undefined,
  };
}

// 首次开窗使用当前的有效像素；有已保存位置时由调用方恢复，不覆盖它。
export function defaultWindowBox(screen: Area, count: number): Box {
  const { w, h } = screen;
  const offset = (count % 5) * 22;
  const wideLimit = w >= 1920 && w > h * 2 ? Math.min(1960, Math.max(1560, h * 1.48)) : 1560;
  const heightLimit = h > w * 1.24 ? 1120 : h;
  const width = Math.min(w, Math.max(940, Math.min(Math.round(w * 0.88), Math.round(wideLimit))));
  const height = Math.min(h, heightLimit, Math.max(590, Math.round(h * 0.91)));
  return {
    x: Math.min(w - width, Math.max(0, Math.round((w - width) / 2) + offset - 30)),
    y: Math.min(h - height, Math.max(0, Math.round((h - height) / 2) + offset - 18)),
    w: width,
    h: height,
  };
}

export function resizeWindowBox(
  start: Box,
  direction: ResizeDirection,
  delta: { x: number; y: number },
  screen: Area,
): Box {
  const west = direction.includes("w");
  const north = direction.includes("n");
  const right = start.x + start.w;
  const bottom = start.y + start.h;
  const w =
    west || direction.includes("e")
      ? clamp(start.w + (west ? -delta.x : delta.x), Math.min(MIN_WINDOW_WIDTH, screen.w), screen.w)
      : start.w;
  const h =
    north || direction.includes("s")
      ? clamp(
          start.h + (north ? -delta.y : delta.y),
          Math.min(MIN_WINDOW_HEIGHT, screen.h),
          north ? Math.min(screen.h, bottom) : screen.h,
        )
      : start.h;
  // 从左或上缩放时以原来的右边或下边为锚；最小尺寸处也不移动锚点。
  return { x: west ? right - w : start.x, y: north ? bottom - h : start.y, w, h };
}

// 允许窗口部分出屏，但保留可拖动的标题栏。不覆盖保存的原始尺寸和位置。
export function visibleWindowBox(frame: Box, screen: Pick<Box, "w" | "h">): Box {
  const w = Math.min(screen.w, Math.max(MIN_WINDOW_WIDTH, frame.w));
  const h = Math.min(screen.h, Math.max(MIN_WINDOW_HEIGHT, frame.h));
  const grip = Math.min(112, Math.floor(w / 2));
  return {
    x: clamp(frame.x, -w + grip, screen.w - grip),
    y: clamp(frame.y, 0, Math.max(0, screen.h - 48)),
    w,
    h,
  };
}

export function desktopWindows(
  frames: readonly Pick<Frame, "id" | "minimized">[],
  closing: ReadonlySet<string>,
) {
  return frames
    .filter((frame) => !frame.minimized && !closing.has(frame.id))
    .map((frame) => frame.id);
}
