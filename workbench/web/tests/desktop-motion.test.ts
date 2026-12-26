import { expect, test } from "bun:test";
import { browserRefreshMode, pauseDesktopScene } from "../src/lib/desktopMotion";

test("切到后台、专注模式和被全屏应用遮挡时暂停桌面，恢复时续播", () => {
  const full = { mode: "full", minimized: false } as const;
  const free = { mode: "free", minimized: false } as const;
  expect(pauseDesktopScene("hidden", false, false, [])).toBe(true);
  expect(pauseDesktopScene("visible", true, false, [])).toBe(true);
  expect(pauseDesktopScene("visible", false, false, [full, free])).toBe(true);
  expect(pauseDesktopScene("visible", false, false, [{ ...full, minimized: true }, free])).toBe(
    false,
  );
  expect(pauseDesktopScene("visible", false, true, [free])).toBe(true);
  expect(pauseDesktopScene("visible", false, true, [])).toBe(false);
});

test("内窗静止时低频兜底，有动画时逐帧跟随，已排帧或不可见时不再调度", () => {
  expect(browserRefreshMode(true, false, false)).toBe("idle");
  expect(browserRefreshMode(true, true, false)).toBe("frame");
  expect(browserRefreshMode(true, false, true)).toBe("stop");
  expect(browserRefreshMode(true, true, true)).toBe("stop");
  expect(browserRefreshMode(false, false, false)).toBe("stop");
  expect(browserRefreshMode(false, true, false)).toBe("stop");
});
