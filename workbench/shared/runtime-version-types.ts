export type BuildVersion = { source: string; builtAt: string };
export type RuntimeVersionReport = {
  mode: "desktop" | "standalone" | "live";
  frontendBuilt: BuildVersion | null;
  frontendSource: string | null;
  backendRunning: { source: string; startedAt: string } | null;
  backendSource: string | null;
};
