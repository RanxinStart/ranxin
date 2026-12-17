import { expect, test } from "bun:test";
import { createWindowDispatcher } from "../src/lib/windowCommands";

test("desktop routes, switcher and Dock share commands but keep their own activation rules", () => {
  const calls: string[] = [];
  const windows = new Map([
    ["/git", { active: true, minimized: false }],
    ["/services", { active: false, minimized: true }],
    ["/rules", { active: false, minimized: false }],
  ]);
  const requestWindow = createWindowDispatcher({
    state: (id) => windows.get(id),
    open: (target) => calls.push("open:" + String(target)),
    link: (path) => path + "?project=demo",
    activate: (id) => calls.push("activate:" + id),
    minimize: (id) => calls.push("minimize:" + id),
    close: (id) => calls.push("close:" + id),
    toggleDesktop: () => calls.push("desktop"),
    tile: () => calls.push("tile"),
  });
  requestWindow({ type: "open", target: "/overview" });
  requestWindow({ type: "pressDock", id: "/git" });
  requestWindow({ type: "activate", id: "/git" });
  requestWindow({ type: "pressDock", id: "/rules" });
  requestWindow({ type: "pressDock", id: "/services" });
  requestWindow({ type: "pressDock", id: "/closed" });
  requestWindow({ type: "switchApp", id: "/services" });
  requestWindow({ type: "switchApp", id: "/jobs" });
  requestWindow({ type: "close", id: "/git" });
  requestWindow({ type: "tile" });
  requestWindow({ type: "toggleDesktop" });
  expect(calls).toEqual([
    "open:/overview",
    "minimize:/git",
    "activate:/git",
    "activate:/rules",
    "activate:/services",
    "activate:/services",
    "open:/jobs?project=demo",
    "close:/git",
    "tile",
    "desktop",
  ]);
});
