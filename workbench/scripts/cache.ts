import { resolve } from "node:path";
import { type CacheOverview, type ClearCacheResult, isServerCacheId } from "../shared/cache.ts";
import { DESKTOP_PORT, isWorkbenchBackendPort } from "../shared/ports.ts";

export async function manageCache(
  args: readonly string[],
  port = Number(process.env.WORKBENCH_PORT ?? DESKTOP_PORT),
  send: (url: string, options: RequestInit) => Promise<Response> = fetch,
) {
  const [op, ...ids] = args;
  if (!isWorkbenchBackendPort(port)) throw new Error("工作台端口无效");
  if (
    !(op === "list" && !ids.length) &&
    !(op === "clear" && ids.length && ids.every(isServerCacheId))
  )
    throw new Error("用法 bun workbench/scripts/cache.ts list 或 clear <缓存 ID...>");
  const origin = `http://127.0.0.1:${port}`;
  async function request<T>(clear = false): Promise<T> {
    const response = await send(origin + (clear ? "/api/cache/clear" : "/api/cache"), {
      method: clear ? "POST" : "GET",
      headers: { origin, "x-ranxin-action": "cache-clear", "content-type": "application/json" },
      body: clear ? JSON.stringify({ ids }) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`工作台缓存请求失败 HTTP ${response.status}`);
    return response.json() as Promise<T>;
  }
  const overview = await request<CacheOverview>();
  if (overview.repositoryRoot !== resolve(import.meta.dir, "../.."))
    throw new Error("运行中的工作台与本仓库不匹配，请核对端口");
  if (op === "list") return overview;
  if (ids.some((id) => !overview.entries.some((entry) => entry.id === id && !entry.unavailable)))
    throw new Error("缓存不可用，请先查询当前实例的缓存列表");
  return request<ClearCacheResult>(true);
}

if (import.meta.main) {
  try {
    const result = await manageCache(process.argv.slice(2));
    console.log(JSON.stringify(result, null, 2));
    if ("failed" in result && result.failed.length) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : "请核对工作台端口和运行状态");
    process.exitCode = 1;
  }
}
