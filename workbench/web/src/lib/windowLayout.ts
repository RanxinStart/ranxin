import type { Frame, Mode } from "@/composables/useWorkspace";

export const WORKSPACE_STATUS_HEIGHT = 32;

export function layoutMode(mode: unknown): Mode {
  return mode === "full" || mode === "left" || mode === "right" ? mode : "free";
}

export function maximizeWindowPatch(
  frame: Pick<Frame, "mode" | "beforeMaximize">,
): Pick<Frame, "mode" | "beforeMaximize"> {
  return frame.mode === "full"
    ? { mode: frame.beforeMaximize ?? "free", beforeMaximize: undefined }
    : { mode: "full", beforeMaximize: frame.mode };
}

export type Box = Pick<Frame, "x" | "y" | "w" | "h">;
export type SnapSide = "left" | "right";
export const isSnapSide = (mode: unknown): mode is SnapSide => mode === "left" || mode === "right";
export type WindowSize = Readonly<Pick<Box, "w" | "h">>;
type Area = WindowSize;
export type ResizeDirection = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const MIN_WINDOW_WIDTH = 460;
const MIN_WINDOW_HEIGHT = 320;
const NORMAL_WINDOW_INSET = 24;

function normalWindowLimit(size: number) {
  return Math.min(size, Math.max(1, size - NORMAL_WINDOW_INSET));
}

// 左右贴齐写入真实几何；只有未编辑的贴齐保留撤销点。
export function snapWindowBox(side: SnapSide, screen: Area): Box {
  const half = Math.floor(screen.w / 2);
  return {
    x: side === "left" ? 0 : half,
    y: 0,
    w: side === "left" ? half : screen.w - half,
    h: screen.h,
  };
}

export function readWindowBox(value: unknown): Box | undefined {
  if (!value || typeof value !== "object") return;
  const { x, y, w, h } = value as Partial<Box>;
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof w !== "number" ||
    typeof h !== "number"
  )
    return;
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return;
  return { x, y, w, h };
}

export function recoverWindowLayout(
  mode: Mode,
  beforeMaximize: unknown,
  beforeSnap: unknown,
  persisted: Box,
  original: Box,
  screen: Area,
): Box & Pick<Frame, "beforeSnap"> {
  const side = isSnapSide(mode)
    ? mode
    : mode === "full" && isSnapSide(beforeMaximize)
      ? beforeMaximize
      : undefined;
  if (!side) return { ...original, beforeSnap: undefined };
  const saved = readWindowBox(beforeSnap);
  // 旧版贴齐只保存自由窗口框，新版则保存真实贴齐框及撤销点。
  return saved
    ? { ...persisted, beforeSnap: saved }
    : { ...snapWindowBox(side, screen), beforeSnap: original };
}

export function normalWindowBox(frame: Box & { beforeSnap?: Box }): Box {
  const { x, y, w, h } = frame.beforeSnap ?? frame;
  return { x, y, w, h };
}

export function snapWindowPatch(
  frame: Pick<Frame, "mode" | "beforeSnap" | "x" | "y" | "w" | "h">,
  side: SnapSide,
  screen: Area,
  toggle = true,
): Partial<Frame> {
  const original = normalWindowBox(frame);
  if (toggle && frame.mode === side)
    return { ...original, mode: "free", beforeSnap: undefined, beforeMaximize: undefined };
  return {
    ...snapWindowBox(side, screen),
    mode: side,
    beforeSnap: original,
    beforeMaximize: undefined,
  };
}

export function freeWindowPatch(box: Box): Partial<Frame> {
  return { ...box, mode: "free", beforeSnap: undefined, beforeMaximize: undefined };
}

// 从贴齐或最大化拖出时，在指针附近恢复原始大小；后续移动使用同一锚点。
export function restoreDragBox(
  frame: Box & { beforeSnap?: Box },
  shown: Box,
  pointer: { x: number; y: number },
  screen: Area,
): Box {
  const restored = visibleWindowBox(normalWindowBox(frame), screen);
  const fraction = clamp((pointer.x - shown.x) / Math.max(1, shown.w), 0, 1);
  return {
    ...restored,
    x: Math.round(pointer.x - restored.w * fraction),
    y: Math.round(pointer.y - clamp(pointer.y - shown.y, 0, 40)),
  };
}

// 小窗快捷键回到自由窗口，保留原来的锚点，并把整窗挪进可用空间。
export function compactWindowPatch(
  frame: Pick<Frame, "x" | "y">,
  compact: WindowSize,
  screen: Area,
): Pick<Frame, "x" | "y" | "w" | "h" | "mode" | "beforeMaximize" | "beforeSnap"> {
  const maxWidth = normalWindowLimit(screen.w);
  const w = clamp(Math.round(compact.w), Math.min(MIN_WINDOW_WIDTH, maxWidth), maxWidth);
  const h = clamp(Math.round(compact.h), Math.min(MIN_WINDOW_HEIGHT, screen.h), screen.h);
  return {
    w,
    h,
    x: clamp(frame.x, 0, screen.w - w),
    y: clamp(frame.y, 0, screen.h - h),
    mode: "free",
    beforeMaximize: undefined,
    beforeSnap: undefined,
  };
}

// 首次开窗使用当前的有效像素；有已保存位置时由调用方恢复，不覆盖它。
export function defaultWindowBox(screen: Area, count: number): Box {
  const { w, h } = screen;
  const offset = (count % 5) * 22;
  const wideLimit = w >= 1920 && w > h * 2 ? Math.min(1960, Math.max(1560, h * 1.48)) : 1560;
  const heightLimit = h > w * 1.24 ? 1120 : h;
  const width = Math.min(
    normalWindowLimit(w),
    Math.max(940, Math.min(Math.round(w * 0.88), Math.round(wideLimit))),
  );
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
  const maxWidth = normalWindowLimit(screen.w);
  const w =
    west || direction.includes("e")
      ? clamp(start.w + (west ? -delta.x : delta.x), Math.min(MIN_WINDOW_WIDTH, maxWidth), maxWidth)
      : Math.min(start.w, maxWidth);
  const h = north
    ? Math.max(MIN_WINDOW_HEIGHT, start.h - Math.max(delta.y, -start.y))
    : direction.includes("s")
      ? Math.max(MIN_WINDOW_HEIGHT, start.h + delta.y)
      : start.h;
  // 从左或上缩放时以原来的右边或下边为锚；最小尺寸处也不移动锚点。
  return { x: west ? right - w : start.x, y: north ? bottom - h : start.y, w, h };
}

// 允许窗口部分出屏，但保留可拖动的标题栏。不覆盖保存的原始尺寸和位置。
export function visibleWindowBox(frame: Box, screen: Pick<Box, "w" | "h">, snapped = false): Box {
  const w = snapped
    ? Math.min(screen.w, frame.w)
    : Math.min(normalWindowLimit(screen.w), Math.max(MIN_WINDOW_WIDTH, frame.w));
  const h = snapped ? Math.min(screen.h, frame.h) : Math.max(MIN_WINDOW_HEIGHT, frame.h);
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
