import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { commandEnv, commands, type Step, validCwd } from "../../../../../scripts/engineering.mts";
import { WORKBENCH_APP_PORTS } from "../../../../shared/ports.ts";
import type { WorkbenchConfig } from "../../config.ts";
import { requestPort } from "../../desktop/port.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { assertLocalOrigin, type Route, readJsonBody } from "../../router.ts";

import { catalog } from "./catalog.ts";
import { devServices } from "./dev.ts";
import { localUrl, probe } from "./health.ts";
import { sczqController } from "./lifecycle.ts";

type Job = {
  id: string;
  dir: string;
  action: string;
  state: string;
  at: string;
  logs: string[];
  done: number;
  total: number;
};
function listening(port: number) {
  return new Promise<{ port: number; busy: boolean }>((resolve) => {
    const socket = connect(port, "127.0.0.1");
    function end(busy: boolean) {
      socket.destroy();
      resolve({ port, busy });
    }
    socket
      .once("connect", () => end(true))
      .once("error", () => end(false))
      .setTimeout(500, () => end(false));
  });
}
// Only known categories and numeric compiler codes may leave the process.
export function diagnosis(line: string) {
  const code = line.match(/\berror (TS\d{3,6})\b/i)?.[1];
  if (code) return "TypeScript 类型检查失败 · " + code.toUpperCase();
  const rust = line.match(/\berror\[(E\d{4})\]/)?.[1];
  if (rust) return "Rust 编译失败 · " + rust;
  if (/EADDRINUSE|address already in use/i.test(line)) return "端口已被占用";
  if (/ENOSPC|no space left/i.test(line)) return "磁盘空间不足";
  if (/EACCES|permission denied/i.test(line)) return "文件或进程权限不足";
  if (/cannot find (?:package|module)|module not found|failed to resolve import/i.test(line))
    return "依赖或导入路径无法解析";
  if (/command not found|not recognized as|ENOENT/i.test(line)) return "命令或所需文件不存在";
  if (/lock file .*needs to be updated|lockfile .*frozen/i.test(line))
    return "锁文件与依赖清单不一致";
  if (/ECONNREFUSED|connection refused/i.test(line)) return "依赖服务拒绝连接";
  if (/ETIMEDOUT|ENOTFOUND|failed to download/i.test(line)) return "网络连接或依赖下载失败";
  if (/test result: FAILED|^\s*[1-9]\d* fail\b|^\(fail\)/i.test(line)) return "测试存在未通过用例";
  if (/^\s*Found [1-9]\d* errors?\b/.test(line)) return "静态检查报告错误";
  if (/could not compile/i.test(line)) return "Rust 编译失败";
  return "";
}
function execute(root: string, step: Step, job: Job) {
  return new Promise<boolean>((resolve) => {
    const [exe, ...args] = step.args;
    if (!exe) return resolve(false);
    job.logs.push(step.cwd + " › " + step.args.join(" "));
    const child = spawn(exe, args, {
      cwd: validCwd(root, step.cwd),
      env: commandEnv(),
      shell: false,
      windowsHide: true,
      timeout: 900000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    // Keep only tool summaries, never stream raw process output to the browser.
    let received = 0;
    let reason = "";
    const started = Date.now();
    function processLine(raw: string) {
      const line = stripVTControlCharacters(raw);
      reason ||= diagnosis(line);
      if (
        /^\s*(?:\d+ (?:pass|fail|tests?|warnings?|errors?)|Checked \d+ files|Found \d+ (?:errors?|warnings?)|✓ built in [\d.]+[ms]+)\.?\s*$/.test(
          line,
        ) &&
        job.logs.length < 100
      )
        job.logs.push(line.trim());
    }
    for (const stream of [child.stdout, child.stderr]) {
      let tail = "";
      stream.on("data", (chunk: Buffer) => {
        received += chunk.length;
        const lines = (tail + chunk.toString()).split(/\r?\n/);
        tail = (lines.pop() ?? "").slice(-4096);
        for (const line of lines) processLine(line);
      });
      stream.on("end", () => processLine(tail));
    }
    child.once("error", () => {
      job.logs.push("失败原因 · 无法启动，请检查本地工具链");
      resolve(false);
    });
    child.once("close", (code, signal) => {
      if (step.args[1] === "scripts/archify.mjs" && code === 2) {
        job.logs.push("报告已生成，存在待核对的警告或错误，请打开架构诊断");
        job.state = "attention";
        job.done++;
      } else if (code !== 0 && !job.logs.at(-1)?.startsWith("失败原因")) {
        job.logs.push(
          "失败原因 · " +
            (Date.now() - started >= 900000
              ? "步骤超过 15 分钟"
              : reason ||
                (signal
                  ? "进程被终止"
                  : "步骤 " + (job.done + 1) + " 退出码 " + code + "，未匹配详细诊断")),
        );
      }
      job.logs.push(
        "退出 " +
          (code ?? signal) +
          " · 输出 " +
          received +
          " B · 耗时 " +
          ((Date.now() - started) / 1000).toFixed(1) +
          " 秒",
      );
      resolve(code === 0);
    });
  });
}
export function jobsRoutes(
  config: WorkbenchConfig,
  signal?: AbortSignal,
  trackBusy?: (check: () => boolean) => void,
): Route[] {
  const root = config.repositoryRoot;
  let stopEpoch = 0;
  const registry = catalog(root, config.servicesBase);
  const dev = devServices(root, listening, signal, registry);
  const lifecycle = sczqController(registry, listening, dev.record);
  const jobs: Job[] = [];
  const pending: { job: Job; steps: Step[] }[] = [];
  let running = false;
  trackBusy?.(() => running || pending.length > 0 || dev.active().length > 0 || lifecycle.isBusy());
  async function drain() {
    if (running) return;
    running = true;
    try {
      while (pending.length) {
        const item = pending.shift()!;
        const { job, steps } = item;
        job.state = "running";
        try {
          for (const step of steps) {
            if (!(await execute(root, step, job))) break;
            job.done++;
          }
        } catch {
          job.logs.push("失败原因 · 目录或工具不可用");
        }
        if (job.state !== "attention") job.state = job.done === job.total ? "passed" : "failed";
      }
    } finally {
      running = false;
    }
  }
  function options() {
    const catalog = JSON.parse(readFileSync(join(root, "projects.json"), "utf8"));
    return Object.keys(catalog)
      .filter((d) => catalog[d][3] !== "archived")
      .map((dir) => {
        const actions = commands(root, dir);
        return {
          dir,
          name: catalog[dir][1],
          actions: Object.keys(actions).filter(
            (key) =>
              ["build", "check", "test", "dev", "archify"].includes(key) && actions[key]?.length,
          ),
        };
      });
  }
  const eligible = (rows = options()) =>
    rows.filter((o) => o.actions.includes("dev")).map((o) => o.dir);
  return [
    {
      method: "GET",
      segments: ["api", "services", "environment"],
      handler: async ({ req, url }) => {
        assertLocalOrigin(req);
        if (
          req.headers["x-ranxin-view"] !== "environment" ||
          (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")
        )
          throw new AppError(403, "仅允许工作台读取环境地址");
        if (url.searchParams.get("id") !== lifecycle.id)
          throw new AppError(404, "没有对应的环境配置");
        return jsonResult(lifecycle.environments());
      },
    },
    {
      method: "GET",
      segments: ["api", "services"],
      handler: async ({ req }) => {
        const projects = registry.mine();
        const rows = registry.read();
        const [sczq, checks, states] = await Promise.all([
          lifecycle.status(),
          Promise.all(
            rows
              .filter((r) => r.kind === "health")
              .map(async (row) => {
                const endpoint = await probe(
                  {
                    id: "health",
                    label: "HTTP 健康检查",
                    url: row.url ?? "",
                  },
                  requestPort(req) ?? config.port,
                );
                return {
                  dir: row.id,
                  name: row.name,
                  project: row.project,
                  path: row.path,
                  port: row.port,
                  kind: row.kind,
                  manual: true,
                  externalId: row.externalId,
                  externalName: row.externalName,
                  state: endpoint.ok ? "running" : "failed",
                  busy: endpoint.status !== null,
                  probes: [endpoint],
                  managedExternally: true,
                  canStart: false,
                  canStop: false,
                  canRestart: false,
                };
              }),
          ),
          dev.status([
            ...eligible().filter((d) => projects.some((p) => p.dir === d)),
            ...rows.map((r) => r.id),
          ]),
        ]);
        return jsonResult({
          repositoryRoot: root,
          projects,
          events: dev.events,
          services: [
            ...sczq,
            ...checks,
            ...states.map((state) => {
              const row = rows.find((r) => r.id === state.dir);
              const project = projects.find((p) => p.dir === state.dir);
              return {
                ...state,
                name: row?.name ?? project?.name ?? state.dir,
                path: row?.path ?? (project ? join(project.path, "web") : state.dir),
                instance: dev.instance(state.dir),
                issue: dev.issue(state.dir),
                externalId: row && !row.project ? (row.externalId ?? row.id) : undefined,
                externalName: row && !row.project ? (row.externalName ?? row.name) : undefined,
                project: row?.project ?? state.dir,
                kind: row?.kind ?? "vite",
                manual: !!row,
              };
            }),
          ],
        });
      },
    },
    {
      method: "POST",
      segments: ["api", "services"],
      handler: async ({ req }) => {
        assertLocalOrigin(req);
        if (
          req.headers.origin !== "http://" + req.headers.host ||
          req.headers["x-ranxin-action"] !== "run"
        )
          throw new AppError(403, "仅允许本机同源操作");
        const input = (await readJsonBody(req, 4096)) as Record<string, unknown>;
        if (!input || typeof input !== "object") throw new AppError(400, "参数无效");
        const { action, id } = input;
        if (id === lifecycle.id) {
          await lifecycle.execute(input);
          return jsonResult({ ok: true }, 202);
        }
        if (action === "add") {
          if (input.kind === "health") localUrl(input.url, requestPort(req) ?? config.port);
          const row = registry.add(input);
          dev.record(row.id, "已登记服务");
          return jsonResult(row);
        }
        if (action === "stopAll") {
          if (input.instances !== undefined) {
            const expected = dev
              .active()
              .map((id) => dev.instance(id))
              .sort();
            if (
              !Array.isArray(input.instances) ||
              input.instances.some((id) => typeof id !== "string") ||
              JSON.stringify(input.instances.sort()) !== JSON.stringify(expected)
            )
              throw new AppError(409, "托管列表已变化，请刷新后重新确认");
          }
          stopEpoch++;
          dev.stopAll();
          registry.audit(action, "*");
          return jsonResult({ ok: true });
        }
        if (typeof id !== "string") throw new AppError(400, "请选择服务");
        if (input.instance !== undefined && input.instance !== dev.instance(id))
          throw new AppError(409, "服务实例已变化，请刷新");
        const registered = () => registry.read().some((r) => r.id === id);
        const epoch = stopEpoch;
        const allowed = () =>
          epoch === stopEpoch &&
          (registered() || (eligible().includes(id) && registry.mine().some((p) => p.dir === id)));
        if (action === "remove" && registered()) {
          if (dev.active().includes(id)) throw new AppError(409, "请先停止该服务");
          registry.remove(id);
          dev.record(id, "已移除登记");
        } else if (action === "stop" || action === "start" || action === "restart") {
          if (action === "restart" && !allowed()) throw new AppError(409, "项目已移除，无法重启");
          if (action !== "start") dev.stop(id);
          if (action === "restart") {
            for (let i = 0; i < 120 && dev.active().includes(id); i++)
              await new Promise((r) => setTimeout(r, 100));
          }
          if (action !== "stop") await dev.start(id, allowed);
          registry.audit(action, id);
        } else throw new AppError(400, "无效操作");
        return jsonResult({ ok: true });
      },
    },
    {
      method: "GET",
      segments: ["api", "jobs"],
      handler: async () => {
        const choices = options();
        return jsonResult({
          jobs,
          options: choices,
          services: await dev.status(eligible(choices), true),
          ports: await Promise.all(
            [...new Set([...WORKBENCH_APP_PORTS, config.port, 5173, 1420])]
              .filter(Boolean)
              .map(listening),
          ),
        });
      },
    },
    {
      method: "POST",
      segments: ["api", "jobs"],
      handler: async ({ req }) => {
        assertLocalOrigin(req);
        if (
          !req.headers.origin ||
          req.headers.origin !== "http://" + req.headers.host ||
          req.headers["x-ranxin-action"] !== "run"
        )
          throw new AppError(403, "仅允许同源工作台提交任务");
        const input = await readJsonBody(req, 2048);
        if (
          !input ||
          typeof input !== "object" ||
          !("dir" in input) ||
          !("action" in input) ||
          typeof input.dir !== "string" ||
          typeof input.action !== "string"
        )
          throw new AppError(400, "无效任务");
        const { dir, action } = input;
        if (action === "dev:start" || action === "dev:stop") {
          if (Object.keys(input).length !== 2) throw new AppError(400, "服务操作不接受附加参数");
          if (action === "dev:start") await dev.start(dir, () => eligible().includes(dir));
          else dev.stop(dir);
          const job = {
            id: randomUUID(),
            dir,
            action,
            state: "accepted",
            at: new Date().toISOString(),
            logs: ["请求已受理，实际状态见本机开发服务"],
            done: 1,
            total: 1,
          };
          jobs.unshift(job);
          jobs.splice(60);
          return jsonResult(job, 202);
        }
        if (
          !["check", "test", "build", "archify"].includes(action) ||
          !options().some((o) => o.dir === dir && o.actions.includes(action))
        )
          throw new AppError(400, "任务未登记");
        if (
          pending.length >= 8 ||
          jobs.some(
            (j) => j.dir === dir && j.action === action && ["running", "queued"].includes(j.state),
          )
        )
          throw new AppError(409, "任务重复或队列已满");
        const steps = commands(root, dir)[action]!;
        const job = {
          id: randomUUID(),
          dir,
          action,
          state: "queued",
          at: new Date().toISOString(),
          logs: [],
          done: 0,
          total: steps.length,
        };
        jobs.unshift(job);
        jobs.splice(60);
        pending.push({ job, steps });
        void drain();
        return jsonResult(job, 202);
      },
    },
  ];
}
