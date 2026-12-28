import type { Server } from "node:http";
import { DESKTOP_WORKER_PORTS } from "../../../shared/ports.ts";
import { createWorkbenchServer } from "../app.ts";
import type { WorkbenchConfig } from "../config.ts";

type Start = { kind: "start"; config: WorkbenchConfig; token: string; live: boolean };
let server: Server | undefined;
let frozen = false;
const checks: Array<() => boolean> = [];
let closing = false;
function close() {
  if (closing) return;
  closing = true;
  const disconnect = () => {
    if (process.connected) process.disconnect?.();
  };
  if (!server) {
    disconnect();
    return;
  }
  // close 触发业务 AbortSignal；给脚本/托管子进程的有序清理留出时间。
  server.close(disconnect);
  server.closeAllConnections();
  setTimeout(() => process.exit(0), 3200).unref();
}
if (!process.send) throw Error("后端工作进程只从桌面入口启动");
process.on("disconnect", close);
process.on("message", (msg: Start | { kind: "reserve" | "resume" | "stop" }) => {
  if (msg.kind === "stop") return close();
  if (msg.kind === "resume") {
    frozen = false;
    return;
  }
  if (msg.kind === "reserve") {
    const busy = checks.some((check) => check());
    frozen = !busy;
    process.send?.({ kind: busy ? "busy" : "reserved" });
    return;
  }
  if (msg.kind !== "start" || server) return;
  server = createWorkbenchServer(msg.config, undefined, undefined, undefined, {
    live: msg.live,
    token: msg.token,
    frozen: () => frozen,
    trackBusy: (check) => checks.push(check),
  });
  let slot = 0;
  const listen = () => {
    const port = DESKTOP_WORKER_PORTS[slot++];
    if (!port) return close();
    server?.once("error", onError).listen(port, "127.0.0.1", onReady);
  };
  const onError = (e: NodeJS.ErrnoException) => {
    server?.off("listening", onReady);
    if (e.code === "EADDRINUSE") listen();
    else close();
  };
  const onReady = () => {
    server?.off("error", onError);
    const addr = server?.address();
    if (typeof addr === "object" && addr) process.send?.({ kind: "ready", port: addr.port });
  };
  listen();
});
