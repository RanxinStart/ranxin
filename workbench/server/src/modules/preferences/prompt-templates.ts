import { createHash } from "node:crypto";
import { join } from "node:path";
import {
  emptyPrompts,
  type PromptState,
  type PromptStore,
  validPromptStore,
} from "../../../../shared/prompt-templates.ts";
import type { WorkbenchConfig } from "../../config.ts";
import { requestPort } from "../../desktop/port.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { type Route, type RouteHandler, readJsonBody } from "../../router.ts";
import { legacyJson, migrate, withSettings } from "./database.ts";

const limit = 64 * 1024;
function state(store: PromptStore, version = 0): PromptState {
  return {
    store,
    revision: version + ":" + createHash("sha256").update(JSON.stringify(store)).digest("hex"),
  };
}

function legacyPrompts(file: string) {
  const data = legacyJson(file, limit);
  if (data === undefined) return;
  // 已移除自动化运行提示词；旧覆盖不再展示，其余个人模板原样保留。
  if (
    data &&
    typeof data === "object" &&
    "overrides" in data &&
    data.overrides &&
    typeof data.overrides === "object" &&
    !Array.isArray(data.overrides)
  ) {
    Reflect.deleteProperty(data.overrides, "automation-run");
  }
  if (!validPromptStore(data)) throw new AppError(409, "旧提示词配置异常，未覆盖原文件");
  return data;
}

function settingsPrompts(base: string, patch?: PromptState): PromptState {
  return (
    withSettings(base, !!patch, (db, directory) => {
      migrate(db, "prompt-templates-v1", () => {
        const old = legacyPrompts(join(directory, "prompt-templates-v1.json"));
        if (old)
          db.query("INSERT OR IGNORE INTO prompt_store(id,body,revision) VALUES (1,?,1)").run(
            JSON.stringify(old),
          );
      });
      const previous = db
        .query<{ body: string; revision: number }, []>(
          "SELECT body,revision FROM prompt_store WHERE id=1",
        )
        .get();
      let store: unknown = emptyPrompts();
      if (previous) {
        try {
          store = JSON.parse(previous.body);
        } catch {
          throw new AppError(409, "提示词数据库内容异常");
        }
      }
      if (!validPromptStore(store)) throw new AppError(409, "提示词数据库内容异常");
      const version = previous?.revision ?? 0;
      const before = state(store, version);
      if (!patch) return before;
      if (before.revision !== patch.revision)
        throw new AppError(409, "提示词已有其他修改，请重新读取后再保存");
      const content = JSON.stringify(patch.store);
      if (Buffer.byteLength(content) > limit)
        throw new AppError(413, "提示词总大小不能超过 64 KiB");
      if (content === JSON.stringify(store)) return before;
      db.query(
        "INSERT INTO prompt_store(id,body,revision) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,revision=excluded.revision",
      ).run(content, version + 1);
      return state(patch.store, version + 1);
    }) ?? state(emptyPrompts())
  );
}

export function promptTemplateRoutes(config: WorkbenchConfig): Route[] {
  const base = config.desktopProfileBase;
  if (!base || config.host !== "127.0.0.1") return [];
  const handler: RouteHandler = async ({ req, method }) => {
    const headers = req.headers;
    const host = `127.0.0.1:${requestPort(req)}`;
    const writing = method === "PUT";
    if (
      headers.host !== host ||
      headers["x-ranxin-preferences"] !== "1" ||
      headers["sec-fetch-site"] !== "same-origin" ||
      headers["sec-fetch-dest"] !== "empty" ||
      ((writing || headers.origin !== undefined) && headers.origin !== `http://${host}`)
    )
      throw new AppError(403, "仅接受工作台同源请求");
    if (!writing) return jsonResult(settingsPrompts(base));
    if (headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== "application/json")
      throw new AppError(415, "需要 application/json 请求体");
    const patch = await readJsonBody(req, limit + 256);
    if (
      !patch ||
      typeof patch !== "object" ||
      Array.isArray(patch) ||
      Object.keys(patch).length !== 2 ||
      !("revision" in patch) ||
      typeof patch.revision !== "string" ||
      !("store" in patch) ||
      !validPromptStore(patch.store)
    )
      throw new AppError(400, "提示词内容或变量不合法，请检查必需变量和长度");
    return jsonResult(settingsPrompts(base, { revision: patch.revision, store: patch.store }));
  };
  return ["GET", "PUT"].map((method) => ({
    method,
    segments: ["api", "desktop", "prompts"],
    handler,
  }));
}
