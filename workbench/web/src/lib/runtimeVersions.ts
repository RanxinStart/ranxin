import type { BuildVersion, RuntimeVersionReport } from "@shared/runtime-version-types";

export function versionStatus(loaded: BuildVersion | null, report: RuntimeVersionReport | null) {
  if (!report)
    return { frontend: "unknown", backend: "unknown", rebuild: false, alert: false } as const;
  const built = report.frontendBuilt;
  const frontend =
    report.mode === "live"
      ? "live"
      : !loaded || !built
        ? "unknown"
        : loaded.source !== built.source || loaded.builtAt !== built.builtAt
          ? "refresh"
          : "current";
  const backend =
    !report.backendRunning || !report.backendSource
      ? "unknown"
      : report.backendRunning.source === report.backendSource
        ? "current"
        : report.mode === "standalone" || report.restartable
          ? "restart-service"
          : "reopen";
  const rebuild = !!built && !!report.frontendSource && built.source !== report.frontendSource;
  return {
    frontend,
    backend,
    rebuild,
    alert: frontend === "refresh" || backend === "restart-service" || backend === "reopen",
  } as const;
}

// 单次用户刷新始终重新读取当前运行态；不能以桌面状态栏缓存代替。
export type WorkspaceRefreshDependencies = {
  readVersion: () => Promise<RuntimeVersionReport | null>;
  readGateway: () => Promise<{ available: boolean; switching: boolean } | null>;
  restart: () => Promise<void>;
  reload: () => void;
  desktop: boolean;
  progress: (message: string) => void;
};

export async function refreshWorkspaceRuntime(deps: WorkspaceRefreshDependencies) {
  deps.progress("正在检查运行版本…");
  const report = await deps.readVersion();
  const status = versionStatus(null, report).backend;
  let restart = status === "restart-service" && report?.restartable === true;
  if (!report && deps.desktop) {
    const gateway = await deps.readGateway();
    if (gateway?.switching) throw Error("后端正在切换，请稍后重试，未刷新界面。");
    if (gateway?.available === false) restart = true;
  }
  if (!restart && status === "unknown" && deps.desktop) {
    throw Error("无法确认当前后端版本，未刷新界面，请稍后重试。");
  }
  if (!restart && (status === "reopen" || status === "restart-service")) {
    throw Error(
      status === "reopen"
        ? "后端源码已变化，但当前入口不支持单独更新。请保存后重开工作台。"
        : "后端源码已变化，请先更新独立运行的 Bun 服务。",
    );
  }
  if (restart) {
    deps.progress("正在更新后端，暂不刷新界面…");
    await deps.restart();
    const latest = await deps.readVersion();
    if (!latest || versionStatus(null, latest).backend !== "current") {
      throw Error("后端切换后无法确认已加载最新源码，未刷新界面。请检查后重试。");
    }
  }
  deps.progress("正在刷新界面…");
  deps.reload();
}
