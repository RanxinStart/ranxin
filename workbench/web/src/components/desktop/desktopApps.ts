import {
  Activity,
  BookOpen,
  FolderKanban,
  FolderOpen,
  GitBranch,
  Globe2,
  LayoutGrid,
  Network,
  PanelsTopLeft,
  Server,
  Sparkles,
  Terminal,
} from "@lucide/vue";

export const desktopApps = [
  { path: "/overview", label: "项目总览", icon: LayoutGrid, colors: "from-[#6695ed] to-[#3751ad]" },
  { path: "/services", label: "本地服务", icon: Server, colors: "from-[#58b6c2] to-[#236f87]" },
  { path: "/baselines", label: "AI 任务", icon: Sparkles, colors: "from-[#b095ef] to-[#6453bd]" },
  { path: "/git", label: "Git 变更", icon: GitBranch, colors: "from-[#eea878] to-[#bf5b4c]" },
  { path: "/jobs", label: "工程任务", icon: Terminal, colors: "from-[#788aa6] to-[#34415e]" },
  { path: "/studio", label: "创作空间", icon: FolderOpen, colors: "from-[#de93be] to-[#a45282]" },
  { path: "/rules", label: "规则库", icon: BookOpen, colors: "from-[#a5967a] to-[#826435]" },
  {
    path: "/registry",
    label: "项目管理",
    icon: FolderKanban,
    colors: "from-[#80a8df] to-[#4264a3]",
  },
  { path: "/map", label: "项目地图", icon: Network, colors: "from-[#66beb0] to-[#39786b]" },
  { path: "/health", label: "架构诊断", icon: Activity, colors: "from-[#e4828c] to-[#af4168]" },
  { path: "/browser", label: "浏览器", icon: Globe2, colors: "from-[#62b3ff] to-[#3757bd]" },
];

export const desktopPinsKey = "ranxin:v5:desktop:pins:1";
export const defaultDesktopPins = desktopApps.slice(0, 6).map((app) => app.path);

export type DesktopApp = (typeof desktopApps)[number];
export type DesktopTab = {
  path: string;
  label: string;
  id: string;
  active: boolean;
  minimized: boolean;
};
export const groups = [
  { name: "项目与架构", paths: ["/overview", "/registry", "/map", "/health"] },
  { name: "开发与协作", paths: ["/services", "/git", "/baselines", "/jobs"] },
  { name: "创作与知识", paths: ["/studio", "/rules", "/browser"] },
];

export function findApp(path: string) {
  const route = path.split(/[?#]/)[0] ?? "";
  return desktopApps.find(
    (app) => route === app.path || (app.path === "/rules" && route.startsWith("/rules/")),
  );
}

export function studioProjectId(path: string) {
  const route = path.split(/[?#]/, 1)[0] ?? "";
  return /^\/projects\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(route)?.[1];
}

export const studioProjectIcon = { icon: PanelsTopLeft, colors: "from-[#dc9ed3] to-[#86437d]" };

// 创作项目使用自己的窗口身份，但不加入正式 App 清单。
export function findWindowApp(path: string, title?: string): DesktopApp | undefined {
  const project = studioProjectId(path);
  return project
    ? {
        path: `/projects/${project}`,
        label: title || project,
        ...studioProjectIcon,
      }
    : findApp(path);
}

// 任务栏按首次打开顺序排列；窗口层级不改变 Dock 的图标顺序。
export function taskbarOrder(previous: readonly string[], ids: readonly string[]) {
  return [
    ...previous.filter((id) => ids.includes(id)),
    ...ids.filter((id) => !previous.includes(id)),
  ];
}

// 浮动窗口按层叠顺序传入；Dock 按应用身份去重，不用项目 URL 另造图标。
export function dockApps(tabs: readonly DesktopTab[]) {
  const byApp = new Map<string, DesktopTab[]>();
  for (const tab of tabs) {
    const app = findWindowApp(tab.path);
    if (!app) continue;
    const list = byApp.get(app.path);
    if (list) list.push(tab);
    else byApp.set(app.path, [tab]);
  }
  return byApp;
}

export function dockTarget(tabs: readonly DesktopTab[]) {
  return (
    tabs.find((tab) => tab.active) ?? tabs.filter((tab) => !tab.minimized).at(-1) ?? tabs.at(-1)
  );
}

export function validPins(pins: unknown): string[] {
  if (!Array.isArray(pins)) return defaultDesktopPins;
  return [
    ...new Set(pins.filter((path): path is string => desktopApps.some((app) => app.path === path))),
  ];
}

export type DockItem = {
  app: DesktopApp;
  windows: DesktopTab[];
  target: DesktopTab | undefined;
  pinned: boolean;
};

// 任务栏与切换器使用同一份打开的窗口；固定状态只影响任务栏排列。
export function dockItems(
  pins: readonly string[],
  runningOrder: readonly string[],
  running: ReadonlyMap<string, DesktopTab[]>,
): DockItem[] {
  return [...pins, ...runningOrder.filter((path) => !pins.includes(path))].flatMap((path) => {
    const windows = running.get(path);
    if (!windows?.length) return [];
    const target = dockTarget(windows);
    const app = findWindowApp(path, target?.label);
    if (!app) return [];
    return [{ app, windows, target, pinned: pins.includes(path) }];
  });
}
