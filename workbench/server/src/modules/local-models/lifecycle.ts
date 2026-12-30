import { type ChildProcess, type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import type {
  LocalModel,
  ModelServiceStatus,
  PerformanceMode,
} from "../../../../shared/local-models.ts";
import { AppError } from "../../error.ts";
import { createScheduler } from "./resources.ts";

const entry = fileURLToPath(new URL("./serve.ts", import.meta.url));

type Service = { status: ModelServiceStatus; instance: string; child?: ChildProcess };

const spawnManaged = (args: string[]) =>
  spawn(process.execPath, args, {
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });

export function createModelLifecycle(
  startProcess: (args: string[]) => ChildProcessWithoutNullStreams = spawnManaged,
) {
  const scheduler = createScheduler();
  const services = new Map<string, Service>();
  return {
    snapshot: scheduler.snapshot,
    status: (id: string): ModelServiceStatus => {
      const service = services.get(id);
      if (!service) return { state: "stopped" };
      return { ...service.status, instance: service.child ? service.instance : undefined };
    },
    busy: () => [...services.values()].some(({ child }) => child !== undefined),
    close() {
      for (const service of services.values()) {
        if (service.child) {
          service.status = { state: "stopping" };
          service.child.stdin?.end();
        }
      }
    },
    start(
      model: LocalModel,
      root: string,
      provider: "cpu" | "dml" | "cuda",
      mode: PerformanceMode = "balanced",
    ) {
      if (model.runtime === "research") throw new AppError(409, "该模型尚无兼容的运行适配器");
      if (services.get(model.id)?.child) throw new AppError(409, "该模型已有托管服务");
      const service: Service = { status: { state: "starting", mode }, instance: randomUUID() };
      services.set(model.id, service);
      const child = startProcess([entry, model.id, root, "--managed", provider, mode]);
      service.child = child;
      child.stdin.on("error", () => {});
      let diagnostic = "";
      child.stderr.on("data", (chunk: Buffer) => {
        diagnostic = (diagnostic + chunk.toString()).slice(-1200);
      });
      const lines = createInterface({ input: child.stdout });
      const watchdog = () =>
        setTimeout(
          () => {
            service.status = { state: "failed", error: "加载模型超时" };
            child.kill("SIGKILL");
          },
          model.runtime === "moss" ? 600_000 : 120_000,
        );
      let timeout = watchdog();
      lines.on("line", (line) => {
        if (line === "REQUEST load" || line === "REQUEST infer") {
          if (line === "REQUEST load") clearTimeout(timeout);
          scheduler.enqueue({
            id: service.instance,
            model,
            gpu: provider !== "cpu" || model.runtime === "moss",
            task: {
              model: model.name,
              mode,
              phase: line === "REQUEST load" ? "load" : "infer",
              since: Date.now(),
            },
            reply: (ok) => {
              if (line === "REQUEST load" && child.stdin.writable) timeout = watchdog();
              if (child.stdin.writable) child.stdin.write(ok ? "GO\n" : "WAIT_FAILED\n");
            },
          });
          return;
        }
        if (line === "RELEASE" || line === "READY") scheduler.release(service.instance);
        const progress = /^STEP (\d+) (\d+)$/.exec(line);
        if (progress) scheduler.step(service.instance, Number(progress[1]), Number(progress[2]));
        if (line !== "READY") return;
        clearTimeout(timeout);
        if (service.status.state === "starting") service.status = { state: "ready", mode };
      });
      child.once("error", () => {
        service.status = { state: "failed", error: "无法启动 Bun 模型工作进程" };
      });
      child.once("close", (code) => {
        clearTimeout(timeout);
        scheduler.release(service.instance);
        lines.close();
        service.child = undefined;
        if (service.status.state === "failed") return;
        service.status =
          service.status.state === "stopping" && code === 0
            ? { state: "stopped" }
            : { state: "failed", error: diagnostic.trim() || "模型服务已退出" };
      });
      return service.status;
    },
    stop(id: string, instance?: unknown) {
      const service = services.get(id);
      if (!service?.child) throw new AppError(409, "该模型没有可停止的托管服务");
      if (instance !== undefined && instance !== service.instance)
        throw new AppError(409, "模型服务实例已变化，请重新确认");
      if (service.status.state !== "stopping") {
        service.status = { state: "stopping" };
        service.child.stdin?.end();
      }
      return service.status;
    },
  };
}
