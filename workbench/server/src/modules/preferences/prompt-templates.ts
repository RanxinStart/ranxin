import { createHash, randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  emptyPrompts,
  type PromptState,
  type PromptStore,
  validPromptStore,
} from "../../../../shared/prompt-templates.ts";
import type { WorkbenchConfig } from "../../config.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { type Route, type RouteHandler, readJsonBody } from "../../router.ts";

const limit = 64 * 1024;
function state(store: PromptStore): PromptState {
  return { store, revision: createHash("sha256").update(JSON.stringify(store)).digest("hex") };
}
function profileFile(base: string, create: boolean) {
  let directory = base;
  for (const part of ["Ranxin", "Workbench"]) {
    directory = join(directory, part);
    const info = lstatSync(directory, { throwIfNoEntry: false });
    if (!info) {
      if (!create) return;
      mkdirSync(directory, { mode: 0o700 });
    } else if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new AppError(409, "提示词配置目录异常");
    }
  }
  return join(directory, "prompt-templates-v1.json");
}
function read(file?: string): PromptState {
  if (!file) return state(emptyPrompts());
  const info = lstatSync(file, { throwIfNoEntry: false });
  if (!info) return state(emptyPrompts());
  try {
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > limit)
      throw Error("invalid file");
    const data: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!validPromptStore(data)) throw Error("invalid store");
    return state(data);
  } catch {
    throw new AppError(409, "提示词配置异常，未覆盖原文件");
  }
}

export function promptTemplateRoutes(config: WorkbenchConfig): Route[] {
  const base = config.desktopProfileBase;
  if (!base || config.host !== "127.0.0.1") return [];
  const handler: RouteHandler = async ({ req, method }) => {
    const headers = req.headers;
    const host = `127.0.0.1:${req.socket.localPort}`;
    const writing = method === "PUT";
    if (
      headers.host !== host ||
      headers["x-ranxin-preferences"] !== "1" ||
      headers["sec-fetch-site"] !== "same-origin" ||
      headers["sec-fetch-dest"] !== "empty" ||
      ((writing || headers.origin !== undefined) && headers.origin !== `http://${host}`)
    )
      throw new AppError(403, "仅接受工作台同源请求");
    let patch: unknown;
    if (writing) {
      if (headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== "application/json")
        throw new AppError(415, "需要 application/json 请求体");
      patch = await readJsonBody(req, limit + 256);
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
    }
    const before = read(profileFile(base, false));
    if (
      !writing ||
      !patch ||
      typeof patch !== "object" ||
      !("store" in patch) ||
      !validPromptStore(patch.store) ||
      !("revision" in patch)
    )
      return jsonResult(before);
    if (before.revision !== patch.revision)
      throw new AppError(409, "提示词已有其他修改，请重新读取后再保存");
    const after = state(patch.store);
    if (after.revision === before.revision) return jsonResult(before);
    const content = JSON.stringify(after.store);
    if (Buffer.byteLength(content) > limit) throw new AppError(413, "提示词总大小不能超过 64 KiB");
    const file = profileFile(base, true);
    if (!file) throw new AppError(500, "无法创建提示词配置目录");
    const temp = `${file}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temp, content, { flag: "wx", mode: 0o600, flush: true });
      renameSync(temp, file);
    } catch {
      throw new AppError(500, "无法保存提示词，请重试");
    } finally {
      try {
        unlinkSync(temp);
      } catch {}
    }
    return jsonResult(after);
  };
  return ["GET", "PUT"].map((method) => ({
    method,
    segments: ["api", "desktop", "prompts"],
    handler,
  }));
}
