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
        : report.mode === "standalone"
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
