export const DESKTOP_PORT = 23600;
export const DEV_UI_PORT = 23601;
export const DEV_API_PORT = 23602;
export const DESKTOP_ORIGIN = "http://127.0.0.1:" + DESKTOP_PORT;
export const DEV_UI_ORIGIN = "http://127.0.0.1:" + DEV_UI_PORT;
export const DEV_API_ORIGIN = "http://127.0.0.1:" + DEV_API_PORT;
export const WORKBENCH_APP_PORTS: readonly number[] = [DESKTOP_PORT, DEV_UI_PORT, DEV_API_PORT];

export const BUILTIN_PREVIEW_PORTS: ReadonlyMap<string, number> = new Map([
  ["apps/ranxin-tools", 23611],
  ["apps/ranxin-view", 23612],
  ["apps/ranxin-control", 23613],
  ["apps/ranxin-agent-memory", 23614],
  ["apps/ranxin-skill", 23615],
  ["infra/ranxin-data", 23616],
]);
export const WORKBENCH_RESERVED_PORTS: readonly number[] = [
  ...WORKBENCH_APP_PORTS,
  ...BUILTIN_PREVIEW_PORTS.values(),
];

export const MIN_WORKBENCH_PORT = 23600;
export const MAX_WORKBENCH_PORT = 24000;

export function isWorkbenchBackendPort(port: number): boolean {
  return (
    Number.isInteger(port) &&
    port >= MIN_WORKBENCH_PORT &&
    port <= MAX_WORKBENCH_PORT &&
    port !== DEV_UI_PORT &&
    ![...BUILTIN_PREVIEW_PORTS.values()].includes(port)
  );
}
