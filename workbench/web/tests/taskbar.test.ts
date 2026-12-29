import { expect, test } from "bun:test";
import {
  type DesktopTab,
  desktopApps,
  dockApps,
  dockItems,
  dockTarget,
  findApp,
  findWindowApp,
  studioIconFor,
  taskbarOrder,
  validPins,
} from "../src/components/desktop/desktopApps";

const windows = (...ids: string[]) => ids;

test("任务栏在激活、恢复时保持位置，新窗口追加到尾部", () => {
  const initial = taskbarOrder([], windows("/git", "/browser", "/services"));
  const raised = taskbarOrder(initial, windows("/browser", "/services", "/git"));
  expect(raised).toEqual(["/git", "/browser", "/services"]);
  expect(taskbarOrder(raised, windows("/services", "/git", "/browser", "/rules"))).toEqual([
    "/git",
    "/browser",
    "/services",
    "/rules",
  ]);
});

test("关闭的任务不再出现，重新打开排到末尾，不修改原窗口顺序", () => {
  const initial = ["/git", "/services", "/rules"];
  const remaining = taskbarOrder(initial, windows("/rules", "/services"));
  expect(remaining).toEqual(["/services", "/rules"]);
  expect(taskbarOrder(remaining, windows("/services", "/rules", "/git"))).toEqual([
    "/services",
    "/rules",
    "/git",
  ]);
  expect(taskbarOrder(remaining, [])).toEqual([]);
  expect(initial).toEqual(["/git", "/services", "/rules"]);
});

test("同一个应用的不同工作路径共用一个 Dock 图标，优先选当前/最近可见窗口", () => {
  const tab = (path: string, id: string, minimized = false, active = false): DesktopTab => ({
    path,
    id,
    label: "任务",
    minimized,
    active,
  });
  const running = dockApps([
    tab("/git?project=red", "git-red"),
    tab("/git?project=blue", "git-blue"),
    tab("/git?project=green", "git-green", true),
    tab("/projects/demo", "story", true),
  ]);
  const git = running.get("/git") ?? [];
  const studio = running.get("/projects/demo") ?? [];
  expect([...running.keys()]).toEqual(["/git", "/projects/demo"]);
  expect(dockTarget(git)?.id).toBe("git-blue");
  expect(dockTarget([tab("/git", "front", false, true), ...git])?.id).toBe("front");
  expect(dockTarget(studio)?.id).toBe("story");
  expect(dockTarget([])).toBeUndefined();
});
test("studio projects have independent window identities and do not enter the formal app catalog", () => {
  expect(findApp("/projects/demo")).toBeUndefined();
  expect(findWindowApp("/projects/demo?version=v2", "样例甲")?.path).toBe("/projects/demo");
  expect(findWindowApp("/projects/demo?version=v2", "样例甲")?.label).toBe("样例甲");
  expect(findWindowApp("/projects/other#readme")?.path).toBe("/projects/other");
  expect(findWindowApp("/projects/demo/invalid")).toBeUndefined();
  expect(validPins(["/studio", "/projects/demo"])).toEqual(["/studio"]);
  const running = dockApps([
    {
      id: "/projects/demo",
      path: "/projects/demo?version=v2",
      label: "样例甲",
      minimized: false,
      active: true,
    },
    {
      id: "/projects/other",
      path: "/projects/other?snapshot=s1",
      label: "样例乙",
      minimized: true,
      active: false,
    },
  ]);
  expect(
    dockItems(["/studio"], [...running.keys()], running).map((item) => item.app.label),
  ).toEqual(["样例甲", "样例乙"]);
});

test("保留有效固定项、去重复与未知路径，并保留主动清空的选择", () => {
  expect(validPins(["/git", "/rules", "/git", "unknown"])).toEqual(["/git", "/rules"]);
  expect(validPins([])).toEqual([]);
  expect(validPins(null)).toContain("/overview");
});

test("Dock and Alt+Tab exclude closed pins but retain minimized windows", () => {
  const running = dockApps([
    { id: "/overview", path: "/overview", label: "总览", minimized: false, active: true },
    { id: "/rules", path: "/rules/check", label: "规则", minimized: true, active: false },
    { id: "/", path: "/", label: "桌面", minimized: false, active: false },
  ]);
  const items = dockItems(["/services", "/overview"], [...running.keys()], running);
  expect(items.map((item) => item.app.path)).toEqual(["/overview", "/rules"]);
  expect(items.map((item) => item.pinned)).toEqual([true, false]);
  expect(items[0]?.target?.active).toBe(true);
  expect(items[1]?.target?.id).toBe("/rules");
  expect(items[1]?.target?.minimized).toBe(true);
  expect(dockItems(["/services"], [], new Map())).toEqual([]);
});

test("创作空间只做文件夹，不恢复旧窗口或进入 Dock / Alt+Tab", () => {
  expect(findApp("/studio")?.label).toBe("创作空间");
  expect(validPins(["/studio"])).toEqual(["/studio"]);
  expect(findWindowApp("/studio")).toBeUndefined();
  expect(findWindowApp("/studio?view=list#recent")).toBeUndefined();
  const stale = {
    id: "/studio",
    path: "/studio",
    label: "创作空间",
    active: true,
    minimized: false,
  };
  expect(dockApps([stale]).size).toBe(0);
  expect(dockItems(["/studio"], ["/studio"], new Map([["/studio", [stale]]]))).toEqual([]);
  const icon = studioIconFor("demo");
  expect(findWindowApp("/projects/demo?snapshot=s1", "重命名")).toMatchObject(icon);
  expect(findWindowApp("/projects/demo?version=v2")).toMatchObject(icon);
});

test("外部项目管理窗有独立身份，重复打开复用，不加入启动器", () => {
  const path = "/services/manage/lifecycle-sczq";
  expect(findApp(path)).toBeUndefined();
  expect(findWindowApp(path + "?tab=env")?.path).toBe(path);
  expect(findWindowApp(path)?.label).toBe("SCZQ 服务管理");
  expect(findWindowApp("/services/manage/../other")).toBeUndefined();
  expect(validPins(["/services", path])).toEqual(["/services"]);
});

test("正式应用的图标形状和配色不重复", () => {
  expect(new Set(desktopApps.map((app) => app.icon)).size).toBe(desktopApps.length);
  expect(new Set(desktopApps.map((app) => app.colors)).size).toBe(desktopApps.length);
});
