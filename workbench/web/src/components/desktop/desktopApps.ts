import {
  Activity,
  Aperture,
  Blend,
  Blocks,
  BookImage,
  Bookmark,
  BookOpen,
  Bot,
  Brush,
  Clapperboard,
  ClipboardList,
  Code2,
  Cpu,
  FileCode2,
  Flower2,
  FolderOpen,
  GalleryHorizontalEnd,
  Gauge,
  Gem,
  GitBranch,
  Globe2,
  Image,
  LayoutGrid,
  Network,
  Palette,
  PanelsTopLeft,
  Server,
  Settings,
  ShieldCheck,
  Zap,
} from "@lucide/vue";
import { canonicalProjectApp } from "@/lib/projectNavigation";
import { previewByPath } from "../../lib/webTargets";
import type { WindowSize } from "../../lib/windowLayout";

export type DesktopApp = {
  path: string;
  label: string;
  icon: typeof Activity;
  colors: string;
  compactSize?: WindowSize;
};
type RegisteredApp = DesktopApp & ({ path: "/studio" } | { compactSize: WindowSize });

export const desktopApps = [
  {
    path: "/resource-monitor",
    label: "资源监控",
    icon: Gauge,
    colors: "from-[#12a589] to-[#135c78]",
    compactSize: { w: 800, h: 600 },
  },
  {
    path: "/local-models",
    label: "本地模型",
    icon: Cpu,
    colors: "from-[#1590b8] to-[#125070]",
    compactSize: { w: 680, h: 520 },
  },
  {
    path: "/skill-library",
    label: "技能库",
    icon: BookOpen,
    colors: "from-[#2b9d59] to-[#12633a]",
    compactSize: { w: 640, h: 400 },
  },
  {
    path: "/overview",
    label: "项目总览",
    icon: LayoutGrid,
    colors: "from-[#6674ff] to-[#3434a5]",
    compactSize: { w: 760, h: 510 },
  },
  {
    path: "/services",
    label: "本地服务",
    icon: Server,
    colors: "from-[#455c76] to-[#1a334b]",
    compactSize: { w: 720, h: 520 },
  },
  {
    path: "/baselines",
    label: "AI 任务",
    icon: Bot,
    colors: "from-[#a362ee] to-[#6231ac]",
    compactSize: { w: 660, h: 480 },
  },
  {
    path: "/git",
    label: "Git 变更",
    icon: GitBranch,
    colors: "from-[#fb8251] to-[#b14426]",
    compactSize: { w: 760, h: 520 },
  },
  {
    path: "/jobs",
    label: "工程任务",
    icon: ClipboardList,
    colors: "from-[#3177d1] to-[#13428c]",
    compactSize: { w: 700, h: 500 },
  },
  {
    path: "/automation",
    label: "自动化脚本",
    icon: Zap,
    colors: "from-[#d49b23] to-[#95610d]",
    compactSize: { w: 920, h: 600 },
  },
  {
    path: "/component-lab",
    label: "组件实验室",
    icon: Blocks,
    colors: "from-[#c65ca8] to-[#833776]",
    compactSize: { w: 760, h: 520 },
  },
  {
    path: "/reference-cases",
    label: "我想要这个",
    icon: Bookmark,
    colors: "from-[#eeaa45] to-[#c05e27]",
    compactSize: { w: 720, h: 500 },
  },
  { path: "/studio", label: "创作空间", icon: FolderOpen, colors: "from-[#de93be] to-[#a45282]" },
  {
    path: "/rules",
    label: "规则库",
    icon: ShieldCheck,
    colors: "from-[#9b785c] to-[#5f4231]",
    compactSize: { w: 680, h: 500 },
  },
  {
    path: "/map",
    label: "项目地图",
    icon: Network,
    colors: "from-[#199b90] to-[#0b665f]",
    compactSize: { w: 760, h: 520 },
  },
  {
    path: "/health",
    label: "架构诊断",
    icon: Activity,
    colors: "from-[#e95c66] to-[#a32a43]",
    compactSize: { w: 720, h: 480 },
  },
  {
    path: "/browser",
    label: "浏览器",
    icon: Globe2,
    colors: "from-[#31a8eb] to-[#125eaf]",
    compactSize: { w: 740, h: 500 },
  },
  {
    path: "/yande",
    label: "Yande 图集",
    icon: BookImage,
    colors: "from-[#e64b89] to-[#9a245e]",
    compactSize: { w: 720, h: 520 },
  },
  {
    path: "/images",
    label: "图片查看器",
    icon: Image,
    colors: "from-[#68a538] to-[#426b20]",
    compactSize: { w: 580, h: 460 },
  },
  {
    path: "/video",
    label: "视频播放器",
    icon: Clapperboard,
    colors: "from-[#8058bc] to-[#3d246d]",
    compactSize: { w: 640, h: 460 },
  },
  {
    path: "/text",
    label: "文本查看器",
    icon: FileCode2,
    colors: "from-[#526981] to-[#263949]",
    compactSize: { w: 680, h: 460 },
  },
  {
    path: "/settings",
    label: "工作台设置",
    icon: Settings,
    colors: "from-[#8c8e9a] to-[#4c505f]",
    compactSize: { w: 720, h: 520 },
  },
] satisfies RegisteredApp[];

export const desktopPinsKey = "ranxin:v5:desktop:pins:1";
export const defaultDesktopPins = ["/overview", "/map", "/jobs", "/studio", "/rules"];

export type DesktopTab = {
  path: string;
  label: string;
  id: string;
  active: boolean;
  minimized: boolean;
};
export const groups = [
  { name: "项目与架构", paths: ["/overview", "/map", "/health"] },
  {
    name: "开发与协作",
    paths: [
      "/services",
      "/local-models",
      "/resource-monitor",
      "/git",
      "/baselines",
      "/jobs",
      "/automation",
      "/skill-library",
      "/component-lab",
      "/reference-cases",
    ],
  },
  {
    name: "创作与知识",
    paths: ["/studio", "/rules", "/yande", "/browser", "/images", "/video", "/text"],
  },
  { name: "系统", paths: ["/settings"] },
];

export function findApp(path: string) {
  const route = canonicalProjectApp(path);
  return desktopApps.find(
    (app) => route === app.path || (app.path === "/rules" && route.startsWith("/rules/")),
  );
}

export function studioProjectId(path: string) {
  const route = path.split(/[?#]/, 1)[0] ?? "";
  return /^\/projects\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(route)?.[1];
}

export const studioIcons = [
  { icon: Palette, colors: "from-[#bb9cf9] to-[#6752c8]" },
  { icon: Aperture, colors: "from-[#59cce9] to-[#2771c9]" },
  { icon: Flower2, colors: "from-[#f4a0c5] to-[#cc4475]" },
  { icon: GalleryHorizontalEnd, colors: "from-[#388db8] to-[#33509f]" },
  { icon: Gem, colors: "from-[#ffaa71] to-[#df5450]" },
  { icon: BookImage, colors: "from-[#72cfb1] to-[#208674]" },
  { icon: Brush, colors: "from-[#e89bd4] to-[#9a41a9]" },
  { icon: PanelsTopLeft, colors: "from-[#819cd9] to-[#424985]" },
  { icon: Blend, colors: "from-[#fdc96d] to-[#dc7629]" },
] as const;

export function studioIconFor(id: string) {
  // 按清单 ID 决定外观，不依赖排序、标题或作品内容。
  let hash = 0;
  for (const char of id) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return studioIcons[hash % studioIcons.length] ?? studioIcons[0];
}

// 创作项目使用自己的窗口身份，但不加入正式 App 清单。
export function findWindowApp(path: string, title?: string): DesktopApp | undefined {
  const route = path.split(/[?#]/, 1)[0] ?? "";
  const external = /^\/services\/manage\/([a-z0-9-]{1,64})$/.exec(route)?.[1];
  if (external)
    return {
      path: route,
      label: external === "lifecycle-sczq" ? "SCZQ 服务管理" : "外部服务管理",
      icon: Server,
      colors: "from-[#455c76] to-[#1a334b]",
    };
  // 文件夹是可固定的桌面入口，不是可恢复、平铺或切换的任务。
  const html = previewByPath(path);
  if (html)
    return {
      path: html.path,
      label: html.label,
      icon: Code2,
      colors: "from-[#53bfbd] to-[#176b9c]",
    };
  const app = findApp(path);
  if (app?.path === "/studio") return;
  const project = studioProjectId(path);
  return project
    ? {
        path: `/projects/${project}`,
        label: title || project,
        ...studioIconFor(project),
      }
    : app;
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
    ...new Set(
      pins
        .filter((path): path is string => typeof path === "string")
        .map((path) => (path === "/registry" ? "/overview" : path))
        .filter((path) => desktopApps.some((app) => app.path === path)),
    ),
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
