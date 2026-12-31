import { spawn } from "node:child_process";
import { setPriority } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import {
  isPerformanceMode,
  isTextChat,
  LOCAL_MODELS,
  MAX_MODEL_INPUT,
  MODEL_API_PROTOCOL,
  performanceModes,
  type WorkflowFormat,
} from "../../../../shared/local-models.ts";
import { type MossCanvasSize, readMossCanvas } from "../../../../shared/mossCanvas.ts";
import { DESKTOP_ORIGIN, DEV_API_ORIGIN, DEV_UI_ORIGIN } from "../../../../shared/ports.ts";
import { loadConfig } from "../../config.ts";
import { loadRuntimeProfile } from "./deploy.ts";
import { verifyModelFile } from "./download.ts";
import { defaultModelRoot, inspectModel } from "./mod.ts";
import { createModelWorkflow } from "./workflow.ts";

type Job =
  | { id: string; status: "queued" | "running"; partial?: string }
  | { id: string; status: "completed"; result: unknown }
  | { id: string; status: "failed"; error: string; partial?: string };

type Infer = (
  image: Uint8Array,
  contentType: string,
  canvas?: MossCanvasSize,
  onChunk?: (text: string) => void,
) => Promise<unknown>;
const mediaTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const browserOrigins = new Set([DESKTOP_ORIGIN, DEV_UI_ORIGIN, DEV_API_ORIGIN]);
const queueLimit = 8;
const historyLimit = 40;

type ModelServer = { port: number; url: URL; stop(closeConnections?: boolean): Promise<void> };
const bun = (
  globalThis as typeof globalThis & {
    Bun: {
      serve(options: {
        hostname: string;
        port: number;
        maxRequestBodySize: number;
        fetch(req: Request, server: ModelServer): Promise<Response>;
      }): ModelServer;
    };
  }
).Bun;

async function readLimited(stream: ReadableStream<Uint8Array>, max: number) {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > max) {
        void reader.cancel().catch(() => {});
        throw new RangeError("请求或结果超过大小限制");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export function startModelServer(
  modelId: string,
  port: number,
  infer: Infer,
  inputTypes: readonly string[] = [...mediaTypes],
  provider?: string,
  chineseTags = false,
  gate?: { enter: () => Promise<boolean>; leave: () => void },
) {
  const canSetCanvas = modelId === "moss-image-sft" && provider !== "external";
  const workflow = createModelWorkflow(modelId, inputTypes, chineseTags, canSetCanvas);
  const jobs = new Map<string, Job>();
  const subscribers = new Map<string, Set<(job: Job) => void>>();
  function update(job: Job) {
    jobs.set(job.id, job);
    for (const send of subscribers.get(job.id) ?? []) send(job);
  }
  const finished: string[] = [];
  let pending = 0;
  let tail = Promise.resolve();
  let accepting = true;

  const server = bun.serve({
    hostname: "127.0.0.1",
    port,
    maxRequestBodySize: MAX_MODEL_INPUT,
    async fetch(req, server) {
      const origin = req.headers.get("origin");
      const url = new URL(req.url);
      if (url.host !== `127.0.0.1:${server.port}` || (origin && !browserOrigins.has(origin))) {
        return new Response(null, { status: 403 });
      }
      const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
      if (origin) headers.set("Access-Control-Allow-Origin", origin);
      const reply = (data: unknown, status = 200) => Response.json(data, { status, headers });
      const workflowJobs = workflow.definition.paths.submit;
      const jobCollection = url.pathname === "/jobs" || url.pathname === workflowJobs;
      if (req.method === "OPTIONS" && jobCollection) {
        headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
        headers.set("Access-Control-Allow-Headers", "Content-Type");
        return new Response(null, { status: 204, headers });
      }
      if (req.method === "GET" && url.pathname === "/health") {
        return reply({ protocol: MODEL_API_PROTOCOL, id: modelId, pending, accepting, provider });
      }
      if (req.method === "GET" && url.pathname === workflow.definition.paths.view) {
        return reply(workflow.definition);
      }
      if (req.method === "GET" && jobCollection) {
        return reply([...jobs.values()].reverse().map(({ id, status }) => ({ id, status })));
      }
      const streamId = /^\/workflow\/jobs\/([\da-f-]+)\/events$/.exec(url.pathname)?.[1];
      if (
        req.method === "GET" &&
        streamId &&
        LOCAL_MODELS.some((entry) => entry.id === modelId && isTextChat(entry.runtime))
      ) {
        const initial = jobs.get(streamId);
        if (!initial) return reply({ error: "任务不存在或结果已过期" }, 404);
        const listeners = subscribers.get(streamId) ?? new Set<(job: Job) => void>();
        if (listeners.size >= 8) return reply({ error: "订阅数量已达上限" }, 429);
        subscribers.set(streamId, listeners);
        let send: (job: Job) => void;
        let cleanup = () => {};
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            let closed = false;
            let heartbeat: ReturnType<typeof setInterval> | undefined;
            cleanup = () => {
              if (closed) return;
              closed = true;
              if (heartbeat) clearInterval(heartbeat);
              listeners.delete(send);
              if (!listeners.size) subscribers.delete(streamId);
              req.signal.removeEventListener("abort", cleanup);
              try {
                controller.close();
              } catch {}
            };
            send = (job) => {
              if (closed) return;
              try {
                controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(job)}\n\n`));
              } catch {
                cleanup();
                return;
              }
              if (job.status === "completed" || job.status === "failed") cleanup();
            };
            listeners.add(send);
            req.signal.addEventListener("abort", cleanup, { once: true });
            send(initial);
            if (!closed)
              heartbeat = setInterval(() => {
                try {
                  controller.enqueue(new TextEncoder().encode(": keepalive\n\n"));
                } catch {
                  cleanup();
                }
              }, 5000);
          },
          cancel() {
            cleanup();
          },
        });
        headers.set("Content-Type", "text/event-stream; charset=utf-8");
        headers.set("X-Accel-Buffering", "no");
        return new Response(stream, { headers });
      }
      const jobId = /^(?:\/workflow)?\/jobs\/([\da-f-]+)$/.exec(url.pathname)?.[1];
      if (req.method === "GET" && jobId) {
        const job = jobs.get(jobId);
        if (!job) return reply({ error: "任务不存在或结果已过期" }, 404);
        if (!url.pathname.startsWith(`${workflowJobs}/`)) return reply(job);
        const format = (url.searchParams.get("format") ?? "json") as WorkflowFormat;
        if (!workflow.definition.formats.includes(format))
          return reply({ error: "工作流不支持该输出格式" }, 400);
        return reply(
          job.status === "completed"
            ? { ...job, output: workflow.represent(job.result, format) }
            : job,
        );
      }
      if (req.method !== "POST" || !jobCollection) {
        return reply({ error: "接口不存在" }, 404);
      }
      if (!accepting) return reply({ error: "模型正在停止" }, 503);
      const contentType =
        req.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
      if (!inputTypes.includes(contentType) || !req.body) {
        return reply({ error: `支持的类型：${inputTypes.join("、")}` }, 415);
      }
      let canvas: MossCanvasSize | undefined;
      const requestedCanvas = url.searchParams.has("resolution") || url.searchParams.has("ratio");
      if (!canSetCanvas && requestedCanvas)
        return reply({ error: "该服务不支持设置生成画布" }, 400);
      if (canSetCanvas) {
        try {
          canvas = readMossCanvas(url.searchParams);
        } catch {
          return reply({ error: "不支持的清晰度或画幅比例" }, 400);
        }
      }
      if (pending >= (modelId === "moss-image-sft" ? 1 : queueLimit))
        return reply({ error: "队列已满，请稍后重试" }, 429);
      pending++;
      let image: Uint8Array;
      try {
        image = await readLimited(req.body, workflow.definition.maxBytes);
        if (
          contentType === "text/plain" &&
          !new TextDecoder("utf-8", { fatal: true }).decode(image).trim()
        ) {
          pending--;
          return reply(
            { error: modelId === "moss-image-sft" ? "请输入画面提示词" : "请输入文本内容" },
            400,
          );
        }
        if (!image.length) {
          pending--;
          return reply({ error: "图片内容为空" }, 400);
        }
      } catch (error) {
        pending--;
        return reply(
          {
            error:
              contentType === "text/plain"
                ? error instanceof RangeError
                  ? modelId === "moss-image-sft"
                    ? "提示词超过 4096 字节"
                    : "原文过长，请分段翻译"
                  : "请输入有效的 UTF-8 文本"
                : "无法读取图片，大小上限为 16 MiB",
          },
          error instanceof RangeError ? 413 : 400,
        );
      }
      const id = crypto.randomUUID();
      update({ id, status: "queued" });
      tail = tail.then(async () => {
        let permit = false;
        let partial = "";
        try {
          permit = gate ? await gate.enter() : true;
          if (!permit) {
            update({
              id,
              status: "failed",
              error: "资源等待超时或服务已停止，请查看资源监控后重试",
            });
            return;
          }
          update({ id, status: "running" });
          const result = workflow.complete(
            await infer(image, contentType, canvas, (chunk) => {
              partial += chunk;
              update({ id, status: "running", partial });
            }),
          );
          update({ id, status: "completed", result });
        } catch (cause) {
          update({
            id,
            status: "failed",
            ...(partial ? { partial } : {}),
            error:
              modelId === "moss-image-sft"
                ? "生图失败，请检查运行环境、可用显存与 30 分钟超时限制"
                : contentType === "text/plain" && cause instanceof RangeError
                  ? "文本超出上下文，请分段翻译"
                  : "推理适配器失败、超时或返回了无效结果",
          });
        } finally {
          if (permit) gate?.leave();
          pending--;
          finished.push(id);
          const expired =
            finished.length > (modelId === "moss-image-sft" ? 3 : historyLimit)
              ? finished.shift()
              : undefined;
          if (expired) jobs.delete(expired);
        }
      });
      return reply({ id, status: "queued" }, 202);
    },
  });
  return {
    url: server.url,
    stop: (closeConnections = false) => server.stop(closeConnections),
    async drain() {
      accepting = false;
      await tail;
      await server.stop(true);
    },
  };
}

async function checkWeights(model: (typeof LOCAL_MODELS)[number], directory: string) {
  for (const { name, sha256 } of model.files) {
    if (!(await verifyModelFile(join(directory, name), sha256))) {
      throw new Error(`${name} 的 SHA-256 与登记值不一致`);
    }
  }
}

async function runService() {
  const [id, root, mode, providerOrFirstArg, ...rest] = process.argv.slice(2);
  const model = LOCAL_MODELS.find((entry) => entry.id === id);
  if (!model || !root) {
    throw new Error(
      "用法：bun serve.ts <模型 ID> <模型根目录或 -> [--cpu | --dml | 适配器命令 ...]",
    );
  }
  if (model.runtime === "research") throw new Error("该模型尚无兼容的运行适配器");
  const managed = mode === "--managed";
  const controlled = managed && isPerformanceMode(rest[0]);
  const profile = performanceModes[managed && isPerformanceMode(rest[0]) ? rest[0] : "balanced"];
  if (managed) setPriority(0, profile.priority);
  let respond: ((ok: boolean) => void) | undefined;
  function request(phase: "load" | "infer") {
    if (process.stdin.readableEnded || closing) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      respond = resolve;
      console.log("REQUEST " + phase);
    });
  }
  const cuda =
    (model.runtime === "moss" || model.runtime === "galtransl" || isTextChat(model.runtime)) &&
    (managed ? providerOrFirstArg === "cuda" : mode === "--cuda");
  const provider = mode === "--dml" || (managed && providerOrFirstArg === "dml") ? "dml" : "cpu";
  const external =
    mode && !managed && !cuda && mode !== "--cpu" && mode !== "--dml"
      ? {
          executable: mode,
          args: providerOrFirstArg === undefined ? rest : [providerOrFirstArg, ...rest],
        }
      : model.runtime === "external"
        ? await loadRuntimeProfile(loadConfig().repositoryRoot, model.id)
        : undefined;
  let closing = false;
  let close: (() => Promise<void>) | undefined;
  async function shutdown() {
    if (closing) return;
    closing = true;
    await close?.();
    process.stdin.pause();
  }
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
  if (managed) {
    if (controlled) {
      const input = createInterface({ input: process.stdin });
      input.on("line", (line) => {
        if (line !== "GO" && line !== "WAIT_FAILED") return;
        respond?.(line === "GO");
        respond = undefined;
      });
    }
    process.stdin.once("end", () => {
      respond?.(false);
      void shutdown();
    });
    process.stdin.resume();
  }
  const { directory, files } = await inspectModel(
    root === "-" ? defaultModelRoot(loadConfig().repositoryRoot) : root,
    model,
  );
  if (!files.every((file) => file.present)) throw new Error(`模型文件缺失或大小不符：${directory}`);
  await checkWeights(model, directory);
  if (controlled && !(await request("load")))
    throw new Error("资源等待超时或服务已停止，请查看资源监控");
  const moss =
    model.runtime === "moss" && !external
      ? await (await import("./moss.ts")).createMoss(directory, profile)
      : undefined;
  const weight = model.files[0];
  if (!weight) throw new Error("模型未登记权重文件");
  const runtime = external
    ? undefined
    : (moss ??
      (isTextChat(model.runtime)
        ? await (await import("./qwen-chat.ts")).createQwenChat(
            join(directory, weight.name),
            cuda,
            profile.threads,
            model.runtime === "lfm-chat" ? "lfm" : "qwen",
          )
        : model.runtime === "galtransl"
          ? await (await import("./galtransl.ts")).createTranslator(
              join(directory, weight.name),
              cuda,
              model.translationProfile,
              profile,
            )
          : await (await import("./wd-tagger.ts")).createWdTagger(
              directory,
              provider,
              profile.threads,
            )));
  if (closing) {
    await runtime?.close();
    return;
  }
  try {
    const server = startModelServer(
      model.id,
      model.port,
      runtime?.infer ??
        (async (image, contentType) => {
          if (!external) throw new Error("模型适配器未配置");
          const adapter = spawn(external.executable, external.args, {
            env: { ...process.env, RANXIN_MODEL_DIR: directory, RANXIN_IMAGE_TYPE: contentType },
            stdio: ["pipe", "pipe", "ignore"],
            windowsHide: true,
          });
          const exited = new Promise<number | null>((resolve, reject) => {
            adapter.once("close", resolve);
            adapter.once("error", reject);
          });
          adapter.stdin.on("error", () => {});
          adapter.stdin.end(image);
          const timeout = setTimeout(() => adapter.kill("SIGKILL"), 120_000);
          try {
            const [output, code] = await Promise.all([
              readLimited(Readable.toWeb(adapter.stdout), 256 * 1024),
              exited,
            ]);
            if (code !== 0) throw new Error("适配器退出失败");
            return JSON.parse(output.toString());
          } finally {
            clearTimeout(timeout);
            if (adapter.exitCode === null) adapter.kill("SIGKILL");
          }
        }),
      model.inputTypes,
      external ? "external" : cuda || moss ? "cuda" : provider,
      !external && model.runtime === "wd-tagger",
      controlled
        ? { enter: () => request("infer"), leave: () => console.log("RELEASE") }
        : undefined,
    );
    close = async () => {
      await server.drain();
      await runtime?.close();
    };
    console.log(managed ? "READY" : `${model.name} · ${server.url}`);
  } catch (error) {
    await runtime?.close();
    throw error;
  }
}

if (import.meta.main) {
  try {
    await runService();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "模型启动失败");
    process.stdin.pause();
    process.exitCode = 1;
  }
}
