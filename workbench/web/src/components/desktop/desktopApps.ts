import {
  Activity,
  BookOpen,
  FolderKanban,
  GitBranch,
  LayoutGrid,
  Network,
  Palette,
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
  { path: "/studio", label: "创作空间", icon: Palette, colors: "from-[#de93be] to-[#a45282]" },
  { path: "/rules", label: "规则库", icon: BookOpen, colors: "from-[#a5967a] to-[#826435]" },
  {
    path: "/registry",
    label: "项目管理",
    icon: FolderKanban,
    colors: "from-[#80a8df] to-[#4264a3]",
  },
  { path: "/map", label: "项目地图", icon: Network, colors: "from-[#66beb0] to-[#39786b]" },
  { path: "/health", label: "架构诊断", icon: Activity, colors: "from-[#e4828c] to-[#af4168]" },
];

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
  { name: "创作与知识", paths: ["/studio", "/rules"] },
];

export function findApp(path: string) {
  const route = path.split(/[?#]/)[0] ?? "";
  return desktopApps.find(
    (app) =>
      route === app.path ||
      (app.path === "/studio" && route.startsWith("/projects/")) ||
      (app.path === "/rules" && route.startsWith("/rules/")),
  );
}
