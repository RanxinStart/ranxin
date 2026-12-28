import { resolve } from "node:path";
import {
  type AutomationRun,
  type AutomationScript,
  type AutomationState,
  type AutomationTarget,
  isRecord,
  RUN_ID_RE,
  SCRIPT_ID_RE,
  TARGET_ID_RE,
  validateAutomationValues,
  validateScriptDraft,
  validateTargetDraft,
} from "../shared/automation.ts";
import { DESKTOP_PORT, isWorkbenchBackendPort } from "../shared/ports.ts";

class Usage extends Error {}
function requireInput(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Usage(message);
}
function revision(value: unknown) {
  requireInput(
    typeof value === "number" && Number.isSafeInteger(value) && value > 0,
    "需要当前版本号 revision",
  );
  return value;
}
function summary({ id, revision, name }: AutomationScript | AutomationTarget) {
  return { id, revision, name };
}
function runSummary({ id, scriptId, state, startedAt, endedAt, exitCode }: AutomationRun) {
  return { id, scriptId, state, startedAt, endedAt, exitCode };
}

// 仅通过工作台服务写入。登记与执行相互独立，输出不回显模板、参数、连接或原始日志。
export async function automation(
  op: string,
  input: unknown = {},
  port = Number(process.env.WORKBENCH_PORT ?? DESKTOP_PORT),
) {
  requireInput(isWorkbenchBackendPort(port), "工作台端口无效");
  requireInput(isRecord(input), "请从标准输入传入 JSON 对象");
  const keys = (...allowed: string[]) =>
    requireInput(
      Object.keys(input).every((k) => allowed.includes(k)),
      "输入含不支持的字段",
    );
  const origin = "http://127.0.0.1:" + port;
  async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    const response = await fetch(origin + "/api/automation/" + path, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      headers: {
        origin,
        "content-type": "application/json",
        "x-ranxin-action": path.startsWith("runs") ? "automation-run" : "automation-write",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok)
      throw new Usage(
        "工作台拒绝请求 HTTP " + response.status + "，请核对登记信息、版本与运行状态。",
      );
    return response.json() as Promise<T>;
  }
  const state = await call<AutomationState>("state");
  requireInput(
    state.repositoryRoot === resolve(import.meta.dir, "../.."),
    "当前工作台与本仓库不匹配",
  );
  const { id, revision: rev, ...draft } = input;
  switch (op) {
    case "list": {
      keys();
      const { scripts, targets, runs } = state;
      return {
        scripts: scripts.map((s) => ({
          ...summary(s),
          kind: s.kind,
          targetId: s.targetId,
          steps: s.steps?.length ?? 1,
          params: s.params.map(({ name, required, secret }) => ({ name, required, secret })),
        })),
        targets: targets.map(summary),
        runs: runs.map(runSummary),
      };
    }
    case "register":
    case "update": {
      const update = op === "update";
      if (update) {
        requireInput(typeof id === "string" && SCRIPT_ID_RE.test(id), "无效脚本 ID");
        revision(rev);
      } else requireInput(id === undefined && rev === undefined, "登记时无需 ID 或版本号");
      const { keepSavedEnvironment, ...definition } = draft;
      requireInput(
        keepSavedEnvironment === undefined || (update && typeof keepSavedEnvironment === "boolean"),
        "keepSavedEnvironment 仅用于更新且须为布尔值",
      );
      const checked = validateScriptDraft(definition, state.targets);
      requireInput(checked.ok, "脚本定义无效，请核对步骤、参数和提取字段");
      const { script, savedEnvironment } = await call<{
        script: AutomationScript;
        savedEnvironment?: "preserved" | "not-saved" | "incompatible" | "failed";
      }>(
        update ? "scripts/" + id : "scripts",
        update ? "PUT" : "POST",
        update ? { ...checked.value, revision: rev, keepSavedEnvironment } : checked.value,
      );
      return {
        ...summary(script),
        ...(keepSavedEnvironment ? { savedEnvironment: savedEnvironment ?? "failed" } : {}),
      };
    }
    case "target-register":
    case "target-update": {
      const update = op === "target-update";
      if (update) {
        requireInput(typeof id === "string" && TARGET_ID_RE.test(id), "无效连接 ID");
        revision(rev);
      } else requireInput(id === undefined && rev === undefined, "登记时无需 ID 或版本号");
      const checked = validateTargetDraft(draft);
      requireInput(checked.ok, "连接定义无效，请核对主机、端口和名称");
      const { target } = await call<{ target: AutomationTarget }>(
        update ? "targets/" + id : "targets",
        update ? "PUT" : "POST",
        update ? { ...checked.value, revision: rev } : checked.value,
      );
      return summary(target);
    }
    case "delete":
    case "target-delete": {
      keys("id", "revision");
      const script = op === "delete";
      requireInput(
        typeof id === "string" && (script ? SCRIPT_ID_RE : TARGET_ID_RE).test(id),
        "无效 ID",
      );
      await call((script ? "scripts/" : "targets/") + id + "?revision=" + revision(rev), "DELETE");
      return { id, deleted: true };
    }
    case "run": {
      keys("id", "revision", "values", "useCachedEnv");
      requireInput(
        input.useCachedEnv === undefined || typeof input.useCachedEnv === "boolean",
        "useCachedEnv 应为布尔值",
      );
      requireInput(typeof id === "string" && SCRIPT_ID_RE.test(id), "无效脚本 ID");
      const version = revision(rev);
      const script = state.scripts.find((item) => item.id === id);
      requireInput(script && script.revision === version, "脚本不存在或版本已变化，请重新核对");
      const plain = input.values === undefined ? {} : input.values;
      requireInput(isRecord(plain), "values 必须为对象");
      const values: Record<string, unknown> = { ...plain };
      if (input.useCachedEnv) {
        const cached = state.envCache[id];
        requireInput(
          cached &&
            !Object.hasOwn(values, "env") &&
            script.params.some((p) => p.name === "env" && !p.secret),
          "无可用标签或重复提供了 env",
        );
        values.env = cached;
      }
      for (const param of script.params) {
        if (!param.secret) continue;
        requireInput(!Object.hasOwn(values, param.name), "敏感参数只接受独立的 RX_INPUT_ 环境变量");
        const value = process.env["RX_INPUT_" + param.name];
        if (value !== undefined) values[param.name] = value;
      }
      const checked = validateAutomationValues(script, values);
      requireInput(checked.ok, "参数缺失或校验失败，请核对声明和独立环境变量");
      const { run } = await call<{ run: AutomationRun }>("runs", "POST", {
        scriptId: id,
        revision: version,
        values: checked.values,
      });
      return runSummary(run);
    }
    case "stop":
    case "result": {
      keys("id");
      requireInput(typeof id === "string" && RUN_ID_RE.test(id), "无效执行 ID");
      if (op === "stop")
        return runSummary(
          (await call<{ run: AutomationRun }>("runs/" + id + "/stop", "POST", {})).run,
        );
      const { run } = await call<{ run: AutomationRun }>("runs/" + id);
      return { ...runSummary(run), results: run.results ?? [] };
    }
    default:
      throw new Usage("未知操作，详见 workbench/AI-MANAGEMENT.md");
  }
}
if (import.meta.main) {
  try {
    const [op, ...args] = process.argv.slice(2);
    requireInput(op && !args.length, "仅接受操作名，JSON 参数从标准输入读取");
    requireInput(op === "list" || !process.stdin.isTTY, "请通过标准输入传入 JSON");
    const input = op === "list" ? {} : JSON.parse((await Bun.stdin.text()).trim());
    console.log(JSON.stringify(await automation(op, input), null, 2));
  } catch (error) {
    console.error(
      error instanceof Usage
        ? error.message
        : "请检查输入 JSON 和本机工作台服务。结果不明时先查询，勿重复执行。",
    );
    process.exitCode = 1;
  }
}
