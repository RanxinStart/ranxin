import type { IncomingMessage } from "node:http";
import { join } from "node:path";
import {
  type AutomationScript,
  isRecord,
  validateAutomationValues,
  validateScriptDraft,
  validateTargetDraft,
} from "../../../../shared/automation.ts";
import type { WorkbenchConfig } from "../../config.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { assertLocalOrigin, type Route, readJsonBody } from "../../router.ts";
import { readAutomationEnvCache, writeAutomationEnvValue } from "./env-cache.ts";
import { AutomationManager, type AutomationManagerDeps } from "./manager.ts";
import { AutomationSecretEnv } from "./secret-env.ts";
import { AutomationStore } from "./store.ts";

const WRITE_ACTION = "automation-write";
const RUN_ACTION = "automation-run";

function assertRead(req: IncomingMessage) {
  assertLocalOrigin(req);
  if (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin") {
    throw new AppError(403, "仅工作台同源页面可读取自动化脚本数据");
  }
}

function assertWrite(req: IncomingMessage, action: string) {
  assertLocalOrigin(req);
  const host = req.headers.host ?? "";
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) {
    throw new AppError(403, "仅接受工作台本地地址");
  }
  if (req.headers["x-ranxin-action"] !== action) {
    throw new AppError(403, "缺少或错误的操作标识头");
  }
  if (req.headers.origin !== `http://${host}`) {
    throw new AppError(403, "仅接受工作台同源页面发起的操作");
  }
  if (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin") {
    throw new AppError(403, "仅接受工作台同源请求");
  }
}

function readBodyRevision(input: Record<string, unknown>): number {
  const revision = input.revision;
  if (typeof revision !== "number" || !Number.isInteger(revision) || revision < 1) {
    throw new AppError(400, "revision 须为正整数");
  }
  return revision;
}

function queryRevision(value: string | null): number {
  if (!value || !/^\d{1,9}$/.test(value)) throw new AppError(400, "revision 参数无效");
  const revision = Number(value);
  if (revision < 1) throw new AppError(400, "revision 参数无效");
  return revision;
}

function parseAfter(ctxUrl: URL, lastEventId: string | undefined): number {
  const raw = ctxUrl.searchParams.get("after") ?? lastEventId ?? "0";
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function automationRoutes(
  config: WorkbenchConfig,
  signal: AbortSignal,
  deps: AutomationManagerDeps & {
    automationBase?: string;
    trackBusy?: (check: () => boolean) => void;
  } = {},
): Route[] {
  const base =
    deps.automationBase ?? config.automationBase ?? join(config.root, ".local", "automation");
  const store = new AutomationStore(base);
  const manager = new AutomationManager(store, signal, deps);
  deps.trackBusy?.(() => manager.activeCount() > 0);
  const secretEnv = new AutomationSecretEnv(base);
  try {
    const { scripts, targets } = store.list();
    secretEnv.restoreNames(scripts, targets);
  } catch {
    // Invalid storage remains unavailable without blocking unrelated routes.
  }
  const targetFor = (script: AutomationScript) => store.findTarget(script.targetId);
  function savedNames(script: AutomationScript) {
    try {
      return secretEnv.savedNames(script, targetFor(script));
    } catch {
      return [];
    }
  }
  function checkedSecrets(script: AutomationScript, raw: Record<string, unknown>) {
    const params = script.params.filter((p) => p.secret && Object.hasOwn(raw, p.name));
    const checked = validateAutomationValues({ params }, raw);
    if (!checked.ok) throw new AppError(400, "环境参数无效，请核对声明");
    return Object.fromEntries(Object.entries(checked.values).filter(([, value]) => value));
  }
  const envParam = (script: AutomationScript) =>
    script.params.find((param) => param.name === "env" && !param.secret);

  function visibleCache() {
    const cache = readAutomationEnvCache(base);
    return Object.fromEntries(
      Object.entries(cache).filter(([id]) => {
        const script = store.findScript(id);
        return script && envParam(script);
      }),
    );
  }

  function shortcutValues(script: AutomationScript, cache: Record<string, string>) {
    const param = envParam(script);
    const value = cache[script.id];
    return param && value ? { [param.name]: value } : {};
  }

  function shortcutReady(script: AutomationScript, values: Record<string, string>) {
    const names = new Set(savedNames(script));
    return (
      script.params.every((param) => !param.secret || !param.required || names.has(param.name)) &&
      validateAutomationValues({ params: script.params.filter((param) => !param.secret) }, values)
        .ok
    );
  }

  function rememberEnv(script: AutomationScript, values: Record<string, unknown>) {
    const param = envParam(script);
    const raw = param ? values[param.name] : undefined;
    if (!param || typeof raw !== "string" || !raw) return;
    const checked = validateAutomationValues({ params: [param] }, { [param.name]: raw });
    if (!checked.ok) return;
    try {
      writeAutomationEnvValue(base, script.id, checked.values[param.name] ?? "");
    } catch {
      // 缓存写入失败不影响脚本执行
    }
  }

  const scriptDraftBody = async (req: IncomingMessage, forUpdate = false) => {
    const body = await readJsonBody(req, 96 * 1024);
    if (!isRecord(body)) throw new AppError(400, "请求体须为 JSON 对象");
    if (forUpdate) {
      const { revision, keepSavedEnvironment, ...rest } = body;
      if (keepSavedEnvironment !== undefined && typeof keepSavedEnvironment !== "boolean")
        throw new AppError(400, "keepSavedEnvironment 须为布尔值");
      const draft = validateScriptDraft(rest, store.list().targets);
      if (!draft.ok) {
        throw new AppError(400, draft.errors.slice(0, 3).join("；"), { errors: draft.errors });
      }
      return { revision: readBodyRevision({ revision }), draft: draft.value, keepSavedEnvironment };
    }
    const draft = validateScriptDraft(body, store.list().targets);
    if (!draft.ok) {
      throw new AppError(400, draft.errors.slice(0, 3).join("；"), { errors: draft.errors });
    }
    return { revision: 1, draft: draft.value };
  };

  const targetDraftBody = async (req: IncomingMessage, forUpdate = false) => {
    const body = await readJsonBody(req, 16 * 1024);
    if (!isRecord(body)) throw new AppError(400, "请求体须为 JSON 对象");
    if (forUpdate) {
      const { revision, ...rest } = body;
      const draft = validateTargetDraft(rest);
      if (!draft.ok) {
        throw new AppError(400, draft.errors.slice(0, 3).join("；"), { errors: draft.errors });
      }
      return { revision: readBodyRevision({ revision }), draft: draft.value };
    }
    const draft = validateTargetDraft(body);
    if (!draft.ok) {
      throw new AppError(400, draft.errors.slice(0, 3).join("；"), { errors: draft.errors });
    }
    return { revision: 1, draft: draft.value };
  };

  return [
    {
      method: "GET",
      segments: ["api", "automation", "shortcuts"],
      handler({ req }) {
        assertRead(req);
        const { scripts, runs } = store.list();
        const cache = visibleCache();
        const capabilities = manager.capabilities();
        return jsonResult(
          scripts.map((script) => ({
            id: script.id,
            name: script.name,
            revision: script.revision,
            kind: script.kind,
            running: runs.some((run) => run.scriptId === script.id && run.state === "running"),
            ready:
              (script.kind === "ssh"
                ? capabilities.ssh && !!targetFor(script)
                : script.kind === "local-powershell"
                  ? capabilities.powershell
                  : capabilities.bash) && shortcutReady(script, shortcutValues(script, cache)),
          })),
        );
      },
    },
    {
      method: "GET",
      segments: ["api", "automation", "state"],
      handler({ req }) {
        assertRead(req);
        const { scripts, targets, runs } = store.list();
        return jsonResult({
          repositoryRoot: config.repositoryRoot,
          scripts,
          targets,
          runs,
          envCache: visibleCache(),
          savedSecrets: Object.fromEntries(
            scripts.map((script) => [script.id, savedNames(script)]),
          ),
          capabilities: manager.capabilities(),
          maxConcurrent: deps.maxConcurrent ?? 8,
        });
      },
    },
    {
      method: "POST",
      segments: ["api", "automation", "scripts"],
      async handler({ req }) {
        assertWrite(req, WRITE_ACTION);
        const { draft } = await scriptDraftBody(req);
        return jsonResult({ script: store.createScript(draft) }, 201);
      },
    },
    {
      method: "PUT",
      segments: ["api", "automation", "scripts", ":id"],
      async handler({ req, params }) {
        assertWrite(req, WRITE_ACTION);
        const { revision, draft, keepSavedEnvironment } = await scriptDraftBody(req, true);
        const id = params.id ?? "";
        const previous = keepSavedEnvironment ? store.requireScript(id) : null;
        const script = store.updateScript(id, revision, draft);
        if (!previous) return jsonResult({ script });
        let savedEnvironment: ReturnType<AutomationSecretEnv["preserveScriptUpdate"]> | "failed";
        try {
          savedEnvironment = secretEnv.preserveScriptUpdate(previous, script, targetFor(previous));
        } catch {
          // The registry was updated; distinguish an environment migration error from a failed edit.
          savedEnvironment = "failed";
        }
        return jsonResult({ script, savedEnvironment });
      },
    },
    {
      method: "DELETE",
      segments: ["api", "automation", "scripts", ":id"],
      handler({ req, params, url }) {
        assertWrite(req, WRITE_ACTION);
        store.deleteScript(params.id ?? "", queryRevision(url.searchParams.get("revision")));
        secretEnv.clear(params.id ?? "");
        return jsonResult({ ok: true });
      },
    },
    {
      method: "POST",
      segments: ["api", "automation", "targets"],
      async handler({ req }) {
        assertWrite(req, WRITE_ACTION);
        const { draft } = await targetDraftBody(req);
        return jsonResult({ target: store.createTarget(draft) }, 201);
      },
    },
    {
      method: "PUT",
      segments: ["api", "automation", "targets", ":id"],
      async handler({ req, params }) {
        assertWrite(req, WRITE_ACTION);
        const { revision, draft } = await targetDraftBody(req, true);
        return jsonResult({
          target: store.updateTarget(params.id ?? "", revision, draft),
        });
      },
    },
    {
      method: "DELETE",
      segments: ["api", "automation", "targets", ":id"],
      handler({ req, params, url }) {
        assertWrite(req, WRITE_ACTION);
        store.deleteTarget(params.id ?? "", queryRevision(url.searchParams.get("revision")));
        return jsonResult({ ok: true });
      },
    },
    {
      method: "POST",
      segments: ["api", "automation", "preview"],
      async handler({ req }) {
        assertWrite(req, RUN_ACTION);
        const body = await readJsonBody(req, 16 * 1024);
        if (
          !isRecord(body) ||
          Object.keys(body).some((key) => !["scriptId", "values"].includes(key))
        ) {
          throw new AppError(400, "预览参数仅接受 scriptId 与 values");
        }
        if (typeof body.scriptId !== "string") throw new AppError(400, "scriptId 无效");
        return jsonResult(manager.preview(body.scriptId, body.values));
      },
    },
    {
      method: "PUT",
      segments: ["api", "automation", "env-cache"],
      async handler({ req }) {
        assertWrite(req, WRITE_ACTION);
        const body = await readJsonBody(req, 4 * 1024);
        if (
          !isRecord(body) ||
          Object.keys(body).some((key) => !["scriptId", "value"].includes(key))
        ) {
          throw new AppError(400, "环境值缓存请求只接受 scriptId 与 value");
        }
        if (typeof body.scriptId !== "string") throw new AppError(400, "scriptId 无效");
        if (typeof body.value !== "string") throw new AppError(400, "环境值须为文本");
        const script = store.requireScript(body.scriptId);
        const param = envParam(script);
        if (!param) throw new AppError(400, "该脚本没有可缓存的非敏感 env 参数");
        const value =
          body.value === ""
            ? ""
            : (() => {
                const checked = validateAutomationValues(
                  { params: [param] },
                  { [param.name]: body.value },
                );
                if (!checked.ok) {
                  throw new AppError(400, checked.errors.slice(0, 3).join("；"), {
                    errors: checked.errors,
                  });
                }
                return checked.values[param.name] ?? "";
              })();
        writeAutomationEnvValue(base, script.id, value);
        return jsonResult({ envCache: visibleCache() });
      },
    },
    {
      method: "PUT",
      segments: ["api", "automation", "scripts", ":id", "environment"],
      async handler({ req, params }) {
        assertWrite(req, WRITE_ACTION);
        const body = await readJsonBody(req, 32 * 1024);
        if (
          !isRecord(body) ||
          Object.keys(body).some((k) => !["revision", "values"].includes(k)) ||
          !isRecord(body.values)
        )
          throw new AppError(400, "环境请求仅接受 revision 与 values");
        const script = store.requireScript(params.id ?? "");
        if (readBodyRevision(body) !== script.revision) throw new AppError(409, "脚本版本已变化");
        const selected = checkedSecrets(script, body.values);
        const values = Object.keys(body.values).length
          ? { ...secretEnv.read(script, targetFor(script)), ...selected }
          : {};
        store.ensureRuntimeDirs();
        secretEnv.save(script, targetFor(script), values);
        return jsonResult({ savedSecrets: Object.keys(values) });
      },
    },
    {
      method: "POST",
      segments: ["api", "automation", "runs"],
      async handler({ req }) {
        assertWrite(req, RUN_ACTION);
        const body = await readJsonBody(req, 32 * 1024);
        if (
          !isRecord(body) ||
          Object.keys(body).some(
            (key) =>
              ![
                "scriptId",
                "values",
                "revision",
                "useSavedSecrets",
                "rememberSecrets",
                "quick",
              ].includes(key),
          )
        ) {
          throw new AppError(
            400,
            "运行请求仅接受 scriptId、revision 与 values，不接受命令、路径或主机参数",
          );
        }
        if (typeof body.scriptId !== "string") throw new AppError(400, "scriptId 无效");
        if (
          body.revision !== undefined &&
          readBodyRevision(body) !== store.requireScript(body.scriptId).revision
        ) {
          throw new AppError(409, "脚本版本已变化，请重新核对后执行");
        }
        const script = store.requireScript(body.scriptId);
        if (
          !isRecord(body.values) ||
          [body.useSavedSecrets, body.rememberSecrets, body.quick].some(
            (v) => v !== undefined && typeof v !== "boolean",
          )
        )
          throw new AppError(400, "运行参数无效");
        if (body.quick) {
          if (
            body.revision === undefined ||
            body.rememberSecrets ||
            Object.keys(body.values).length
          )
            throw new AppError(400, "快捷运行只使用此版本的已保存参数或默认值");
          const preset = shortcutValues(script, visibleCache());
          if (!shortcutReady(script, preset))
            throw new AppError(409, "已保存参数不可用，请打开脚本补充或核对后运行");
          if (
            store.list().runs.some((run) => run.scriptId === script.id && run.state === "running")
          )
            throw new AppError(409, "该脚本正在运行，请查看运行记录");
          const values = { ...secretEnv.read(script, targetFor(script)), ...preset };
          return jsonResult({ run: manager.start(script.id, values) }, 202);
        }
        const values = {
          ...(body.useSavedSecrets ? secretEnv.read(script, targetFor(script)) : {}),
          ...body.values,
        };
        if (body.rememberSecrets) {
          const checked = validateAutomationValues(script, values);
          if (!checked.ok) throw new AppError(400, "运行参数缺失或无效");
          const selected = Object.fromEntries(
            script.params
              .filter((p) => p.secret && checked.values[p.name])
              .map((p) => [p.name, checked.values[p.name] ?? ""]),
          );
          store.ensureRuntimeDirs();
          secretEnv.save(script, targetFor(script), selected);
        }
        const run = manager.start(body.scriptId, values);
        rememberEnv(script, values);
        return jsonResult({ run }, 202);
      },
    },
    {
      method: "GET",
      segments: ["api", "automation", "runs", ":id"],
      handler({ req, params }) {
        assertRead(req);
        return jsonResult(manager.snapshot(params.id ?? ""));
      },
    },
    {
      method: "POST",
      segments: ["api", "automation", "runs", ":id", "stop"],
      async handler({ req, params }) {
        assertWrite(req, RUN_ACTION);
        await readJsonBody(req, 1024);
        return jsonResult({ run: manager.stop(params.id ?? "") });
      },
    },
    {
      method: "GET",
      segments: ["api", "automation", "runs", ":id", "events"],
      handler({ req, params, url, head }) {
        assertRead(req);
        const rawLastId = req.headers["last-event-id"];
        const lastId = Array.isArray(rawLastId) ? rawLastId[0] : rawLastId;
        return manager.openEvents(params.id ?? "", parseAfter(url, lastId), head);
      },
    },
  ];
}
