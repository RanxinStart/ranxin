import { randomBytes, randomUUID } from "node:crypto";
import {
  appendFileSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  type AutomationRun,
  type AutomationScript,
  type AutomationTarget,
  isAutomationRun,
  isAutomationScript,
  isAutomationTarget,
  isEnvironmentLabel,
  isRecord,
  isSensitiveName,
  RUN_ID_RE,
  SCRIPT_ID_RE,
  type ScriptDraft,
  SECRET_MASK,
  TARGET_ID_RE,
  type TargetDraft,
} from "../../../../shared/automation.ts";
import { AppError } from "../../error.ts";

const REGISTRY_LIMIT = 2 * 1024 * 1024;
const RUNS_LIMIT = 4 * 1024 * 1024;
const DISK_LOG_LIMIT = 1024 * 1024;
const READ_LOG_LIMIT = 512 * 1024;
const MAX_RUNS = 100;
const MAX_SCRIPTS = 500;
const MAX_TARGETS = 200;

function ensureDirectory(path: string, create = true) {
  const missing: string[] = [];
  let current = resolve(path);
  while (true) {
    const info = lstatSync(current, { throwIfNoEntry: false });
    // A real child can still have a symlinked parent.
    if (info) {
      if (!info.isDirectory() || info.isSymbolicLink()) {
        throw new Error("自动化存储目录包含符号链接或非目录节点");
      }
    } else {
      missing.push(current);
    }
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  if (!create) return;
  for (const dir of missing.reverse()) {
    mkdirSync(dir, { mode: 0o700 });
  }
  const finalInfo = lstatSync(resolve(path), { throwIfNoEntry: true });
  if (!finalInfo.isDirectory() || finalInfo.isSymbolicLink()) {
    throw new Error("自动化存储目录创建后校验失败");
  }
}

function readJsonFile(file: string, limit: number): unknown | null {
  const info = lstatSync(file, { throwIfNoEntry: false });
  if (!info) return null;
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > limit) {
    throw new Error("invalid file");
  }
  return JSON.parse(readFileSync(file, "utf8")) as unknown;
}

function atomicWriteJson(file: string, value: unknown) {
  const existing = lstatSync(file, { throwIfNoEntry: false });
  if (existing && (!existing.isFile() || existing.isSymbolicLink() || existing.nlink !== 1)) {
    throw new AppError(409, "自动化存储文件已被替换为异常节点，未覆盖");
  }
  const content = JSON.stringify(value);
  if (Buffer.byteLength(content) > RUNS_LIMIT) {
    throw new AppError(500, "自动化记录超出存储大小上限");
  }
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, content, { encoding: "utf8", flag: "wx", mode: 0o600, flush: true });
    renameSync(temp, file);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(500, "无法写入自动化脚本存储文件，请检查磁盘与目录权限");
  } finally {
    try {
      unlinkSync(temp);
    } catch {
      // 临时文件已重命名或不存在
    }
  }
}

function uniqueIds(items: readonly { id: string }[]): boolean {
  return new Set(items.map((item) => item.id)).size === items.length;
}

// Earlier templates allowed secrets in ordinary parameter fields. Sanitize before
// validation, without overwriting the registry merely because the app was opened.
function readScript(input: unknown): AutomationScript {
  if (!isRecord(input) || !Array.isArray(input.params)) throw new Error("invalid script");
  const params = input.params.map((param: unknown) => {
    if (!isRecord(param) || typeof param.name !== "string") return param;
    const unsafeEnv =
      param.name === "env" &&
      Array.isArray(param.options) &&
      [param.defaultValue, ...param.options].some(
        (v) => typeof v === "string" && v && !isEnvironmentLabel(v),
      );
    if (
      param.secret === true &&
      param.defaultValue === "" &&
      Array.isArray(param.options) &&
      !param.options.length
    )
      return param;
    if (!param.secret && !unsafeEnv && !isSensitiveName(param.name)) return param;
    return { ...param, secret: true, defaultValue: "", options: [], pattern: "" };
  });
  const script = { ...input, params };
  if (!isAutomationScript(script)) throw new Error("invalid script");
  return script;
}

function readRun(input: unknown, scripts: AutomationScript[]): AutomationRun {
  if (!isAutomationRun(input)) throw new Error("invalid run");
  const script = scripts.find((item) => item.id === input.scriptId);
  let protect = false;
  const params = input.params.map((param) => {
    if (param.secret) return param;
    const sensitive =
      isSensitiveName(param.name) ||
      (param.name === "env" && param.value && !isEnvironmentLabel(param.value)) ||
      script?.params.some((p) => p.name === param.name && p.secret);
    if (!sensitive) return param;
    protect = true;
    return { ...param, secret: true, value: SECRET_MASK };
  });
  // Old log files may contain unlabelled echoes or split values. Never replay them.
  return protect ? { ...input, params, protectedLog: true, results: [] } : input;
}

export class AutomationStore {
  readonly baseDir: string;
  readonly logsDir: string;
  readonly tmpDir: string;
  readonly workDir: string;
  private readonly registryFile: string;
  private readonly runsFile: string;
  private scripts: AutomationScript[] = [];
  private targets: AutomationTarget[] = [];
  private runs: AutomationRun[] = [];
  private readonly pendingLogs = new Map<string, string[]>();
  private readonly logBytes = new Map<string, number>();
  private readonly cappedLogs = new Set<string>();
  private logTimer: ReturnType<typeof setTimeout> | null = null;
  private loadProblem: string | null = null;

  constructor(baseDir: string) {
    this.baseDir = resolve(baseDir);
    this.logsDir = join(this.baseDir, "logs");
    this.tmpDir = join(this.baseDir, "tmp");
    this.workDir = join(this.baseDir, "work");
    this.registryFile = join(this.baseDir, "registry.json");
    this.runsFile = join(this.baseDir, "runs.json");

    try {
      // 只读访问不应创建工作区；首次登记或运行时再建目录。
      for (const dir of [this.baseDir, this.logsDir, this.tmpDir, this.workDir])
        ensureDirectory(dir, false);
      this.load();
    } catch (error) {
      this.scripts = [];
      this.targets = [];
      this.runs = [];
      this.loadProblem =
        error instanceof AppError
          ? error.message
          : "自动化存储目录不可用或包含符号链接，未做任何写入";
    }
  }

  private assertHealthy() {
    if (this.loadProblem) throw new AppError(409, this.loadProblem);
  }

  private ensureStorage() {
    try {
      ensureDirectory(this.baseDir);
      ensureDirectory(this.logsDir);
      ensureDirectory(this.tmpDir);
      ensureDirectory(this.workDir);
    } catch {
      throw new AppError(409, "自动化存储目录不可用或包含符号链接，未做任何写入");
    }
  }

  ensureRuntimeDirs() {
    this.assertHealthy();
    this.ensureStorage();
  }

  private load() {
    try {
      const registry = readJsonFile(this.registryFile, REGISTRY_LIMIT);
      if (registry !== null) {
        if (
          typeof registry !== "object" ||
          registry === null ||
          !("version" in registry) ||
          registry.version !== 1 ||
          !("scripts" in registry) ||
          !Array.isArray(registry.scripts) ||
          registry.scripts.length > MAX_SCRIPTS ||
          !("targets" in registry) ||
          !Array.isArray(registry.targets) ||
          registry.targets.length > MAX_TARGETS ||
          !registry.targets.every(isAutomationTarget) ||
          !uniqueIds(registry.targets) ||
          Object.keys(registry).some((key) => !["version", "scripts", "targets"].includes(key))
        ) {
          throw new Error("invalid registry");
        }
        this.scripts = registry.scripts.map(readScript);
        if (!uniqueIds(this.scripts)) throw new Error("duplicate script ID");
        this.targets = registry.targets as AutomationTarget[];
      }

      const runData = readJsonFile(this.runsFile, RUNS_LIMIT);
      if (runData !== null) {
        if (
          typeof runData !== "object" ||
          runData === null ||
          !("version" in runData) ||
          runData.version !== 1 ||
          !("runs" in runData) ||
          !Array.isArray(runData.runs) ||
          runData.runs.length > MAX_RUNS ||
          Object.keys(runData).some((key) => !["version", "runs"].includes(key))
        ) {
          throw new Error("invalid runs");
        }
        const now = Date.now();
        let orphans = false;
        this.runs = runData.runs.map((raw: unknown) => {
          const run = readRun(raw, this.scripts);
          if (run.state !== "running") return run;
          orphans = true;
          const endedAt = new Date(now).toISOString();
          const note =
            "\n[系统] 工作台服务已重启，上次进程已退出，该次运行标记为中断（不会自动恢复执行）。\n";
          try {
            appendFileSync(this.logFile(run.id), note, "utf8");
          } catch {
            // 忽略缺失日志文件
          }
          return {
            ...run,
            state: "error" as const,
            endedAt,
            durationMs: Math.max(0, Date.parse(endedAt) - Date.parse(run.startedAt) || 0),
            exitCode: null,
          };
        });
        if (orphans) this.persistRuns(this.runs);
      }
    } catch {
      throw new AppError(409, "自动化脚本本机存储文件损坏或包含链接，未覆盖原文件");
    }
  }

  private persistRegistry(scripts: AutomationScript[], targets: AutomationTarget[]) {
    this.assertHealthy();
    this.ensureStorage();
    const content = JSON.stringify({ version: 1, scripts, targets });
    if (Buffer.byteLength(content) > REGISTRY_LIMIT) {
      throw new AppError(400, "脚本与连接总大小超出本机存储上限");
    }
    atomicWriteJson(this.registryFile, { version: 1, scripts, targets });
    this.scripts = scripts;
    this.targets = targets;
  }

  private persistRuns(runs: AutomationRun[]) {
    this.assertHealthy();
    this.ensureStorage();
    atomicWriteJson(this.runsFile, { version: 1, runs });
    this.runs = runs;
  }

  list() {
    this.assertHealthy();
    return { scripts: this.scripts, targets: this.targets, runs: this.runs };
  }

  findScript(id: string): AutomationScript | undefined {
    if (this.loadProblem) return undefined;
    return this.scripts.find((script) => script.id === id);
  }

  requireScript(id: string): AutomationScript {
    this.assertHealthy();
    if (!SCRIPT_ID_RE.test(id)) throw new AppError(400, "脚本 ID 无效");
    const script = this.findScript(id);
    if (!script) throw new AppError(404, "脚本不存在或已被删除");
    return script;
  }

  findTarget(id: string): AutomationTarget | undefined {
    if (this.loadProblem) return undefined;
    return this.targets.find((target) => target.id === id);
  }

  requireTarget(id: string): AutomationTarget {
    if (!TARGET_ID_RE.test(id)) throw new AppError(400, "SSH 连接 ID 无效");
    const target = this.findTarget(id);
    if (!target) throw new AppError(404, "SSH 连接不存在");
    return target;
  }

  createScript(draft: ScriptDraft): AutomationScript {
    if (this.scripts.length >= MAX_SCRIPTS) throw new AppError(409, "脚本数量已达上限");
    let id = "";
    do {
      id = `s-${randomBytes(6).toString("hex")}`;
    } while (this.findScript(id));
    const now = new Date().toISOString();
    const script: AutomationScript = {
      ...draft,
      id,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    };
    this.persistRegistry([script, ...this.scripts], this.targets);
    return script;
  }

  updateScript(id: string, revision: number, draft: ScriptDraft): AutomationScript {
    const current = this.requireScript(id);
    if (current.revision !== revision) {
      throw new AppError(409, "脚本已被其他修改更新，请刷新后重试");
    }
    const script: AutomationScript = {
      ...draft,
      id: current.id,
      revision: current.revision + 1,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString(),
    };
    this.persistRegistry(
      this.scripts.map((item) => (item.id === id ? script : item)),
      this.targets,
    );
    return script;
  }

  deleteScript(id: string, revision: number): void {
    const current = this.requireScript(id);
    if (current.revision !== revision) {
      throw new AppError(409, "脚本已被其他修改更新，请刷新后重试");
    }
    this.persistRegistry(
      this.scripts.filter((item) => item.id !== id),
      this.targets,
    );
  }

  createTarget(draft: TargetDraft): AutomationTarget {
    if (this.targets.length >= MAX_TARGETS) throw new AppError(409, "连接数量已达上限");
    let id = "";
    do {
      id = `t-${randomBytes(6).toString("hex")}`;
    } while (this.findTarget(id));
    const target: AutomationTarget = {
      ...draft,
      id,
      revision: 1,
      updatedAt: new Date().toISOString(),
    };
    this.persistRegistry(this.scripts, [target, ...this.targets]);
    return target;
  }

  updateTarget(id: string, revision: number, draft: TargetDraft): AutomationTarget {
    const current = this.requireTarget(id);
    if (current.revision !== revision) {
      throw new AppError(409, "SSH 连接已被其他修改更新，请刷新后重试");
    }
    const target: AutomationTarget = {
      ...draft,
      id: current.id,
      revision: current.revision + 1,
      updatedAt: new Date().toISOString(),
    };
    this.persistRegistry(
      this.scripts,
      this.targets.map((item) => (item.id === id ? target : item)),
    );
    return target;
  }

  deleteTarget(id: string, revision: number): void {
    const current = this.requireTarget(id);
    if (current.revision !== revision) {
      throw new AppError(409, "SSH 连接已被其他修改更新，请刷新后重试");
    }
    if (this.scripts.some((script) => script.kind === "ssh" && script.targetId === id)) {
      throw new AppError(409, "仍有脚本引用此 SSH 连接，请先修改或删除相关脚本");
    }
    this.persistRegistry(
      this.scripts,
      this.targets.filter((item) => item.id !== id),
    );
  }

  findRun(id: string): AutomationRun | undefined {
    if (this.loadProblem || !RUN_ID_RE.test(id)) return undefined;
    return this.runs.find((run) => run.id === id);
  }

  private logFile(runId: string): string {
    if (!RUN_ID_RE.test(runId)) throw new AppError(400, "执行记录 ID 无效");
    return join(this.logsDir, `${runId}.log`);
  }

  addRun(run: AutomationRun, header: string) {
    this.assertHealthy();
    this.ensureStorage();
    const file = this.logFile(run.id);
    writeFileSync(file, header, { encoding: "utf8", flag: "wx", mode: 0o600 });
    this.logBytes.set(run.id, Buffer.byteLength(header));
    const next = [run, ...this.runs].slice(0, MAX_RUNS);
    for (const dropped of this.runs.slice(MAX_RUNS - 1)) {
      this.pendingLogs.delete(dropped.id);
      this.logBytes.delete(dropped.id);
      this.cappedLogs.delete(dropped.id);
      try {
        const oldFile = this.logFile(dropped.id);
        const info = lstatSync(oldFile, { throwIfNoEntry: false });
        if (info?.isFile() && !info.isSymbolicLink()) unlinkSync(oldFile);
      } catch {
        // 清理旧日志失败不影响新任务启动
      }
    }
    this.persistRuns(next);
  }

  updateRun(run: AutomationRun) {
    this.assertHealthy();
    const next = this.runs.some((item) => item.id === run.id)
      ? this.runs.map((item) => (item.id === run.id ? run : item))
      : [run, ...this.runs].slice(0, MAX_RUNS);
    this.persistRuns(next);
  }

  appendLog(runId: string, text: string): boolean {
    if (this.cappedLogs.has(runId)) return false;
    const used = this.logBytes.get(runId) ?? 0;
    const size = Buffer.byteLength(text);
    if (used + size > DISK_LOG_LIMIT) {
      const marker = "\n[日志超过 1 MiB，后续内容不再写入磁盘文件]\n";
      const list = this.pendingLogs.get(runId) ?? [];
      list.push(marker);
      this.pendingLogs.set(runId, list);
      this.cappedLogs.add(runId);
      this.scheduleLogFlush();
      return false;
    }
    const list = this.pendingLogs.get(runId) ?? [];
    list.push(text);
    this.pendingLogs.set(runId, list);
    this.logBytes.set(runId, used + size);
    this.scheduleLogFlush();
    return true;
  }

  private scheduleLogFlush() {
    if (this.logTimer) return;
    this.logTimer = setTimeout(() => {
      this.logTimer = null;
      this.flushLogs();
    }, 150);
    this.logTimer.unref();
  }

  flushLogs(runId?: string) {
    if (runId === undefined && this.logTimer) {
      clearTimeout(this.logTimer);
      this.logTimer = null;
    }
    const keys = runId ? [runId] : [...this.pendingLogs.keys()];
    for (const key of keys) {
      const chunks = this.pendingLogs.get(key);
      if (!chunks?.length) continue;
      this.pendingLogs.set(key, []);
      try {
        this.ensureStorage();
        appendFileSync(this.logFile(key), chunks.join(""), "utf8");
      } catch {
        this.cappedLogs.add(key);
      }
    }
  }

  readLog(runId: string): { text: string; truncated: boolean } {
    if (this.findRun(runId)?.protectedLog)
      return { text: "[系统] 旧版记录可能包含敏感参数，已隐藏原始日志。\n", truncated: true };
    this.flushLogs(runId);
    const file = this.logFile(runId);
    const info = lstatSync(file, { throwIfNoEntry: false });
    if (!info?.isFile() || info.isSymbolicLink() || info.nlink !== 1) {
      return { text: "", truncated: false };
    }
    const buffer = readFileSync(file);
    const truncated = buffer.length > READ_LOG_LIMIT || this.cappedLogs.has(runId);
    if (buffer.length <= READ_LOG_LIMIT) return { text: buffer.toString("utf8"), truncated };
    let text = buffer.subarray(buffer.length - READ_LOG_LIMIT).toString("utf8");
    const newline = text.indexOf("\n");
    if (newline >= 0) text = text.slice(newline + 1);
    return { text: `[早期日志已省略]\n${text}`, truncated };
  }
}
