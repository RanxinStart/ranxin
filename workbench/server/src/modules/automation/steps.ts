import {
  type AutomationResult,
  type AutomationStep,
  extractParamNames,
  fillAutomationScript,
  isSensitiveName,
  MAX_VALUE_CHARS,
  redactText,
  SECRET_MASK,
  secretVariants,
} from "../../../../shared/automation.ts";

/** Substitute references, never runtime values, in script source. */
export function bindInputs(body: string, powershell: boolean) {
  const refs = Object.fromEntries(
    extractParamNames(body).map((name) => [
      name,
      powershell ? "${env:RX_INPUT_" + name + "}" : "${RX_INPUT_" + name + "}",
    ]),
  );
  // Support legacy single-quoted placeholders as well as bare and double-quoted references.
  const expanded = body.replace(/'([^'\r\n]*)'/g, (whole, text: string) => {
    const names = extractParamNames(text);
    if (!names.length) return whole;
    const split = Object.fromEntries(
      names.map((name) => [
        name,
        powershell ? "' + " + refs[name] + " + '" : "'\"" + refs[name] + "\"'",
      ]),
    );
    const result = "'" + fillAutomationScript(text, split) + "'";
    return powershell ? "(" + result + ")" : result;
  });
  return fillAutomationScript(expanded, refs);
}

// SSH receives only shell-quoted assignments on stdin. Never pass values in argv.
export function remoteBindings(bindings: Record<string, string>) {
  return Object.entries(bindings)
    .map(([name, value]) => {
      return "export " + name + "='" + value.replaceAll("'", "'\\''") + "'\n";
    })
    .join("");
}

function scalar(root: unknown, path: string) {
  let current = root;
  if (path) {
    for (const key of path.split(".")) {
      if (typeof current !== "object" || current === null || !Object.hasOwn(current, key)) return;
      current = (current as Record<string, unknown>)[key];
    }
  }
  if (typeof current !== "string" && typeof current !== "number" && typeof current !== "boolean")
    return;
  if (typeof current === "number" && !Number.isFinite(current)) return;
  const text = String(current);
  if (
    text.length > MAX_VALUE_CHARS ||
    !text ||
    Array.from(text).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  )
    return;
  return text;
}

// Only explicitly marked progress lines from the registered workflow are published.
// The remaining stdout is reserved for structured extraction; stderr stays private.
export function workflowProgress(line: string): string | null {
  const prefix = "RX_PROGRESS: ";
  const text = line.startsWith(prefix) ? line.slice(prefix.length) : "";
  return text &&
    text.length <= 240 &&
    !Array.from(text).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
    ? text
    : null;
}

// Only an explicitly marked, complete command-output line enters logs, never the final JSON.
// Bound a line before parsing; do not truncate a potential credential into a recognizable prefix.
export function workflowLog(line: string): string | null {
  const prefix = "RX_LOG: ";
  if (!line.startsWith(prefix)) return null;
  const text = line.slice(prefix.length);
  return text.length <= 8192 ? text : "单行输出过长，已省略";
}

export function workflowOutput(
  onProgress: (message: string) => void,
  capture = true,
  onLog: (message: string) => void = () => {},
) {
  let pending = "";
  let output = "";
  let skipLine = false;
  const max = 512 * 1024;
  function accept(line: string, newline: boolean) {
    const progress = workflowProgress(line.replace(/\r$/, ""));
    const log = workflowLog(line.replace(/\r$/, ""));
    if (progress !== null) onProgress(progress);
    else if (log !== null) onLog(log);
    else if (capture) output += line + (newline ? "\n" : "");
    if (output.length > max) throw new Error("步骤输出过大");
  }
  return {
    feed(text: string) {
      if (skipLine) {
        const index = text.indexOf("\n");
        if (index === -1) return;
        text = text.slice(index + 1);
        skipLine = false;
      }
      pending += text;
      let index = pending.indexOf("\n");
      while (index !== -1) {
        accept(pending.slice(0, index), true);
        pending = pending.slice(index + 1);
        index = pending.indexOf("\n");
      }
      if (pending.length > max) {
        if (capture) throw new Error("步骤输出过大");
        pending = "";
        skipLine = true;
      }
    },
    finish() {
      if (pending) accept(pending, false);
      pending = "";
      return output;
    },
  };
}

/** Capture only declared scalar fields. A malformed result must block all later steps. */
export function extractOutputs(
  step: AutomationStep,
  raw: string,
  env: Record<string, string>,
  variants: string[],
): AutomationResult[] {
  const rules = step.extract ?? [];
  const text = raw.trim();
  let json: unknown;
  if (rules.some((rule) => rule.path)) {
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error("标准输出不是有效的 JSON 文档");
    }
  }
  const selected: AutomationResult[] = [];
  for (const rule of rules) {
    const value = scalar(rule.path ? json : text, rule.path);
    if (value === undefined) throw new Error(`无法提取 ${rule.name}，需要非空单行标量`);
    env["RX_" + rule.name] = value;
    // A raw JSON document can accidentally include fields never selected for display.
    if (rule.show && /^[{[]/.test(value)) {
      let decoded: unknown;
      try {
        decoded = JSON.parse(value);
      } catch {
        /* Plain text starting with a bracket. */
      }
      if (decoded && typeof decoded === "object")
        throw new Error("展示 JSON 结果需要显式指定标量路径");
    }
    const sensitive = isSensitiveName(rule.name) || isSensitiveName(rule.path);
    if (sensitive) variants.push(...secretVariants([value]));
    if (rule.show)
      selected.push({ step: step.name, name: rule.name, value: sensitive ? SECRET_MASK : value });
  }
  return selected.map((item) => ({
    ...item,
    value: redactText(item.value, variants).slice(0, MAX_VALUE_CHARS),
  }));
}
