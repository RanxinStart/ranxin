import { DESKTOP_PORT, DESKTOP_WORKER_PORTS, DEV_API_PORT, DEV_UI_PORT } from "./desktop-entry-ports.ts";
export { DESKTOP_PORT, DESKTOP_WORKER_PORTS, DEV_API_PORT, DEV_UI_PORT } from "./desktop-entry-ports.ts";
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

export const LOCAL_MODEL_PORTS = { wdTagger: 23630, galTransl: 23631, sakura14b: 23632, mossImage: 23633, qwen3_17b: 23634, lfm3_17b: 23635 } as const;
export const WORKBENCH_RESERVED_PORTS: readonly number[] = [
  ...WORKBENCH_APP_PORTS,
  ...BUILTIN_PREVIEW_PORTS.values(),
  ...DESKTOP_WORKER_PORTS,
  ...Object.values(LOCAL_MODEL_PORTS),
];

export const MIN_WORKBENCH_PORT = 23600;
export const MAX_WORKBENCH_PORT = 24000;

export function isWorkbenchBackendPort(port: number): boolean {
  return (
    Number.isInteger(port) &&
    port >= MIN_WORKBENCH_PORT &&
    port <= MAX_WORKBENCH_PORT &&
    port !== DEV_UI_PORT &&
    !(Object.values(LOCAL_MODEL_PORTS) as number[]).includes(port) &&
    !(DESKTOP_WORKER_PORTS as readonly number[]).includes(port) &&
    ![...BUILTIN_PREVIEW_PORTS.values()].includes(port)
  );
}
