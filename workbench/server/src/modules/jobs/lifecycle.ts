import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type {
  BatchCheck,
  ExternalServicePanel,
} from "../../../../shared/external-service-panel.ts";
import { AppError } from "../../error.ts";
import type { catalog } from "./catalog.ts";
import { readExternalPanel } from "./external-panel.ts";
import { probe } from "./health.ts";
import { scriptDiagnosis } from "./script-diagnosis.ts";
import { inspectSczqBatch, type OwnedProcess } from "./sczq-batch.ts";
import { sczqEnvironments } from "./sczq-environments.ts";

type Registry = ReturnType<typeof catalog>;
type Config = { script: string; sha256: string; withBatch: boolean };
type Action = "start" | "restart" | "stop";
type Listen = (port: number) => Promise<{ busy: boolean }>;
type RecordEvent = (id: string, message: string) => void;
type Launch = (
  script: string,
  action: Action,
  batch: boolean,
  exit: (success: boolean) => void,
) => Promise<void>;
const id = "lifecycle-sczq";
const ports = [3258, 8058];
const endpoints = [
  { id: "frontend", label: "业务前端", url: "http://127.0.0.1:3258/bizhub/" },
  { id: "backend", label: "后端健康检查", url: "http://127.0.0.1:8058/health", requireOk: true },
];
const approvedChecks = endpoints.map(({ id }) => id);
const projectPath = (script: string) => join(dirname(dirname(script)), "sczq-business-platform");
const filename = (registry: Registry) => join(registry.home, "sczq.json");
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
function trusted(config: Config) {
  const { script, sha256, withBatch } = config;
  if (
    typeof script !== "string" ||
    typeof withBatch !== "boolean" ||
    typeof sha256 !== "string" ||
    !isAbsolute(script) ||
    /^[/\\]{2}/.test(script) ||
    basename(script) !== "sczq-dev.ps1" ||
    basename(dirname(script)) !== "07-脚本"
  )
    throw new AppError(409, "SCZQ 本机授权配置无效");
  const stat = lstatSync(script);
  const project = projectPath(script);
  if (
    !stat.isFile() ||
    stat.size > 1048576 ||
    realpathSync.native(script) !== resolve(script) ||
    !lstatSync(project).isDirectory() ||
    realpathSync.native(project) !== resolve(project)
  )
    throw new AppError(409, "脚本或项目目录不符合授权范围");
  if (createHash("sha256").update(readFileSync(script)).digest("hex") !== sha256)
    throw new AppError(409, "脚本内容变更，需在本机核实后重新登记");
  return project;
}
// Called from the local CLI only. No HTTP route can write a script or its hash.
export function registerSczq(registry: Registry, config: Config) {
  trusted(config);
  if (registry.read().some((row) => ports.includes(row.port)))
    throw new AppError(409, "端口已有其他登记，不能重复登记 SCZQ");
  const file = filename(registry);
  mkdirSync(registry.home, { recursive: true });
  const tmp = file + "." + randomUUID();
  writeFileSync(
    tmp,
    JSON.stringify(
      { script: config.script, sha256: config.sha256, withBatch: config.withBatch },
      null,
      2,
    ),
    { mode: 0o600, flag: "wx" },
  );
  renameSync(tmp, file);
  registry.audit("register", id);
  return { id, withBatch: config.withBatch, ports };
}
function readConfig(registry: Registry): Config {
  try {
    const file = filename(registry);
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.size > 8192) throw Error();
    const config: Config = JSON.parse(readFileSync(file, "utf8"));
    trusted(config);
    return config;
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError(409, "SCZQ 脚本或本机授权配置不可用");
  }
}
async function readInstance(
  project: string,
): Promise<{ instance: string; processes: OwnedProcess[] } | undefined> {
  const file = join(project, ".local", "runtime", "sczq-dev-processes.json");
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const stat = lstatSync(file, { throwIfNoEntry: false });
      if (!stat) return undefined;
      if (!stat.isFile() || stat.size > 1048576 || realpathSync.native(file) !== file)
        throw Error();
      const state = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
      if (
        typeof state?.instance === "string" &&
        uuid.test(state.instance) &&
        Array.isArray(state.processes) &&
        state.processes.every(
          (p: { id: number; created: number }) =>
            Number.isInteger(p?.id) && p.id > 0 && Number.isInteger(p.created) && p.created > 0,
        )
      )
        return { instance: state.instance, processes: state.processes };
    } catch {
      /* The script rewrites this file in place on each heartbeat. */
    }
    await delay(40);
  }
  throw new AppError(409, "脚本状态文件正在写入或无法校验，请刷新重试");
}
export function scriptArgs(script: string, action: Action, batch: boolean) {
  return [
    "-NoProfile",
    "-NonInteractive",
    "-File",
    script,
    "-Action",
    { start: "Start", stop: "Stop", restart: "Restart" }[action],
    ...(batch && action !== "stop" ? ["-WithBatch"] : []),
  ];
}
const launch: Launch = (script, action, batch, exit) =>
  new Promise((resolve, reject) => {
    const system = process.env.SystemRoot;
    if (process.platform !== "win32" || !system)
      throw new AppError(409, "SCZQ 需要 Windows PowerShell");
    const exe = join(system, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    // Start and Restart stay alive as supervisors. They own their process trees.
    // detached 在 Windows 下会让 PowerShell 直接退出而不执行脚本，改用 unref 保持不阻塞。
    const child = spawn(exe, scriptArgs(script, action, batch), {
      cwd: dirname(script),
      windowsHide: true,
      shell: false,
      stdio: "ignore",
    });
    child.once("error", () => reject(new AppError(503, "无法启动 PowerShell 脚本")));
    child.once("exit", (code) => exit(code === 0));
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
export function sczqController(
  registry: Registry,
  listen: Listen,
  record: RecordEvent,
  run = launch,
  check = probe,
  now = Date.now,
  checkBatch = inspectSczqBatch,
) {
  let pending:
    | { action: Action; batch: boolean; instance?: string; ready?: boolean; since: number }
    | undefined;
  let checking = false,
    issue = "";
  function report(text: string) {
    record(id, text);
  }
  async function status() {
    if (!existsSync(filename(registry))) return [];
    const base = {
      dir: id,
      name: "SCZQ 开发服务",
      externalName: "SCZQ",
      externalId: "sczq",
      kind: "lifecycle",
      project: "",
      port: 3258,
      manual: false,
      managedExternally: true,
    };
    let config: Config;
    try {
      config = readConfig(registry);
    } catch (e) {
      return [
        {
          ...base,
          path: "",
          state: "missing",
          busy: false,
          withBatch: true,
          probes: [],
          logs: [],
          canStart: false,
          canStop: false,
          canRestart: false,
          issue: (e as AppError).message,
        },
      ];
    }
    const path = projectPath(config.script);
    let panel: ExternalServicePanel | undefined;
    let panelIssue = "";
    try {
      panel = readExternalPanel(path, ports, approvedChecks);
    } catch {
      panelIssue = "项目的 workbench-service.json 无法读取或不符合要求，已保留原有管理方式。";
    }
    const logs = ["frontend", "backend", "batch"].flatMap((key) =>
      ["", ".err"].map((suffix) => ({
        label: key + (suffix ? " 错误" : " 输出"),
        path: join(path, ".local", "sczq-" + key + suffix + ".log"),
      })),
    );
    const observed = pending;
    const [observations, listeners] = await Promise.all([
      Promise.all(endpoints.map((endpoint) => check(endpoint))),
      Promise.all(ports.map(listen)),
    ]);
    const probes =
      panel?.serviceChecks?.map(({ id, label }) => {
        // The declaration only controls labels/order; readiness still runs the two trusted checks.
        const observation = observations.find((item) => item.id === id);
        if (!observation) throw Error("missing approved check observation");
        return { ...observation, label };
      }) ?? observations;
    let runtime: Awaited<ReturnType<typeof readInstance>>;
    let invalid = "";
    try {
      runtime = await readInstance(path);
    } catch (e) {
      invalid = (e as AppError).message;
    }
    const instance = runtime?.instance;
    const healthy = observations.every((p) => p.ok);
    const busy = listeners.some((p) => p.busy) || probes.some((p) => p.status !== null);
    if (
      pending &&
      observed === pending &&
      !pending.ready &&
      pending.action !== "stop" &&
      instance &&
      pending.instance !== instance &&
      healthy
    ) {
      pending.ready = true;
      report("前后端健康检查通过");
    }
    // PowerShell checks HTTP status only. Its supervisor may stay alive even
    // when the stricter backend JSON check has not passed after 180 seconds.
    const expired =
      pending && !pending.ready && pending.action !== "stop" && now() - pending.since >= 180_000;
    const transition = !!pending && !pending.ready && !expired;
    const state =
      invalid || expired
        ? "failed"
        : transition
          ? pending?.action === "stop"
            ? "stopping"
            : "starting"
          : !instance
            ? busy
              ? "occupied"
              : issue
                ? "failed"
                : "idle"
            : healthy
              ? "running"
              : "failed";
    const canStop =
      !invalid &&
      !!instance &&
      !checking &&
      pending?.action !== "stop" &&
      pending?.instance !== instance;
    let batchCheck: BatchCheck | undefined;
    if (panel?.batch) {
      if (invalid) batchCheck = "unknown";
      else if (transition && pending?.action !== "stop" && pending?.batch) batchCheck = "starting";
      else if (runtime)
        batchCheck = await checkBatch(path, runtime.processes).catch<BatchCheck>(() => "unknown");
      else batchCheck = "stopped";
    }
    return [
      {
        ...base,
        path,
        panel,
        panelIssue,
        batchCheck,
        logs,
        probes,
        instance,
        state,
        busy,
        withBatch: pending?.batch ?? config.withBatch,
        canStart: !invalid && !checking && !pending && !instance && !busy,
        canStop,
        canRestart: canStop && !transition,
        issue:
          invalid ||
          (expired
            ? "180 秒内未通过健康检查，请核对两个端点和后端 JSON 状态。脚本仍由项目管理。"
            : state === "occupied"
              ? "检测到端口监听，但无脚本实例，未接管。"
              : state === "failed"
                ? issue || "健康检查未通过，请查看前后端日志。"
                : undefined),
      },
    ];
  }
  async function execute(input: Record<string, unknown>) {
    const { action, instance, withBatch } = input;
    if (
      (action !== "start" && action !== "restart" && action !== "stop") ||
      input.id !== id ||
      Object.keys(input).some((k) => !["id", "instance", "action", "withBatch"].includes(k)) ||
      (withBatch !== undefined && typeof withBatch !== "boolean")
    )
      throw new AppError(400, "脚本只允许启停、重启与批处理选项");
    if (checking) throw new AppError(409, "正在处理操作，请稍后重试");
    checking = true;
    try {
      const config = readConfig(registry);
      const project = projectPath(config.script);
      if (
        action === "start" &&
        (pending ||
          instance !== undefined ||
          (await Promise.all(ports.map(listen))).some((s) => s.busy))
      )
        throw new AppError(409, "端口被占用或脚本正在执行");
      const current = (await readInstance(project))?.instance;
      if (
        action === "start"
          ? !!current
          : !current ||
            current !== instance ||
            pending?.action === "stop" ||
            pending?.instance === current
      )
        throw new AppError(409, "脚本实例已变化或未登记，请刷新后重试");
      const lastConfig = readConfig(registry);
      if (config.script !== lastConfig.script || config.sha256 !== lastConfig.sha256)
        throw new AppError(409, "本机登记已变化，请刷新");
      const operation = {
        action,
        since: now(),
        batch: action !== "stop" && (withBatch ?? config.withBatch),
        instance: current,
      } as const;
      const previous = pending;
      pending = operation;
      issue = "";
      try {
        await run(config.script, action, operation.batch, (success) => {
          if (pending !== operation) return;
          pending = undefined;
          if (!success)
            issue =
              action === "stop"
                ? "停止脚本执行失败，请检查项目运行记录。"
                : scriptDiagnosis(project, operation.since, operation.batch);
          report(success ? "脚本已退出" : issue);
        });
      } catch (e) {
        pending = previous;
        throw e;
      }
      registry.audit(action, id);
      report(
        action === "stop"
          ? "已请求脚本停止"
          : (action === "restart" ? "已请求重启" : "已请求启动") +
              (operation.batch ? " · 含批处理" : " · 不含批处理"),
      );
    } finally {
      checking = false;
    }
  }
  function environments() {
    if (!existsSync(filename(registry))) throw new AppError(404, "没有对应的服务登记");
    return sczqEnvironments(projectPath(readConfig(registry).script));
  }
  return { id, status, execute, environments, isBusy: () => checking || !!pending };
}
