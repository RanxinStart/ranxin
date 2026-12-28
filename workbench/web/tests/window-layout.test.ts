import { expect, test } from "bun:test";
import {
  type Box,
  compactWindowPatch,
  defaultWindowBox,
  desktopWindows,
  freeWindowPatch,
  maximizeWindowPatch,
  type ResizeDirection,
  recoverWindowLayout,
  resizeWindowBox,
  restoreDragBox,
  snapWindowBox,
  snapWindowPatch,
  visibleWindowBox,
} from "../src/lib/windowLayout";

test("maximizing a tiled window and restoring returns to its original tile", () => {
  const full = maximizeWindowPatch({ mode: "left" });
  expect(full).toEqual({ mode: "full", beforeMaximize: "left" });
  expect(maximizeWindowPatch(full).mode).toBe("left");
  expect(maximizeWindowPatch({ mode: "full" }).mode).toBe("free");
});

test("compact action exits maximized or tiled state and clears the previous mode", () => {
  const screen = { w: 1200, h: 760 };
  const requested = { w: 720, h: 480 };
  for (const mode of ["free", "full", "left", "right"] as const) {
    const frame = { x: 80, y: 60, mode, beforeMaximize: "left" as const };
    expect(compactWindowPatch(frame, requested, screen)).toEqual({
      w: 720,
      h: 480,
      x: 80,
      y: 60,
      mode: "free",
      beforeMaximize: undefined,
      beforeSnap: undefined,
    });
  }
});

test("compact dimensions fit the current desktop without leaving the title bar off screen", () => {
  expect(
    compactWindowPatch({ x: 280, y: 510 }, { w: 720, h: 480 }, { w: 860, h: 610 }),
  ).toMatchObject({ x: 140, y: 130, w: 720, h: 480 });
  expect(
    compactWindowPatch({ x: -60, y: 700 }, { w: 720, h: 480 }, { w: 420, h: 300 }),
  ).toMatchObject({ x: 0, y: 0, w: 396, h: 300 });
});

test("a changed viewport keeps title bars reachable without overwriting saved geometry", () => {
  const frame = { x: 1400, y: 750, w: 1200, h: 800 };
  expect(visibleWindowBox(frame, { w: 1000, h: 600 })).toEqual({
    x: 888,
    y: 552,
    w: 976,
    h: 800,
  });
  expect(visibleWindowBox(frame, { w: 2600, h: 1600 })).toEqual(frame);
  const partlyOffscreen = { x: -120, y: 10, w: 600, h: 520 };
  expect(visibleWindowBox(partlyOffscreen, { w: 1000, h: 600 })).toEqual(partlyOffscreen);
});

test("eight resize handles move only their own edges", () => {
  const start = { x: 200, y: 150, w: 700, h: 500 };
  const screen = { w: 1400, h: 900 };
  const expected = {
    n: { x: 200, y: 170, w: 700, h: 480 },
    ne: { x: 200, y: 170, w: 730, h: 480 },
    e: { x: 200, y: 150, w: 730, h: 500 },
    se: { x: 200, y: 150, w: 730, h: 520 },
    s: { x: 200, y: 150, w: 700, h: 520 },
    sw: { x: 230, y: 150, w: 670, h: 520 },
    w: { x: 230, y: 150, w: 670, h: 500 },
    nw: { x: 230, y: 170, w: 670, h: 480 },
  };
  for (const direction of Object.keys(expected) as ResizeDirection[]) {
    expect(resizeWindowBox(start, direction, { x: 30, y: 20 }, screen)).toEqual(
      expected[direction],
    );
  }
  expect(resizeWindowBox(start, "nw", { x: 900, y: 800 }, screen)).toEqual({
    x: 440,
    y: 330,
    w: 460,
    h: 320,
  });
  expect(resizeWindowBox(start, "n", { x: 0, y: -800 }, screen)).toEqual({
    x: 200,
    y: 0,
    w: 700,
    h: 650,
  });
});

test("show desktop remembers only visible windows, never prior minimized or closing windows", () => {
  expect(
    desktopWindows(
      [
        { id: "A", minimized: false },
        { id: "B", minimized: true },
        { id: "C", minimized: false },
        { id: "D", minimized: false },
      ],
      new Set(["C"]),
    ),
  ).toEqual(["A", "D"]);
});

test("first open uses available width and height for ultrawide, portrait and compact windows", () => {
  const wide = defaultWindowBox({ w: 3440, h: 1408 }, 0);
  const standard = defaultWindowBox({ w: 1920, h: 1048 }, 0);
  const portrait = defaultWindowBox({ w: 1080, h: 1888 }, 0);
  const small = defaultWindowBox({ w: 800, h: 512 }, 0);
  expect(standard.w).toBe(1560);
  expect(wide.w).toBe(1960);
  expect(portrait.h).toBe(1120);
  expect(portrait.y).toBeGreaterThan(0);
  expect(small).toEqual({ x: 0, y: 0, w: 776, h: 512 });
});

test("resizing a free window limits its width and preserves height beyond the workspace", () => {
  const start = { x: 0, y: 0, w: 800, h: 500 };
  const screen = { w: 1200, h: 800 };
  const resized = resizeWindowBox(start, "se", { x: 1500, y: 1500 }, screen);
  expect(resized).toEqual({
    x: 0,
    y: 0,
    w: 1176,
    h: 2000,
  });
  expect(visibleWindowBox(resized, screen)).toEqual(resized);
  expect(resizeWindowBox(resized, "e", { x: -100, y: 0 }, screen).h).toBe(2000);
});

const display = { w: 1401, h: 900 };
const original = { x: 120, y: 85, w: 880, h: 640 };
function frame(box: Box = original) {
  return { ...box, mode: "free" as const, id: "test", path: "/map", minimized: false };
}

test("snap changes real geometry; repeat restores the full previous rectangle", () => {
  const item = frame();
  Object.assign(item, snapWindowPatch(item, "left", display));
  expect(item).toMatchObject({ x: 0, y: 0, w: 700, h: 900, mode: "left", beforeSnap: original });
  Object.assign(item, snapWindowPatch(item, "right", display));
  expect(item).toMatchObject({ x: 700, y: 0, w: 701, h: 900, mode: "right", beforeSnap: original });
  Object.assign(item, snapWindowPatch(item, "right", display));
  expect(item).toMatchObject({ ...original, mode: "free", beforeSnap: undefined });
});

test("resize snapped geometry from every edge and record it as the new normal rectangle", () => {
  for (const edge of ["n", "ne", "e", "se", "s", "sw", "w", "nw"] as const) {
    const item = frame();
    Object.assign(item, snapWindowPatch(item, "right", display));
    const resized = resizeWindowBox(
      snapWindowBox("right", display),
      edge,
      { x: -80, y: -100 },
      display,
    );
    Object.assign(item, freeWindowPatch(resized));
    expect(item).toMatchObject({ ...resized, mode: "free", beforeSnap: undefined });
    Object.assign(item, snapWindowPatch(item, "right", display));
    Object.assign(item, snapWindowPatch(item, "right", display));
    expect(item).toMatchObject({ ...resized, mode: "free", beforeSnap: undefined });
  }
});

test("dragging a snapped window restores its original size at the pointer, not the old position", () => {
  const item = frame();
  Object.assign(item, snapWindowPatch(item, "right", display));
  const start = restoreDragBox(item, snapWindowBox("right", display), { x: 900, y: 20 }, display);
  expect(start).toEqual({ x: 649, y: 0, w: 880, h: 640 });
  Object.assign(item, freeWindowPatch({ ...start, x: start.x + 45, y: 100 }));
  expect(item).toMatchObject({
    x: 694,
    y: 100,
    w: 880,
    h: 640,
    mode: "free",
    beforeSnap: undefined,
  });
});

test("maximize and pair tiling preserve an untouched snap restore point", () => {
  const item = frame();
  Object.assign(item, snapWindowPatch(item, "left", display));
  Object.assign(item, maximizeWindowPatch(item));
  Object.assign(item, maximizeWindowPatch(item));
  Object.assign(item, snapWindowPatch(item, "left", display, false));
  expect(item).toMatchObject({
    ...snapWindowBox("left", display),
    mode: "left",
    beforeSnap: original,
  });
  Object.assign(item, snapWindowPatch(item, "left", display));
  expect(item).toMatchObject({ ...original, mode: "free" });
});

test("recover supports legacy snap, new persisted geometry and saved free geometry", () => {
  const left = snapWindowBox("left", display);
  expect(recoverWindowLayout("left", undefined, undefined, original, original, display)).toEqual({
    ...left,
    beforeSnap: original,
  });
  expect(recoverWindowLayout("full", "left", original, left, original, display)).toEqual({
    ...left,
    beforeSnap: original,
  });
  expect(recoverWindowLayout("free", undefined, original, left, original, display)).toEqual({
    ...original,
    beforeSnap: undefined,
  });
  expect(
    recoverWindowLayout(
      "right",
      undefined,
      { x: 1, y: 2, w: -50, h: 100 },
      original,
      original,
      display,
    ),
  ).toEqual({ ...snapWindowBox("right", display), beforeSnap: original });
});
