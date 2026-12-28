import type {
  AutomationKind,
  AutomationLogEvent,
  AutomationLogStream,
  AutomationRunState,
  AutomationScript,
  AutomationTarget,
  ScriptDraft,
} from "@shared/automation";
import {
  fillAutomationScript,
  redactText,
  secretVariants,
  syncAutomationParams,
  validateAutomationValues,
} from "@shared/automation";

export const kindLabels: Record<AutomationKind, string> = {
  "local-powershell": "本机 PowerShell",
  "local-bash": "本机 Bash",
  ssh: "SSH 远程",
};

export const runStateLabels: Record<AutomationRunState, string> = {
  running: "运行中",
  succeeded: "成功",
  failed: "失败",
  stopped: "已停止",
  timeout: "超时",
  error: "异常",
};

export function runStateClass(state: AutomationRunState): string {
  if (state === "running") return "text-accent";
  if (state === "succeeded") return "text-emerald-600 dark:text-emerald-400";
  if (state === "failed" || state === "timeout" || state === "error") return "text-danger";
  return "text-ink-soft";
}

export function runDotClass(state: AutomationRunState): string {
  if (state === "running") return "bg-accent motion-safe:animate-pulse";
  if (state === "succeeded") return "bg-emerald-500";
  if (state === "failed" || state === "timeout" || state === "error") return "bg-red-500";
  return "bg-slate-400";
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return "";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${Math.round(seconds % 60)}s`;
}

export function formatClockTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("zh-CN", { hour12: false });
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function buildDefaultValues(
  script: Pick<AutomationScript, "params">,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const param of script.params) values[param.name] = param.secret ? "" : param.defaultValue;
  return values;
}

// env 有手动缓存时恢复上次填写的值；新建模板默认值为空，由用户手动填写。
export function buildScriptValues(
  script: Pick<AutomationScript, "id" | "params">,
  envCache: Readonly<Record<string, string>>,
): Record<string, string> {
  const values = buildDefaultValues(script);
  const envParam = script.params.find((param) => param.name === "env" && !param.secret);
  if (envParam) {
    const cached = envCache[script.id];
    if (typeof cached === "string" && cached) values[envParam.name] = cached;
  }
  return values;
}

export function pickRunValues(
  script: Pick<AutomationScript, "params">,
  raw: Record<string, string>,
): Record<string, string> {
  const picked: Record<string, string> = {};
  for (const param of script.params) {
    const value = raw[param.name];
    picked[param.name] = typeof value === "string" ? value : param.secret ? "" : param.defaultValue;
  }
  return picked;
}

export function clientPreview(
  script: Pick<AutomationScript, "body" | "params">,
  values: Record<string, string>,
): { text: string; errors: string[] } {
  const merged: Record<string, string> = {};
  const secretInputs: string[] = [];
  for (const param of script.params) {
    const raw = values[param.name];
    merged[param.name] = typeof raw === "string" ? raw : param.secret ? "" : param.defaultValue;
    if (param.secret && merged[param.name]) secretInputs.push(merged[param.name] as string);
  }
  const validated = validateAutomationValues(script, merged);
  const variants = secretVariants(validated.ok ? validated.secrets : secretInputs);
  const text = redactText(fillAutomationScript(script.body, merged), variants);
  return { text, errors: validated.ok ? [] : validated.errors };
}

// 按 seq 去重并排序，不合并数组元素以保证后续按 seq 增量同步不会重复输出。
export function mergeLogEvents(
  current: readonly AutomationLogEvent[],
  incoming: readonly AutomationLogEvent[],
  maxEvents = 3000,
): AutomationLogEvent[] {
  if (!incoming.length && current.length <= maxEvents) return current.slice();
  const map = new Map<number, AutomationLogEvent>();
  for (const item of current) {
    if (Number.isInteger(item.seq)) map.set(item.seq, item);
  }
  for (const item of incoming) {
    if (Number.isInteger(item.seq) && !map.has(item.seq)) map.set(item.seq, item);
  }
  const sorted = [...map.values()].sort((a, b) => a.seq - b.seq);
  return sorted.length > maxEvents ? sorted.slice(sorted.length - maxEvents) : sorted;
}

export function lastEventSeq(events: readonly AutomationLogEvent[]): number {
  return events.reduce((max, item) => Math.max(max, item.seq), 0);
}

export interface TerminalSegment {
  key: number;
  stream: AutomationLogStream;
  text: string;
}

export function terminalSegments(events: readonly AutomationLogEvent[]): TerminalSegment[] {
  const segments: TerminalSegment[] = [];
  for (const event of events) {
    const last = segments[segments.length - 1];
    if (last && last.stream === event.stream) last.text += event.text;
    else segments.push({ key: event.seq, stream: event.stream, text: event.text });
  }
  return segments;
}

export interface TerminalStage {
  key: string;
  title: string;
  segments: { key: string; stream: AutomationLogStream; text: string }[];
}

// Stage headers are system events, never ordinary command output.
export function terminalStages(events: readonly AutomationLogEvent[]): TerminalStage[] {
  const stages: TerminalStage[] = [];
  let stage: TerminalStage | undefined;
  for (const event of events) {
    const lines = event.text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
    for (const [index, line] of lines.entries()) {
      const key = `${event.seq}:${index}`;
      if (event.stream === "system" && line.startsWith("[进度] ")) {
        stage = { key, title: line.slice(5).trim(), segments: [] };
        stages.push(stage);
        continue;
      }
      if (!stage) {
        stage = { key: "initial", title: "执行输出", segments: [] };
        stages.push(stage);
      }
      const text = line.startsWith("[输出] ") ? line.slice(5) : line;
      const last = stage.segments.at(-1);
      if (last?.stream === event.stream) last.text += text;
      else stage.segments.push({ key, stream: event.stream, text });
    }
  }
  return stages;
}

export function plainLogText(events: readonly AutomationLogEvent[]): string {
  return events
    .slice()
    .sort((a, b) => a.seq - b.seq)
    .map((event) => event.text)
    .join("");
}

export function scriptTargetLabel(
  script: Pick<AutomationScript, "kind" | "targetId">,
  targets: readonly AutomationTarget[],
): string {
  if (script.kind !== "ssh") return kindLabels[script.kind];
  const target = targets.find((item) => item.id === script.targetId);
  if (!target) return "SSH 连接已不存在";
  return `${target.name} · ${target.host}${target.port !== 22 ? `:${target.port}` : ""}`;
}

export function filterScripts(
  scripts: readonly AutomationScript[],
  query: string,
  kind: AutomationKind | "",
): AutomationScript[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return scripts.filter((script) => {
    if (kind && script.kind !== kind) return false;
    if (!terms.length) return true;
    const text =
      `${script.name} ${script.description} ${script.body} ${script.steps?.map((s) => [s.name, s.body, ...(s.extract ?? []).map((e) => e.name)].join(" ")).join(" ") ?? ""} ${kindLabels[script.kind]}`.toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

export function createScriptPreset(kind: AutomationKind, targetId = ""): ScriptDraft {
  if (kind === "ssh") {
    const body = [
      "set -euo pipefail",
      'echo "目标环境: {{env}}"',
      'echo "发布版本: {{version}}"',
      'echo "工作目录: {{app_dir}}"',
      "cd {{app_dir}}",
      'mkdir -p "releases/{{version}}"',
      'echo "目录准备完成，可在此补充你的部署命令（如 ./scripts/deploy.sh --release {{version}}）"',
    ].join("\n");
    return {
      name: "SSH 远程发布模板",
      description: "连接已登记的 SSH 主机，替换环境、版本与目录占位符后执行 Bash 脚本。",
      kind: "ssh",
      targetId,
      shell: "bash",
      body,
      timeoutSec: 300,
      params: syncAutomationParams(body, [
        { ...defaultParamSafe("env"), label: "运行环境" },
        { ...defaultParamSafe("version"), pattern: "^[a-zA-Z0-9._-]{1,64}$", label: "发布版本" },
        {
          ...defaultParamSafe("app_dir"),
          label: "部署目录",
          defaultValue: "/opt/myapp",
          pattern: "^/[a-zA-Z0-9._/-]+$",
        },
      ]),
    };
  }
  if (kind === "local-bash") {
    const body = [
      "set -e",
      'echo "目标目录: {{folder}}"',
      'echo "主机信息: $(uname -s -r)"',
      "sleep 0.5",
      'echo "检查完成: {{folder}}"',
    ].join("\n");
    return {
      name: "本机 Bash 模板",
      description: "通过本机 Git Bash 执行脚本，适合批量文件与本地命令编排。",
      kind: "local-bash",
      targetId: "",
      shell: "bash",
      body,
      timeoutSec: 120,
      params: syncAutomationParams(body, [
        {
          ...defaultParamSafe("folder"),
          label: "目录标识",
          defaultValue: "demo",
          pattern: "^[a-zA-Z0-9._/-]+$",
        },
      ]),
    };
  }
  const body = [
    '$ErrorActionPreference = "Stop"',
    'Write-Host "环境: {{env}}"',
    'Write-Host "批次号: {{batch}}"',
    "1..3 | ForEach-Object {",
    '    Write-Output ("执行步骤 {0}/3..." -f $_)',
    "    Start-Sleep -Milliseconds 400",
    "}",
    'Write-Host "批次 {{batch}} 执行完成"',
  ].join("\n");
  return {
    name: "本机 PowerShell 模板",
    description: "通过 Windows PowerShell 执行脚本，实时查看步骤输出与退出码。",
    kind: "local-powershell",
    targetId: "",
    shell: "bash",
    body,
    timeoutSec: 120,
    params: syncAutomationParams(body, [
      { ...defaultParamSafe("env"), label: "运行环境" },
      {
        ...defaultParamSafe("batch"),
        label: "批次号",
        defaultValue: "B001",
        pattern: "^[A-Za-z0-9-]{1,32}$",
      },
    ]),
  };
}

function defaultParamSafe(name: string) {
  return {
    name,
    label: name,
    defaultValue: "",
    required: true,
    secret: false,
    pattern: "",
    options: [] as string[],
  };
}
