export type AutomationKind = "local-powershell" | "local-bash" | "ssh";
export type RemoteShell = "bash" | "sh";

export interface AutomationParam {
  name: string;
  label: string;
  defaultValue: string;
  required: boolean;
  secret: boolean;
  pattern: string;
  options: string[];
}

export interface AutomationTarget {
  id: string;
  name: string;
  host: string;
  port: number;
  note: string;
  pty?: boolean;
  revision: number;
  updatedAt: string;
}

export interface AutomationExtract {
  name: string;
  /** 空路径取 stdout 单行原文，否则为 JSON 点路径，例如 data.items.0.id。 */
  path: string;
  show: boolean;
}

export interface AutomationStep {
  name: string;
  body: string;
  extract?: AutomationExtract[];
}

export interface AutomationResult {
  step: string;
  name: string;
  value: string;
}

export interface AutomationScript {
  id: string;
  name: string;
  description: string;
  kind: AutomationKind;
  targetId: string;
  shell: RemoteShell;
  body: string;
  steps?: AutomationStep[];
  params: AutomationParam[];
  timeoutSec: number;
  revision: number;
  updatedAt: string;
  createdAt: string;
}

export type ScriptDraft = Omit<AutomationScript, "id" | "revision" | "createdAt" | "updatedAt">;

export type TargetDraft = Pick<AutomationTarget, "name" | "host" | "port" | "note" | "pty">;

export type AutomationRunState =
  "running" | "succeeded" | "failed" | "stopped" | "timeout" | "error";

export interface AutomationParamSnapshot {
  name: string;
  label: string;
  value: string;
  secret: boolean;
}

export interface AutomationRun {
  id: string;
  scriptId: string;
  scriptName: string;
  kind: AutomationKind;
  targetId: string;
  targetLabel: string;
  command: string;
  state: AutomationRunState;
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  exitCode: number | null;
  timeoutSec: number;
  params: AutomationParamSnapshot[];
  lastSeq: number;
  truncated: boolean;
  results?: AutomationResult[];
  protectedLog?: boolean;
}

export type AutomationLogStream = "stdout" | "stderr" | "system";

export interface AutomationLogEvent {
  seq: number;
  stream: AutomationLogStream;
  text: string;
  at: string;
}

export interface AutomationCapabilities {
  powershell: boolean;
  bash: boolean;
  ssh: boolean;
}

export interface AutomationState {
  repositoryRoot: string;
  scripts: AutomationScript[];
  targets: AutomationTarget[];
  runs: AutomationRun[];
  envCache: Record<string, string>;
  savedSecrets?: Record<string, string[]>;
  capabilities: AutomationCapabilities;
  maxConcurrent: number;
}

export interface AutomationRunSnapshot {
  run: AutomationRun;
  events: AutomationLogEvent[];
  nextSeq: number;
}

export const automationKinds = ["local-powershell", "local-bash", "ssh"] as const;
export const remoteShells = ["bash", "sh"] as const;
export const SCRIPT_ID_RE = /^s-[0-9a-f]{12}$/;
export const TARGET_ID_RE = /^t-[0-9a-f]{12}$/;
export const RUN_ID_RE = /^r-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const PARAM_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,31}$/;
export const MAX_SCRIPT_CHARS = 64 * 1024;
export const MAX_VALUE_CHARS = 1000;
export const MAX_PARAMS = 40;
export const MAX_STEPS = 12;
export const MAX_RESULTS = 32;
export const MAX_CONCURRENT_RUNS = 8;
export const SECRET_MASK = "******";

const tokenPattern = /\{\{\s*([A-Za-z_][A-Za-z0-9_]{0,31})\s*\}\}/g;
const unsafeValueChars = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\r\n]/;
const unsafeBodyChars = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
const sshUserRe = /^[A-Za-z_][A-Za-z0-9._-]{0,31}$/;
const sshHostRe = /^[A-Za-z0-9_](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;
const sshIpv6Re = /^\[[0-9A-Fa-f:]+\]$/;
const environmentLabel = /^[a-zA-Z][a-zA-Z0-9_.-]{0,47}$/;
export const isEnvironmentLabel = (value: string) =>
  environmentLabel.test(value) && !/^(?:gh[pousr]_|github_pat_|sk-|AKIA|eyJ)/i.test(value);
export const isSensitiveName = (name: string) =>
  /password|passwd|passphrase|secret|token|authorization|(?:api|access|private)[_-]?key|credential|(?:^|[_.-])(?:auth|key|pwd)(?:$|[_.-])/i.test(
    name,
  );
const secretFieldNames = [
  "password",
  "passwd",
  "passphrase",
  "privateKey",
  "private_key",
  "key",
  "keyPath",
  "proxyCommand",
  "command",
];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extraKeys(input: Record<string, unknown>, allowed: readonly string[]): string[] {
  return Object.keys(input)
    .filter((key) => !allowed.includes(key))
    .slice(0, 5);
}

function hasExtra(input: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(input).some((key) => !allowed.includes(key));
}

function isPlainText(value: unknown, max: number, allowNewlines = false): value is string {
  if (typeof value !== "string" || value.length > max) return false;
  return allowNewlines ? !unsafeBodyChars.test(value) : !unsafeValueChars.test(value);
}

export function isValidSshHost(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    value !== value.trim() ||
    value.length < 1 ||
    value.length > 160
  ) {
    return false;
  }
  const parts = value.split("@");
  if (parts.length > 2) return false;
  if (parts.length === 2 && !sshUserRe.test(parts[0] ?? "")) return false;
  const host = parts[parts.length - 1] ?? "";
  return sshHostRe.test(host) || sshIpv6Re.test(host);
}

export function isValidParamPattern(pattern: unknown): pattern is string {
  if (pattern === "") return true;
  if (typeof pattern !== "string" || pattern.length > 160 || unsafeValueChars.test(pattern)) {
    return false;
  }
  if (/\([^()]*[+*][^()]*\)\s*(?:[+*]|\{\d+,)/.test(pattern)) return false;
  try {
    new RegExp(`^(?:${pattern})$`, "u");
    return true;
  } catch {
    return false;
  }
}

export function matchesParamPattern(pattern: string, value: string): boolean {
  if (!pattern) return true;
  try {
    return new RegExp(`^(?:${pattern})$`, "u").test(value);
  } catch {
    return false;
  }
}

export function extractParamNames(body: string): string[] {
  return [...new Set(Array.from(body.matchAll(tokenPattern), (match) => match[1] ?? ""))];
}

export function defaultAutomationParam(name: string): AutomationParam {
  return {
    name,
    label: name,
    defaultValue: "",
    required: true,
    secret: isSensitiveName(name),
    pattern: "",
    options: [],
  };
}

// 保留已有参数配置，按正文中的 {{name}} 增删参数项。
export function syncAutomationParams(
  body: string,
  current: readonly AutomationParam[],
): AutomationParam[] {
  const byName = new Map(current.map((param) => [param.name, param]));
  return extractParamNames(body).map((name) => byName.get(name) ?? defaultAutomationParam(name));
}

export function fillAutomationScript(body: string, values: Record<string, string>): string {
  return body.replace(tokenPattern, (match, name: string) =>
    Object.hasOwn(values, name) && typeof values[name] === "string"
      ? (values[name] as string)
      : match,
  );
}

export function cleanTerminalText(text: string): string {
  return text
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b[@-_]/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "");
}

export function secretVariants(secrets: readonly string[]): string[] {
  const variants = new Set<string>();
  for (const secret of secrets) {
    if (!secret) continue;
    variants.add(secret);
    try {
      variants.add(encodeURIComponent(secret));
    } catch {
      // 非法代理对无法 URI 编码时只替换原文
    }
    const jsonEscaped = JSON.stringify(secret).slice(1, -1);
    if (jsonEscaped !== secret) variants.add(jsonEscaped);
  }
  return [...variants].filter(Boolean).sort((a, b) => b.length - a.length);
}

export function redactText(text: string, variants: readonly string[]): string {
  let output = text;
  for (const variant of variants) {
    if (variant && output.includes(variant)) {
      output = output.split(variant).join(SECRET_MASK);
    }
  }
  return output
    .replace(
      /\b(password|passwd|token|secret|api[_-]?key|access[_-]?key|authorization)(\s*[:=]\s*)(["']?)[^\s"']+\3/gi,
      `$1$2$3${SECRET_MASK}`,
    )
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, `Bearer ${SECRET_MASK}`);
}

export function redactSecrets(text: string, secrets: readonly string[]): string {
  return redactText(text, secretVariants(secrets));
}

// 返回 text 中可安全立即脱敏输出的切点：切点之前的子串不以任何密钥变体的非空真前缀结尾，
// 因此后续输入不可能补全一个横跨切点的密钥。返回小于 text.length 的部分留在下次缓冲区。
export function safeStreamCut(
  text: string,
  variants: readonly string[],
  maxVariantLen: number,
): number {
  if (!variants.length || !text || maxVariantLen <= 1) return text.length;
  let cut = text.length;
  while (cut > 0) {
    const slice = text.slice(0, cut);
    let unsafeLen = 0;
    const maxL = Math.min(slice.length, maxVariantLen - 1);
    for (let l = maxL; l >= 1; l -= 1) {
      const suffix = slice.slice(slice.length - l);
      if (variants.some((variant) => variant.length > l && variant.startsWith(suffix))) {
        unsafeLen = l;
        break;
      }
    }
    if (!unsafeLen) return cut;
    cut -= unsafeLen;
  }
  return 0;
}

export function validateParamDefinition(value: unknown): string | null {
  if (
    !isRecord(value) ||
    hasExtra(value, ["name", "label", "defaultValue", "required", "secret", "pattern", "options"])
  ) {
    return "参数定义包含不支持的字段";
  }
  if (
    typeof value.name !== "string" ||
    !PARAM_NAME_RE.test(value.name) ||
    value.name === "__proto__"
  ) {
    return "占位符名称须以字母或下划线开头，仅含字母、数字、下划线（最长 32 字符）";
  }
  const name = value.name;
  if (!isPlainText(value.label, 40)) return `参数 ${name} 的显示名称过长或含控制字符`;
  if (!isPlainText(value.defaultValue, MAX_VALUE_CHARS)) {
    return `参数 ${name} 的默认值不能包含换行或控制字符，且不超过 ${MAX_VALUE_CHARS} 字`;
  }
  if (typeof value.required !== "boolean" || typeof value.secret !== "boolean") {
    return `参数 ${name} 的必填与敏感开关须为布尔值`;
  }
  if (isSensitiveName(name) && !value.secret) return "凭证参数必须标为敏感";
  if (value.secret && value.defaultValue !== "") {
    return `敏感参数 ${name} 不能保存默认值，请在运行时填写`;
  }
  if (!isValidParamPattern(value.pattern)) {
    return `参数 ${name} 的正则约束无效或包含嵌套量词`;
  }
  if (
    !Array.isArray(value.options) ||
    value.options.length > 30 ||
    value.options.some((opt) => !isPlainText(opt, 120) || !opt.trim())
  ) {
    return `参数 ${name} 的候选项须为非空单行文本，最多 30 项、每项不超过 120 字`;
  }
  const options = value.options as string[];
  if (value.secret && options.length) return "敏感参数不能保存候选值";
  if (
    name === "env" &&
    !value.secret &&
    [value.defaultValue, ...options].some((v) => v && !isEnvironmentLabel(v))
  ) {
    return "env 只能保存环境标签；敏感值请使用运行时敏感参数";
  }
  if (new Set(options).size !== options.length) {
    return `参数 ${name} 的候选项存在重复`;
  }
  if (value.defaultValue !== "") {
    if (options.length && !options.includes(value.defaultValue)) {
      return `参数 ${name} 的默认值不在候选项中`;
    }
    if (!matchesParamPattern(value.pattern as string, value.defaultValue)) {
      return `参数 ${name} 的默认值不符合正则约束`;
    }
  }
  return null;
}

function validateParamValuesAgainst(
  params: readonly AutomationParam[],
  values: unknown,
):
  | { ok: true; values: Record<string, string>; secrets: string[] }
  | { ok: false; errors: string[] } {
  if (!isRecord(values)) return { ok: false, errors: ["参数值须为对象"] };
  const errors: string[] = [];
  const resolved: Record<string, string> = Object.create(null);
  const secrets: string[] = [];
  const names = new Set(params.map((param) => param.name));
  for (const key of Object.keys(values)) {
    if (!names.has(key)) errors.push(`存在未声明的参数「${key.slice(0, 32)}」`);
  }
  for (const param of params) {
    if (!param.secret && isSensitiveName(param.name)) {
      errors.push("凭证参数必须标为敏感");
      continue;
    }
    const label = param.label.trim() || param.name;
    const raw = Object.hasOwn(values, param.name) ? values[param.name] : undefined;
    if (raw !== undefined && typeof raw !== "string") {
      errors.push(`参数「${label}」须为文本`);
      continue;
    }
    const value = raw === undefined ? param.defaultValue : raw;
    if (value.length > MAX_VALUE_CHARS || unsafeValueChars.test(value)) {
      errors.push(`参数「${label}」不能超过 ${MAX_VALUE_CHARS} 字或包含换行/控制字符`);
      continue;
    }
    if (!value && param.required) {
      errors.push(`参数「${label}」为必填项`);
      continue;
    }
    if (value) {
      if (param.name === "env" && !param.secret && !isEnvironmentLabel(value)) {
        errors.push("env 须为字母开头、最多 48 位的环境标签，仅支持字母、数字、点、下划线和短横线");
        continue;
      }
      if (param.options.length && !param.options.includes(value)) {
        errors.push(`参数「${label}」必须是候选项之一`);
        continue;
      }
      if (!matchesParamPattern(param.pattern, value)) {
        errors.push(`参数「${label}」不符合正则约束`);
        continue;
      }
    }
    resolved[param.name] = value;
    if (param.secret && value) secrets.push(value);
  }
  return errors.length ? { ok: false, errors } : { ok: true, values: resolved, secrets };
}

export function validateAutomationValues(
  script: Pick<AutomationScript, "params">,
  values: unknown,
) {
  return validateParamValuesAgainst(script.params, values);
}

function readSteps(input: unknown, errors: string[]): AutomationStep[] {
  if (input === undefined) return [];
  if (!Array.isArray(input) || !input.length || input.length > MAX_STEPS) {
    errors.push(`步骤数量须为 1–${MAX_STEPS}`);
    return [];
  }
  const steps: AutomationStep[] = [];
  const outputs = new Set<string>();
  for (const raw of input) {
    if (
      !isRecord(raw) ||
      hasExtra(raw, ["name", "body", "extract"]) ||
      !isPlainText(raw.name, 60) ||
      !raw.name.trim() ||
      !isPlainText(raw.body, MAX_SCRIPT_CHARS, true) ||
      !raw.body.trim() ||
      (raw.extract !== undefined && !Array.isArray(raw.extract))
    ) {
      errors.push("步骤须包含名称、脚本正文和可选的提取规则数组");
      continue;
    }
    const step: AutomationStep = { name: raw.name.trim(), body: raw.body.replace(/\r\n/g, "\n") };
    if (raw.extract) {
      step.extract = [];
      for (const item of raw.extract) {
        if (
          !isRecord(item) ||
          hasExtra(item, ["name", "path", "show"]) ||
          typeof item.name !== "string" ||
          !PARAM_NAME_RE.test(item.name) ||
          /^input_|^__proto__$/i.test(item.name) ||
          typeof item.show !== "boolean" ||
          !isPlainText(item.path, 160) ||
          (item.path !== "" && !/^[\w-]+(?:\.[\w-]+)*$/.test(item.path))
        ) {
          errors.push(
            "提取规则须指定变量名、JSON 点路径（可留空）和是否展示，变量名不能以 INPUT_ 开头",
          );
          continue;
        }
        const key = item.name.toLowerCase();
        if (outputs.has(key)) errors.push("步骤间的提取变量名不可重复（忽略大小写）");
        outputs.add(key);
        step.extract.push({ name: item.name, path: item.path, show: item.show });
      }
    }
    steps.push(step);
  }
  if (outputs.size > MAX_RESULTS) errors.push(`最多提取 ${MAX_RESULTS} 个值`);
  return steps;
}

export function validateScriptDraft(
  input: unknown,
  targets?: readonly Pick<AutomationTarget, "id">[],
): { ok: true; value: ScriptDraft } | { ok: false; errors: string[] } {
  if (!isRecord(input)) return { ok: false, errors: ["脚本内容须为对象"] };
  const errors: string[] = [];
  const extra = extraKeys(input, [
    "name",
    "description",
    "kind",
    "targetId",
    "shell",
    "body",
    "steps",
    "params",
    "timeoutSec",
  ]);
  if (extra.length) errors.push(`不支持的字段：${extra.join("、")}`);

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 60 || unsafeValueChars.test(name)) {
    errors.push("脚本名称须为 1–60 字单行文本");
  }
  if (!isPlainText(input.description, 200)) {
    errors.push("脚本描述须为不超过 200 字的单行文本");
  }
  const kind = input.kind as AutomationKind;
  if (!automationKinds.includes(kind)) errors.push("不支持的脚本类型");
  const shell = (input.shell ?? "bash") as RemoteShell;
  if (!remoteShells.includes(shell)) errors.push("远端 Shell 只能是 bash 或 sh");

  const targetId = typeof input.targetId === "string" ? input.targetId : "";
  if (kind === "ssh") {
    if (!TARGET_ID_RE.test(targetId)) {
      errors.push("SSH 脚本必须选择已登记的 SSH 连接");
    } else if (targets && !targets.some((target) => target.id === targetId)) {
      errors.push("所选 SSH 连接不存在，请重新选择");
    }
  }

  const body = typeof input.body === "string" ? input.body.replace(/\r\n/g, "\n") : "";
  const steps = readSteps(input.steps, errors);
  const combined = steps.length ? steps.map((step) => step.body).join("\n") : body;
  if (steps.length && input.body !== undefined && input.body !== "")
    errors.push("步骤与单段正文不能同时指定");
  if (!combined.trim() || combined.length > MAX_SCRIPT_CHARS || unsafeBodyChars.test(combined)) {
    errors.push(`脚本正文须为 1–${MAX_SCRIPT_CHARS} 字文本，不能包含 NUL 或控制字符`);
  }
  const names = extractParamNames(combined);
  if (names.length > MAX_PARAMS) errors.push(`占位符最多 ${MAX_PARAMS} 个`);

  if (
    typeof input.timeoutSec !== "number" ||
    !Number.isInteger(input.timeoutSec) ||
    input.timeoutSec < 10 ||
    input.timeoutSec > 3600
  ) {
    errors.push("超时时间须为 10–3600 之间的整数秒");
  }

  if (!Array.isArray(input.params)) {
    errors.push("参数定义须为数组");
  } else {
    const seen = new Set<string>();
    const declared: AutomationParam[] = [];
    for (const raw of input.params) {
      const problem = validateParamDefinition(raw);
      if (problem) {
        errors.push(problem);
        continue;
      }
      const param = raw as AutomationParam;
      if (declared.some((item) => item.name.toLowerCase() === param.name.toLowerCase()))
        errors.push(`参数 ${param.name} 重复定义`);
      seen.add(param.name);
      declared.push({ ...param, options: [...param.options] });
    }
    for (const paramName of seen) {
      if (!names.includes(paramName)) {
        errors.push(`参数 ${paramName} 未在脚本正文的 {{...}} 中使用`);
      }
    }
    for (const placeholder of names) {
      if (!seen.has(placeholder)) errors.push(`占位符 {{${placeholder}}} 缺少参数定义`);
    }
    if (!errors.length) {
      return {
        ok: true,
        value: {
          name,
          description: input.description as string,
          kind,
          targetId: kind === "ssh" ? targetId : "",
          shell,
          body,
          ...(steps.length ? { steps } : {}),
          params: syncAutomationParams(combined, declared).map((param) => {
            const found = declared.find((item) => item.name === param.name) ?? param;
            return { ...found, options: [...found.options] };
          }),
          timeoutSec: input.timeoutSec as number,
        },
      };
    }
  }

  return { ok: false, errors: errors.length ? errors : ["脚本内容不合法"] };
}

export function validateTargetDraft(
  input: unknown,
): { ok: true; value: TargetDraft } | { ok: false; errors: string[] } {
  if (!isRecord(input)) return { ok: false, errors: ["连接配置须为对象"] };
  const errors: string[] = [];
  if (secretFieldNames.some((field) => Object.hasOwn(input, field))) {
    errors.push("连接配置不接收密码、私钥、密钥路径或命令，请使用本机 ~/.ssh/config 与 ssh-agent");
  }
  const extra = extraKeys(input, ["name", "host", "port", "note", "pty"]);
  if (extra.length) errors.push(`不支持的字段：${extra.join("、")}`);
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 40 || unsafeValueChars.test(name)) {
    errors.push("连接名称须为 1–40 字单行文本");
  }
  if (!isValidSshHost(input.host)) {
    errors.push("SSH 地址须为 ~/.ssh/config 别名或 user@主机名（不含空格、斜杠或以 - 开头的选项）");
  }
  const port = input.port === undefined ? 22 : input.port;
  if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push("SSH 端口须为 1–65535 的整数");
  }
  if (input.pty !== undefined && typeof input.pty !== "boolean") errors.push("pty 须为布尔值");
  const note = input.note === undefined ? "" : input.note;
  if (!isPlainText(note, 120)) errors.push("备注须为不超过 120 字的单行文本");
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: { name, host: input.host as string, port: port as number, note: note as string, ...(input.pty === true ? { pty: true } : {}) },
  };
}

export function sshCommandArgs(
  target: Pick<AutomationTarget, "host" | "port" | "pty">,
  shell: RemoteShell,
) {
  return [
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=12",
    "-o",
    "StrictHostKeyChecking=yes",
    "-o",
    "ServerAliveInterval=15",
    "-o",
    "ServerAliveCountMax=3",
    ...(target.port !== 22 ? ["-p", String(target.port)] : []),
    ...(target.pty ? ["-tt", target.host] : [target.host, shell === "sh" ? "sh -s" : "bash -s"]),
  ];
}

export function describeAutomationTarget(
  kind: AutomationKind,
  target: Pick<AutomationTarget, "name" | "host" | "port" | "pty"> | undefined,
  shell: RemoteShell,
): { targetLabel: string; command: string } {
  if (kind === "local-powershell") {
    return {
      targetLabel: "本机 PowerShell",
      command: "powershell.exe -NoProfile -NonInteractive -File <临时脚本>",
    };
  }
  if (kind === "local-bash") {
    return { targetLabel: "本机 Git Bash", command: "bash -s" };
  }
  if (!target) return { targetLabel: "未知 SSH 连接", command: "ssh（连接不存在）" };
  const address = `${target.host}${target.port !== 22 ? `:${target.port}` : ""}`;
  return {
    targetLabel: `${target.name}（${address}）`,
    command: `ssh ${sshCommandArgs(target, shell).join(" ")}`,
  };
}

export function isAutomationTarget(value: unknown): value is AutomationTarget {
  if (!isRecord(value)) return false;
  const draft = validateTargetDraft({
    name: value.name,
    host: value.host,
    port: value.port,
    note: value.note,
    pty: value.pty,
  });
  return (
    draft.ok &&
    typeof value.id === "string" &&
    TARGET_ID_RE.test(value.id) &&
    typeof value.revision === "number" &&
    Number.isInteger(value.revision) &&
    value.revision >= 1 &&
    typeof value.updatedAt === "string" &&
    !hasExtra(value, ["id", "name", "host", "port", "note", "pty", "revision", "updatedAt"])
  );
}

export function isAutomationScript(value: unknown): value is AutomationScript {
  if (!isRecord(value)) return false;
  const draft = validateScriptDraft({
    name: value.name,
    description: value.description,
    kind: value.kind,
    targetId: value.targetId,
    shell: value.shell,
    body: value.body,
    steps: value.steps,
    params: value.params,
    timeoutSec: value.timeoutSec,
  });
  return (
    draft.ok &&
    typeof value.id === "string" &&
    SCRIPT_ID_RE.test(value.id) &&
    typeof value.revision === "number" &&
    Number.isInteger(value.revision) &&
    value.revision >= 1 &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string" &&
    !hasExtra(value, [
      "id",
      "name",
      "description",
      "kind",
      "targetId",
      "shell",
      "body",
      "steps",
      "params",
      "timeoutSec",
      "revision",
      "updatedAt",
      "createdAt",
    ])
  );
}

const runStates: AutomationRunState[] = [
  "running",
  "succeeded",
  "failed",
  "stopped",
  "timeout",
  "error",
];

export function isAutomationRun(value: unknown): value is AutomationRun {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    RUN_ID_RE.test(value.id) &&
    typeof value.scriptId === "string" &&
    SCRIPT_ID_RE.test(value.scriptId) &&
    typeof value.scriptName === "string" &&
    value.scriptName.length <= 60 &&
    automationKinds.includes(value.kind as AutomationKind) &&
    typeof value.targetId === "string" &&
    typeof value.targetLabel === "string" &&
    typeof value.command === "string" &&
    value.command.length <= 500 &&
    typeof value.state === "string" &&
    runStates.includes(value.state as AutomationRunState) &&
    typeof value.startedAt === "string" &&
    (value.endedAt === null || typeof value.endedAt === "string") &&
    (value.durationMs === null ||
      (typeof value.durationMs === "number" && Number.isFinite(value.durationMs))) &&
    (value.exitCode === null ||
      (typeof value.exitCode === "number" && Number.isInteger(value.exitCode))) &&
    typeof value.timeoutSec === "number" &&
    Number.isInteger(value.timeoutSec) &&
    Array.isArray(value.params) &&
    value.params.every(
      (item) =>
        isRecord(item) &&
        typeof item.name === "string" &&
        typeof item.label === "string" &&
        typeof item.value === "string" &&
        typeof item.secret === "boolean" &&
        (!item.secret || item.value === SECRET_MASK || item.value === ""),
    ) &&
    typeof value.lastSeq === "number" &&
    Number.isInteger(value.lastSeq) &&
    typeof value.truncated === "boolean" &&
    (value.protectedLog === undefined || value.protectedLog === true) &&
    (value.results === undefined ||
      (Array.isArray(value.results) &&
        value.results.length <= MAX_RESULTS &&
        value.results.every(
          (item) =>
            isRecord(item) &&
            !hasExtra(item, ["step", "name", "value"]) &&
            isPlainText(item.step, 60) &&
            typeof item.name === "string" &&
            PARAM_NAME_RE.test(item.name) &&
            isPlainText(item.value, MAX_VALUE_CHARS),
        ))) &&
    !hasExtra(value, [
      "id",
      "scriptId",
      "scriptName",
      "kind",
      "targetId",
      "targetLabel",
      "command",
      "state",
      "startedAt",
      "endedAt",
      "durationMs",
      "exitCode",
      "timeoutSec",
      "params",
      "lastSeq",
      "truncated",
      "results",
      "protectedLog",
    ])
  );
}
