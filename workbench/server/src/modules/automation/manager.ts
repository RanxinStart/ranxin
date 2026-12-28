import { type ChildProcess, type SpawnOptions, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { stripVTControlCharacters, TextDecoder } from "node:util";
import {
  type AutomationCapabilities,
  type AutomationLogEvent,
  type AutomationLogStream,
  type AutomationRun,
  type AutomationRunSnapshot,
  cleanTerminalText,
  describeAutomationTarget,
  extractParamNames,
  fillAutomationScript,
  MAX_CONCURRENT_RUNS,
  RUN_ID_RE,
  redactText,
  SCRIPT_ID_RE,
  SECRET_MASK,
  safeStreamCut,
  secretVariants,
  sshCommandArgs,
  validateAutomationValues,
} from "../../../../shared/automation.ts";
import { AppError } from "../../error.ts";
import type { HttpResult } from "../../http/response.ts";
import { childEnvironment, type Executables, resolveExecutables } from "./executors.ts";
import { interactiveWorkflow } from "./pty.ts";
import { bindInputs, extractOutputs, remoteBindings, workflowOutput } from "./steps.ts";
import type { AutomationStore } from "./store.ts";

export type SpawnLike = (
  command: string,
  args: readonly string[],
  options: SpawnOptions,
) => ChildProcess;

export interface AutomationManagerDeps {
  spawnImpl?: SpawnLike;
  binaries?: Partial<Record<keyof Executables, string | null>>;
  maxConcurrent?: number;
}

interface RunEntry {
  run: AutomationRun;
  child: ChildProcess | null;
  events: AutomationLogEvent[];
  eventChars: number;
  seq: number;
  variants: string[];
  maxVariantLen: number;
  decoders: Record<"stdout" | "stderr", TextDecoder>;
  pending: Record<"stdout" | "stderr", string>;
  tempScript: string | null;
  timeoutTimer: ReturnType<typeof setTimeout> | null;
  killTimer: ReturnType<typeof setTimeout> | null;
  stopRequested: boolean;
  timedOut: boolean;
  spawnError: boolean;
  finished: boolean;
  startedMs: number;
  emitter: EventEmitter;
}

const MAX_MEMORY_LOG_CHARS = 512 * 1024;
const MAX_RETAINED_ENTRIES = 60;
const SSE_BUFFER_LIMIT = 2 * 1024 * 1024;
const SSE_HEADERS: Record<string, string> = {
  "content-type": "text/event-stream; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

const stateLabels: Record<AutomationRun["state"], string> = {
  running: "执行中",
  succeeded: "执行成功",
  failed: "执行失败",
  stopped: "已停止",
  timeout: "执行超时",
  error: "运行异常",
};

function mergeBinaries(overrides?: Partial<Record<keyof Executables, string | null>>): Executables {
  const base = resolveExecutables();
  if (!overrides) return base;
  for (const key of Object.keys(overrides) as (keyof Executables)[]) {
    if (overrides[key] !== undefined) base[key] = overrides[key] ?? null;
  }
  return base;
}

export class AutomationManager {
  private readonly entries = new Map<string, RunEntry>();
  private readonly maxConcurrent: number;
  private stopped = false;

  constructor(
    private readonly store: AutomationStore,
    lifetime: AbortSignal,
    private readonly deps: AutomationManagerDeps = {},
  ) {
    this.maxConcurrent = deps.maxConcurrent ?? MAX_CONCURRENT_RUNS;
    lifetime.addEventListener("abort", () => this.shutdown(), { once: true });
    if (lifetime.aborted) this.shutdown();
  }

  capabilities(): AutomationCapabilities {
    const bins = mergeBinaries(this.deps.binaries);
    return { powershell: !!bins.powershell, bash: !!bins.bash, ssh: !!bins.ssh };
  }

  activeCount(): number {
    let count = 0;
    for (const entry of this.entries.values()) {
      if (!entry.finished) count += 1;
    }
    return count;
  }

  preview(scriptId: string, values: unknown): { rendered: string; errors: string[] } {
    const script = this.store.requireScript(scriptId);
    const validated = validateAutomationValues(script, values);
    if (!validated.ok) return { rendered: "", errors: validated.errors };
    const source = script.steps?.map((step) => step.body).join("\n\n") ?? script.body;
    const rendered = fillAutomationScript(source, validated.values);
    return { rendered: redactText(rendered, secretVariants(validated.secrets)), errors: [] };
  }

  start(scriptId: string, rawValues: unknown): AutomationRun {
    const script = this.store.requireScript(scriptId);
    if (this.stopped) throw new AppError(503, "工作台服务正在关闭，无法启动新脚本");
    const validated = validateAutomationValues(script, rawValues);
    if (!validated.ok) {
      throw new AppError(400, validated.errors.slice(0, 3).join("；"), {
        errors: validated.errors,
      });
    }
    if (this.activeCount() >= this.maxConcurrent) {
      throw new AppError(
        409,
        `同时运行的脚本已达上限（${this.maxConcurrent}），请等待完成或停止部分任务`,
      );
    }

    const target = script.kind === "ssh" ? this.store.findTarget(script.targetId) : undefined;
    if (script.kind === "ssh" && !target) {
      throw new AppError(409, "该脚本绑定的 SSH 连接已不存在，请先编辑脚本重新选择连接");
    }

    const bins = mergeBinaries(this.deps.binaries);
    const exe =
      script.kind === "local-powershell"
        ? bins.powershell
        : script.kind === "local-bash"
          ? bins.bash
          : bins.ssh;
    if (!exe) {
      const message =
        script.kind === "ssh"
          ? "未找到 Windows OpenSSH 客户端 ssh.exe，请先在系统可选功能中安装 OpenSSH 客户端"
          : script.kind === "local-bash"
            ? "未找到本机 Git Bash，无法执行本地 Bash 脚本"
            : "本地 PowerShell 仅支持已安装 Windows PowerShell 的桌面环境";
      throw new AppError(409, message);
    }

    if (target?.pty && !script.steps) throw new AppError(400, "交互式 SSH 仅支持结构化工作流");
    this.store.ensureRuntimeDirs();
    const meta = describeAutomationTarget(script.kind, target, script.shell);
    const run: AutomationRun = {
      id: `r-${randomUUID()}`,
      scriptId: script.id,
      scriptName: script.name,
      kind: script.kind,
      targetId: script.targetId,
      targetLabel: meta.targetLabel,
      command: meta.command,
      state: "running",
      startedAt: new Date().toISOString(),
      endedAt: null,
      durationMs: null,
      exitCode: null,
      timeoutSec: script.timeoutSec,
      params: script.params.map((param) => ({
        name: param.name,
        label: param.label,
        secret: param.secret,
        value: param.secret
          ? validated.values[param.name]
            ? SECRET_MASK
            : ""
          : (validated.values[param.name] ?? ""),
      })),
      ...(script.steps ? { results: [] } : {}),
      lastSeq: 0,
      truncated: false,
    };

    this.store.addRun(run, `[自动化脚本] ${script.name} · ${meta.targetLabel}\n`);
    const variants = secretVariants(validated.secrets);
    const entry: RunEntry = {
      run,
      child: null,
      events: [],
      eventChars: 0,
      seq: 0,
      variants,
      maxVariantLen: Math.max(1, ...variants.map((item) => item.length)),
      decoders: { stdout: new TextDecoder("utf-8"), stderr: new TextDecoder("utf-8") },
      pending: { stdout: "", stderr: "" },
      tempScript: null,
      timeoutTimer: null,
      killTimer: null,
      stopRequested: false,
      timedOut: false,
      spawnError: false,
      finished: false,
      startedMs: Date.now(),
      emitter: new EventEmitter(),
    };
    entry.emitter.setMaxListeners(64);
    this.entries.set(run.id, entry);
    this.pushSystem(entry, `开始执行「${script.name}」 → ${run.targetLabel}`);
    this.pushSystem(entry, `命令：${run.command}`);
    entry.timeoutTimer = setTimeout(() => {
      if (entry.finished) return;
      entry.timedOut = true;
      this.pushSystem(entry, `超过最大执行时长（${script.timeoutSec} 秒），正在终止进程…`);
      this.terminate(entry);
    }, script.timeoutSec * 1000);

    // Values remain in this invocation's closure. The retained history only holds masked snapshots.
    const outputs: Record<string, string> = {};
    const steps = script.steps ?? [{ name: script.name, body: script.body }];
    const startStep = (index: number) => {
      const step = steps[index];
      if (!step || entry.finished) return;
      if (entry.stopRequested || entry.timedOut || this.stopped) {
        this.finish(entry, null, null);
        return;
      }
      if (script.steps) this.pushSystem(entry, `步骤 ${index + 1}/${steps.length} · ${step.name}`);
      const bindings = { ...outputs };
      for (const name of extractParamNames(step.body)) {
        bindings["RX_INPUT_" + name] = validated.values[name] ?? "";
      }
      const rendered = bindInputs(step.body, script.kind === "local-powershell");
      const env = childEnvironment();
      let args: string[];
      let stdinText = "";
      if (script.kind !== "ssh") Object.assign(env, bindings);
      if (script.kind === "local-powershell") {
        const file = join(this.store.tmpDir, `${run.id}-${index}.ps1`);
        const prelude =
          "$OutputEncoding = [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)\n";
        writeFileSync(
          file,
          `\uFEFF${prelude}${script.steps ? "$ErrorActionPreference = 'Stop'\n" : ""}${rendered}`,
          {
            encoding: "utf8",
            flag: "wx",
            mode: 0o600,
          },
        );
        entry.tempScript = file;
        args = [
          "-NoLogo",
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          file,
        ];
      } else {
        const remote = script.kind === "ssh" && target;
        args = remote ? sshCommandArgs(remote, script.shell) : ["-s"];
        stdinText =
          "export LANG=C.UTF-8 LC_ALL=C.UTF-8\n" +
          (remote ? remoteBindings(bindings) : "") +
          rendered +
          "\n";
      }

      const spawnImpl: SpawnLike = this.deps.spawnImpl ?? spawn;
      const child = spawnImpl(exe, args, {
        cwd: this.store.workDir,
        env,
        shell: false,
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      });
      entry.child = child;
      // Publish explicitly selected progress and log lines. Unmarked output stays private.
      const onProgress = (message: string) =>
        this.emitClean(entry, "system", "[进度] " + message + "\n");
      const onLog = (message: string) =>
        this.emitClean(entry, "stdout", "[输出] " + message + "\n");
      const collector = workflowOutput(onProgress, Boolean(step.extract?.length), onLog);
      const interactive = target?.pty
        ? interactiveWorkflow(child, stdinText, script.shell, onProgress, onLog)
        : null;
      const handshakeTimer = interactive
        ? setTimeout(() => {
            if (entry.child === child && !entry.finished && !interactive.acknowledged) {
              entry.spawnError = true;
              this.pushSystem(entry, "交互式 SSH 终端握手超时，未发送脚本");
              this.terminate(entry);
            }
          }, 25000)
        : null;
      let stdout = "";
      let overflow = false;
      const decoder = new TextDecoder("utf-8", { fatal: true });
      for (const stream of ["stdout", "stderr"] as const) {
        child[stream]?.on("data", (chunk: unknown) => {
          if (entry.child !== child || entry.finished) return;
          const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
          if (interactive) {
            if (stream === "stdout") interactive.feed(data);
            return;
          }
          if (!script.steps) {
            this.handleChunk(entry, stream, data);
            return;
          }
          if (stream === "stdout" && !overflow) {
            try {
              collector.feed(decoder.decode(data, { stream: true }));
            } catch {
              overflow = true;
            }
          }
        });
      }
      child.once("error", () => {
        entry.spawnError = true;
        this.pushSystem(entry, "进程启动或执行异常");
      });
      child.once("close", (code: number | null, signal: string | null) => {
        if (handshakeTimer) clearTimeout(handshakeTimer);
        if (entry.child !== child || entry.finished) return;
        entry.child = null;
        this.cleanupTemp(entry);
        if (interactive && !entry.stopRequested && !entry.timedOut) {
          const result = interactive.result();
          if (!result) {
            entry.spawnError = true;
            this.pushSystem(
              entry,
              interactive.acknowledged
                ? "交互式 SSH 未返回完整退出标记"
                : "交互式 SSH 未确认终端及关闭回显，未发送脚本",
            );
          } else {
            code = result.exitCode;
            stdout = result.output;
          }
        }
        if (
          script.steps &&
          code === 0 &&
          !signal &&
          !entry.stopRequested &&
          !entry.timedOut &&
          !entry.spawnError
        ) {
          try {
            if (overflow) throw new Error("步骤输出过大或编码无效");
            if (!interactive) {
              collector.feed(decoder.decode());
              stdout = collector.finish();
            }
            const selected = extractOutputs(step, stdout, outputs, entry.variants);
            entry.run.results?.push(...selected);
            this.pushSystem(entry, `步骤「${step.name}」完成，展示 ${selected.length} 个结果`);
            entry.emitter.emit("run", { run: entry.run });
          } catch {
            entry.spawnError = true;
            this.pushSystem(entry, `步骤「${step.name}」结果提取失败，请核对路径、输出格式和长度`);
          }
          if (!entry.spawnError && index + 1 < steps.length) {
            try {
              startStep(index + 1);
              return;
            } catch {
              entry.spawnError = true;
              this.pushSystem(entry, "后续步骤启动失败");
            }
          }
        }
        this.finish(entry, code, signal);
      });
      child.stdin?.on("error", () => {}); // EPIPE on early exit; close collects the final status.
      if (!interactive) child.stdin?.end(stdinText, "utf8");
      entry.emitter.emit("run", { run: entry.run });
    };
    try {
      startStep(0);
    } catch {
      entry.spawnError = true;
      this.pushSystem(entry, "进程启动失败");
      this.finish(entry, null, null);
      throw new AppError(500, "脚本进程启动失败");
    }
    return entry.run;
  }

  private cleanupTemp(entry: RunEntry) {
    if (!entry.tempScript) return;
    try {
      rmSync(entry.tempScript, { force: true });
    } catch {
      // 临时文件只含脚本模板和变量引用。
    }
    entry.tempScript = null;
  }

  stop(runId: string): AutomationRun {
    if (!RUN_ID_RE.test(runId)) throw new AppError(400, "执行记录 ID 无效");
    const entry = this.entries.get(runId);
    if (!entry) {
      const run = this.store.list().runs.find((item) => item.id === runId);
      if (!run) throw new AppError(404, "执行记录不存在");
      return run;
    }
    if (!entry.finished && !entry.stopRequested) {
      entry.stopRequested = true;
      this.pushSystem(entry, "收到停止请求，正在终止进程（远端独立后台守护进程不在保证范围内）…");
      this.terminate(entry);
    }
    return entry.run;
  }

  snapshot(runId: string): AutomationRunSnapshot {
    if (!RUN_ID_RE.test(runId)) throw new AppError(400, "执行记录 ID 无效");
    const entry = this.entries.get(runId);
    if (entry) {
      return { run: entry.run, events: entry.events.slice(), nextSeq: entry.seq + 1 };
    }
    const run = this.store.list().runs.find((item) => item.id === runId);
    if (!run) throw new AppError(404, "执行记录不存在");
    const log = this.store.readLog(runId);
    const events: AutomationLogEvent[] = log.text
      ? [
          {
            seq: Math.max(1, run.lastSeq),
            stream: "system",
            text: log.text,
            at: run.endedAt ?? run.startedAt,
          },
        ]
      : [];
    return { run, events, nextSeq: run.lastSeq + 1 };
  }

  openEvents(runId: string, afterSeq: number, head: boolean): HttpResult {
    if (!RUN_ID_RE.test(runId)) throw new AppError(400, "执行记录 ID 无效");
    const entry = this.entries.get(runId);
    if (!entry && !this.store.list().runs.some((run) => run.id === runId)) {
      throw new AppError(404, "执行记录不存在");
    }
    if (head) return { status: 200, headers: SSE_HEADERS };

    const body = new Readable({ read() {} });
    let closed = false;
    const pushSse = (eventName: string, data: unknown, id?: number) => {
      if (closed || body.destroyed || body.readableLength > SSE_BUFFER_LIMIT) return;
      const prefix = id !== undefined ? `id: ${id}\n` : "";
      body.push(`${prefix}event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    let batch: AutomationLogEvent[] = [];
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const flushBatch = () => {
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (!batch.length) return;
      const current = batch;
      batch = [];
      pushSse("logs", { events: current }, current[current.length - 1]?.seq);
    };

    const emitEvents = (events: readonly AutomationLogEvent[]) => {
      for (const event of events) {
        if (event.seq <= afterSeq) continue;
        batch.push(event);
        if (batch.length >= 200) flushBatch();
      }
      flushBatch();
    };

    const emitRun = () => {
      const run = entry ? entry.run : this.store.findRun(runId);
      if (run) pushSse("run", { run });
    };

    const finishStream = (run: AutomationRun) => {
      flushBatch();
      emitRun();
      pushSse("done", {
        state: run.state,
        exitCode: run.exitCode,
        lastSeq: run.lastSeq,
      });
    };

    if (!entry) {
      const snap = this.snapshot(runId);
      if (runHasLog(snap)) emitEvents(snap.events);
      finishStream(snap.run);
      body.push(null);
      return { status: 200, headers: SSE_HEADERS, body };
    }

    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      if (flushTimer) clearTimeout(flushTimer);
      flushTimer = null;
      batch = [];
      entry.emitter.off("log", onLog);
      entry.emitter.off("run", onRun);
      entry.emitter.off("done", onDone);
    };

    const onLog = (event: AutomationLogEvent) => {
      if (closed) return;
      batch.push(event);
      if (batch.length >= 100) flushBatch();
      else if (!flushTimer) {
        flushTimer = setTimeout(flushBatch, 40);
      }
    };
    const onRun = () => {
      if (closed) return;
      flushBatch();
      emitRun();
    };
    const onDone = () => {
      if (closed) return;
      finishStream(entry.run);
      cleanup();
      body.push(null);
    };

    const heartbeat = setInterval(() => {
      if (!body.destroyed && body.readableLength < SSE_BUFFER_LIMIT) body.push(": ping\n\n");
    }, 15_000);
    heartbeat.unref();
    body.once("close", cleanup);

    entry.emitter.on("log", onLog);
    entry.emitter.on("run", onRun);
    entry.emitter.on("done", onDone);

    emitEvents(entry.events);
    emitRun();
    if (entry.finished) onDone();
    return { status: 200, headers: SSE_HEADERS, body };
  }

  shutdown() {
    if (this.stopped) return;
    this.stopped = true;
    for (const entry of this.entries.values()) {
      if (entry.finished) continue;
      entry.stopRequested = true;
      this.terminate(entry);
    }
    this.store.flushLogs();
  }

  private handleChunk(entry: RunEntry, stream: "stdout" | "stderr", chunk: Buffer) {
    if (entry.finished) return;
    const decoded = entry.decoders[stream].decode(chunk, { stream: true });
    const combined = entry.pending[stream] + decoded;
    const cut = safeStreamCut(combined, entry.variants, entry.maxVariantLen);
    entry.pending[stream] = combined.slice(cut);
    this.emitClean(entry, stream, combined.slice(0, cut));
  }

  private emitClean(entry: RunEntry, stream: AutomationLogStream, raw: string) {
    if (!raw) return;
    const text = redactText(cleanTerminalText(stripVTControlCharacters(raw)), entry.variants);
    if (text) this.pushEvent(entry, stream, text);
  }

  private pushSystem(entry: RunEntry, message: string) {
    this.pushEvent(entry, "system", `[系统] ${message}\n`);
  }

  private pushEvent(entry: RunEntry, stream: AutomationLogStream, text: string) {
    if (entry.finished) return;
    entry.seq += 1;
    entry.run.lastSeq = entry.seq;
    const event: AutomationLogEvent = {
      seq: entry.seq,
      stream,
      text,
      at: new Date().toISOString(),
    };
    entry.events.push(event);
    entry.eventChars += text.length;
    while (entry.eventChars > MAX_MEMORY_LOG_CHARS && entry.events.length > 1) {
      const removed = entry.events.shift();
      if (removed) entry.eventChars -= removed.text.length;
      entry.run.truncated = true;
    }
    if (!this.store.appendLog(entry.run.id, text)) {
      entry.run.truncated = true;
    }
    entry.emitter.emit("log", event);
  }

  private terminate(entry: RunEntry) {
    const bins = mergeBinaries(this.deps.binaries);
    const pid = entry.child?.pid;
    if (process.platform === "win32" && bins.taskkill && typeof pid === "number" && pid > 0) {
      try {
        const tk = spawn(bins.taskkill, ["/PID", String(pid), "/T", "/F"], {
          stdio: "ignore",
          windowsHide: true,
          shell: false,
        });
        tk.on("error", () => {});
      } catch {
        // 下面走直接 kill 回退
      }
      // 直接子进程立即终止保证快速收敛，taskkill 负责清理其派生的孙进程树
      try {
        entry.child?.kill("SIGKILL");
      } catch {
        // 进程已退出
      }
      if (!entry.killTimer) {
        entry.killTimer = setTimeout(() => {
          if (!entry.finished) {
            try {
              entry.child?.kill("SIGKILL");
            } catch {
              // 进程已退出
            }
          }
        }, 3000);
        entry.killTimer.unref();
      }
      return;
    }
    try {
      entry.child?.kill("SIGKILL");
    } catch {
      // 进程已退出
    }
  }

  private finish(entry: RunEntry, code: number | null, signal: string | null) {
    if (entry.finished) return;
    if (entry.timeoutTimer) clearTimeout(entry.timeoutTimer);
    if (entry.killTimer) clearTimeout(entry.killTimer);
    entry.timeoutTimer = null;
    entry.killTimer = null;

    for (const stream of ["stdout", "stderr"] as const) {
      const tail = entry.pending[stream] + entry.decoders[stream].decode();
      entry.pending[stream] = "";
      this.emitClean(entry, stream, tail);
    }

    this.cleanupTemp(entry);
    entry.variants.length = 0;
    entry.child = null;
    const state: AutomationRun["state"] = entry.stopRequested
      ? "stopped"
      : entry.timedOut
        ? "timeout"
        : entry.spawnError
          ? "error"
          : code === 0 && !signal
            ? "succeeded"
            : "failed";
    entry.run.state = state;
    entry.run.endedAt = new Date().toISOString();
    entry.run.durationMs = Math.max(0, Date.now() - entry.startedMs);
    entry.run.exitCode = code;
    const seconds = (entry.run.durationMs / 1000).toFixed(2);
    this.pushSystem(
      entry,
      `${stateLabels[state]} · 退出码 ${code === null ? "无" : String(code)}${signal ? `（信号 ${signal}）` : ""} · 耗时 ${seconds}s`,
    );

    try {
      this.store.flushLogs(entry.run.id);
      this.store.updateRun(entry.run);
    } catch {
      // 磁盘写入失败时仍保证内存与 SSE 状态正确
    }

    entry.finished = true;
    entry.emitter.emit("run", { run: entry.run });
    entry.emitter.emit("done", {
      state: entry.run.state,
      exitCode: entry.run.exitCode,
      lastSeq: entry.seq,
    });
    entry.emitter.removeAllListeners();
    this.pruneEntries();
  }

  private pruneEntries() {
    if (this.entries.size <= MAX_RETAINED_ENTRIES) return;
    for (const [key, entry] of this.entries) {
      if (this.entries.size <= MAX_RETAINED_ENTRIES) break;
      if (entry.finished) this.entries.delete(key);
    }
  }
}

function runHasLog(snapshot: AutomationRunSnapshot): boolean {
  return snapshot.run.lastSeq > 0 && snapshot.events.length > 0;
}

export function isKnownScriptId(value: string): boolean {
  return SCRIPT_ID_RE.test(value);
}
