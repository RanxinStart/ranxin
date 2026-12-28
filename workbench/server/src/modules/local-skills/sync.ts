import type { SkillSyncState } from "../../../../shared/local-skills.ts";
import { DESKTOP_PORT, DEV_API_PORT, DEV_UI_PORT } from "../../../../shared/ports.ts";
import { requestPort } from "../../desktop/port.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { type Route, type RouteHandler, readJsonBody } from "../../router.ts";
import { createOnlineSkillClient, type SkillSyncClient } from "./sync-client.ts";
import { skillLibrary, syncRelease } from "./sync-storage.ts";

function initial(): SkillSyncState {
  return {
    status: "idle",
    total: 0,
    processed: 0,
    copied: 0,
    updated: 0,
    unchanged: 0,
    skipped: 0,
    failed: 0,
    items: [],
  };
}

export function skillSyncHost(listenerPort?: number): string | undefined {
  if (listenerPort === DESKTOP_PORT) return `127.0.0.1:${DESKTOP_PORT}`;
  // 独立开发界面通过固定 Vite 代理保留浏览器原 Host/Origin；不放行任意本机端口。
  if (listenerPort === DEV_API_PORT) return `127.0.0.1:${DEV_UI_PORT}`;
}

export function localSkillSyncRoutes(
  root: string,
  signal: AbortSignal,
  clientOverride?: SkillSyncClient,
  hostForPort = skillSyncHost,
  trackBusy?: (check: () => boolean) => void,
): Route[] {
  let state = initial();
  trackBusy?.(() => state.status === "running");
  async function sync() {
    state = { ...initial(), status: "running" };
    try {
      const client = clientOverride ?? createOnlineSkillClient(root, signal);
      const releases = await client.list();
      state.total = releases.length;
      if (releases.length === 100)
        state.notice = "线上清单单次最多返回 100 项，本次仅同步已返回的发布版本。";
      const library = await skillLibrary(root);
      for (const release of releases) {
        if (signal.aborted) throw Error("工作台已结束此次同步。");
        state.current = release.name;
        try {
          const result = await syncRelease(library, release, () => client.prepare(release));
          state[result.outcome]++;
          state.items.push({ name: release.name, version: release.version, ...result });
        } catch {
          state.failed++;
          state.items.push({
            name: release.name,
            version: release.version,
            outcome: "failed",
            reason: "技能包读取、校验或写入失败，未覆盖本地技能。",
          });
        }
        state.processed++;
      }
      state.status = "complete";
    } catch (error) {
      state.status = "failed";
      state.notice =
        error instanceof Error && !("code" in error)
          ? error.message
          : "同步未能完成，请检查本地技能库目录。";
    } finally {
      state.current = undefined;
    }
  }
  const handler: RouteHandler = async ({ req, method }) => {
    const headers = req.headers;
    const host = hostForPort(requestPort(req));
    if (
      !host ||
      headers.host !== host ||
      headers["x-ranxin-action"] !== "skill-sync" ||
      headers["sec-fetch-site"] !== "same-origin" ||
      headers["sec-fetch-dest"] !== "empty" ||
      ((method === "POST" || headers.origin !== undefined) && headers.origin !== `http://${host}`)
    )
      throw new AppError(403, "仅接受工作台同源请求");
    if (method === "POST") {
      if (headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== "application/json")
        throw new AppError(415, "需要 JSON 请求");
      const body = await readJsonBody(req, 512);
      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).length !== 0
      )
        throw new AppError(400, "同步只使用已登记线上技能库，不接受路径或地址参数");
      if (state.status !== "running") void sync();
      return jsonResult(state, 202);
    }
    return jsonResult(state);
  };
  return ["GET", "POST"].map((method) => ({
    method,
    segments: ["api", "local-skills", "sync"],
    handler,
  }));
}
