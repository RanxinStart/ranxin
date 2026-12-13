import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { commandEnv, commands, type Step, validCwd } from "../../../../../scripts/engineering.mts";
import type { WorkbenchConfig } from "../../config.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { assertLocalOrigin, type Route, readJsonBody } from "../../router.ts";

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
    function collect(chunk: Buffer) {
      received += chunk.length;
      for (const line of chunk.toString().split(/\r?\n/)) {
        if (
          /^\s*(?:\d+ (?:pass|fail|tests?|warnings?|errors?)|Checked \d+ files|Found \d+ (?:errors?|warnings?)|✓ built in [\d.]+[ms]+)\.?\s*$/.test(
            line,
          ) &&
          job.logs.length < 100
        )
          job.logs.push(line.trim());
      }
    }
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.once("error", () => {
      job.logs.push("无法启动，请检查本地工具链");
      resolve(false);
    });
    child.once("close", (code, signal) => {
      if (step.args[1] === "scripts/archify.mjs" && code === 2) {
        job.logs.push("报告已生成，存在待核对的警告或错误，请打开架构诊断");
        job.state = "attention";
      }
      job.logs.push("退出 " + (code ?? signal) + " · 输出 " + received + " B");
      resolve(code === 0);
    });
  });
}
export function jobsRoutes(config: WorkbenchConfig): Route[] {
  const root = config.repositoryRoot;
  const jobs: Job[] = [];
  const pending: { job: Job; steps: Step[] }[] = [];
  let running = false;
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
          job.logs.push("目录或工具不可用");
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
  return [
    {
      method: "GET",
      segments: ["api", "jobs"],
      handler: async () =>
        jsonResult({
          jobs,
          options: options(),
          ports: await Promise.all(
            [...new Set([4311, 4320, config.port, 5173, 1420])].filter(Boolean).map(listening),
          ),
        }),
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
