import type { OnlineReading, OnlineStatus, OnlineTarget } from "../../../../shared/online.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { assertLocalOrigin, type Route } from "../../router.ts";

// 固定入口以 Gateway 配置和公开站点登记为依据；仅在 Entry 明确代理健康路径时标为健康探测。
const targets: readonly OnlineTarget[] = [
  { id: "memory", name: "记忆中枢", url: "https://memory.ranxin.cc/health", kind: "health" },
  { id: "blog", name: "燃芯博客", url: "https://blog.ranxin.cc/", kind: "site" },
  { id: "tools", name: "燃芯工具箱", url: "https://tools.ranxin.cc/", kind: "site" },
  { id: "control", name: "控制台", url: "https://control.ranxin.cc/", kind: "site" },
  { id: "data", name: "数据平台", url: "https://data.ranxin.cc/", kind: "site" },
  { id: "skill", name: "技能库", url: "https://skill.ranxin.cc/", kind: "site" },
];

const maxBodyBytes = 4096;

async function validHealth(response: Response) {
  if (!response.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    await response.body?.cancel();
    return false;
  }
  const reader = response.body?.getReader();
  if (!reader) return false;
  const buffer = new Uint8Array(maxBodyBytes);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > maxBodyBytes) return false;
      buffer.set(value, offset);
      offset += value.length;
    }
    const content: unknown = JSON.parse(new TextDecoder().decode(buffer.subarray(0, offset)));
    return (
      !!content && typeof content === "object" && "status" in content && content.status === "ok"
    );
  } finally {
    void reader.cancel().catch(() => {});
  }
}

type ProbeFetch = (url: string, init: RequestInit) => Promise<Response>;

export function onlineRoutes(
  lifetime: AbortSignal,
  request: ProbeFetch = fetch,
  now = Date.now,
): Route[] {
  let latest: OnlineReading[] | undefined;
  let expires = 0;
  let pending: Promise<OnlineReading[]> | undefined;

  async function probe(target: OnlineTarget): Promise<OnlineReading> {
    const started = performance.now();
    const timeout = AbortSignal.timeout(4000);
    let httpStatus: number | null = null;
    let status: OnlineStatus;
    try {
      const response = await request(target.url, {
        method: target.kind === "health" ? "GET" : "HEAD",
        redirect: "manual",
        credentials: "omit",
        signal: AbortSignal.any([lifetime, timeout]),
      });
      httpStatus = response.status;
      if (target.kind === "health" && response.ok) {
        status = (await validHealth(response)) ? "healthy" : "invalid-health";
      } else {
        void response.body?.cancel().catch(() => {});
        status = response.ok
          ? "reachable"
          : target.kind === "site" && httpStatus >= 300 && httpStatus < 400
            ? "redirect"
            : "http-error";
      }
    } catch {
      status = timeout.aborted ? "timeout" : httpStatus ? "invalid-health" : "unreachable";
    }
    return {
      ...target,
      status,
      httpStatus,
      latencyMs: Math.round(performance.now() - started),
      checkedAt: new Date(now()).toISOString(),
    };
  }

  async function readings() {
    const result: OnlineReading[] = [];
    for (let i = 0; i < targets.length; i += 3)
      result.push(...(await Promise.all(targets.slice(i, i + 3).map(probe))));
    latest = result;
    expires = now() + 60_000;
    return result;
  }

  return [
    {
      method: "GET",
      segments: ["api", "online", "status"],
      async handler({ req, url, head }) {
        assertLocalOrigin(req);
        if (
          req.headers["x-ranxin-monitor"] !== "1" ||
          (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")
        )
          throw new AppError(403, "仅接受工作台同源监控请求");
        if (head || url.search) throw new AppError(400, "线上监控不接受自定义探测参数");
        if (latest && now() < expires) return jsonResult(latest);
        pending ??= readings().finally(() => {
          pending = undefined;
        });
        return jsonResult(await pending);
      },
    },
  ];
}
