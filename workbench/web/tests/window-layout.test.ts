import { expect, test } from "bun:test";
import {
  compactWindowPatch,
  defaultWindowBox,
  desktopWindows,
  type ResizeDirection,
  resizeWindowBox,
  visibleWindowBox,
  windowModePatch,
} from "../src/lib/windowLayout";

test("maximizing a tiled window and restoring returns to its original tile", () => {
  const full = windowModePatch({ mode: "left" }, "full");
  expect(full).toEqual({ mode: "full", beforeMaximize: "left" });
  expect(windowModePatch(full, "full").mode).toBe("left");
  expect(windowModePatch({ mode: "full" }, "full").mode).toBe("free");
  expect(windowModePatch(full, "right").mode).toBe("right");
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
    });
  }
});

test("compact dimensions fit the current desktop without leaving the title bar off screen", () => {
  expect(
    compactWindowPatch({ x: 280, y: 510 }, { w: 720, h: 480 }, { w: 860, h: 610 }),
  ).toMatchObject({ x: 140, y: 130, w: 720, h: 480 });
  expect(
    compactWindowPatch({ x: -60, y: 700 }, { w: 720, h: 480 }, { w: 420, h: 300 }),
  ).toMatchObject({ x: 0, y: 0, w: 420, h: 300 });
});

test("a changed viewport keeps title bars reachable without overwriting saved geometry", () => {
  const frame = { x: 1400, y: 750, w: 1200, h: 800 };
  expect(visibleWindowBox(frame, { w: 1000, h: 600 })).toEqual({
    x: 888,
    y: 552,
    w: 1000,
    h: 600,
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
  expect(small).toEqual({ x: 0, y: 0, w: 800, h: 512 });
});
