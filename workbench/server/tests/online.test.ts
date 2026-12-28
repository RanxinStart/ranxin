import { expect, test } from "bun:test";
import type { ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { isPreferenceValue, workfeedScriptsKey } from "../../shared/preferences.ts";
import { loadConfig } from "../src/config.ts";
import { AppError } from "../src/error.ts";
import { jsonResult, sendResult } from "../src/http/response.ts";
import { automationRoutes } from "../src/modules/automation/mod.ts";
import { onlineRoutes } from "../src/modules/online/mod.ts";
import { createRouter, type Route } from "../src/router.ts";

async function routeFixture(routes: Route[]) {
  const router = createRouter(routes);
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const head = req.method === "HEAD";
    const method = head ? "GET" : (req.method ?? "GET");
    const route = router.match(method, url.pathname);
    try {
      sendResult(
        req,
        res,
        route
          ? await route.handler({ req, url, method, params: route.params, head })
          : jsonResult({}, 404),
      );
    } catch (reason) {
      sendResult(req, res, jsonResult({}, reason instanceof AppError ? reason.status : 500));
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("listen failed");
  return { server, origin: "http://127.0.0.1:" + addr.port };
}

test("线上监控请求有界、同源、只读且不跟随重定向；区分健康契约和站点响应", async () => {
  const requests: { url: string; method?: string; redirect?: string }[] = [];
  let running = 0,
    maxRunning = 0,
    time = Date.parse("2026-12-01T00:00:00Z");
  let badHealth = false;
  const { server, origin } = await routeFixture(
    onlineRoutes(
      new AbortController().signal,
      async (url, init) => {
        requests.push({ url, method: init.method, redirect: init.redirect });
        expect(init.credentials).toBe("omit");
        expect(init.signal).toBeInstanceOf(AbortSignal);
        maxRunning = Math.max(maxRunning, ++running);
        await Bun.sleep(4);
        running--;
        if (url.endsWith("/health")) return Response.json({ status: badHealth ? "error" : "ok" });
        if (url.includes("blog."))
          return new Response(null, {
            status: 302,
            headers: { location: "http://127.0.0.1/private" },
          });
        if (url.includes("data.")) return new Response(null, { status: 503 });
        if (url.includes("skill.")) throw Error("network failure");
        return new Response(null, { status: 200 });
      },
      () => time,
    ),
  );
  try {
    const url = origin + "/api/online/status";
    const headers = { "x-ranxin-monitor": "1" };
    expect((await fetch(url)).status).toBe(403);
    expect(
      (await fetch(url, { headers: { ...headers, "sec-fetch-site": "cross-site" } })).status,
    ).toBe(403);
    expect((await fetch(url + "?target=https://example.com", { headers })).status).toBe(400);
    expect((await fetch(url, { method: "POST", headers })).status).toBe(404);
    expect(requests).toHaveLength(0);
    const reads = await Promise.all(
      Array.from({ length: 3 }, () => fetch(url, { headers }).then((r) => r.json())),
    );
    const first = reads[0];
    expect(reads).toEqual([first, first, first]);
    expect(first.map((row: { status: string }) => row.status)).toEqual([
      "healthy",
      "redirect",
      "reachable",
      "reachable",
      "http-error",
      "unreachable",
    ]);
    expect(first[0].checkedAt).toBe("2026-12-01T00:00:00.000Z");
    expect(first[1].httpStatus).toBe(302);
    expect(requests).toHaveLength(6);
    expect(maxRunning).toBe(3);
    expect(requests.filter((r) => r.method === "GET")).toHaveLength(1);
    expect(requests.every((r) => r.redirect === "manual" && r.url.startsWith("https://"))).toBe(
      true,
    );
    await fetch(url, { headers });
    expect(requests).toHaveLength(6);
    time += 60_001;
    badHealth = true;
    const next = await (await fetch(url, { headers })).json();
    expect(next[0].status).toBe("invalid-health");
    expect(requests).toHaveLength(12);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test("脚本快捷入口仅暴露清单元数据，未备齐参数、旧版本、重复运行和传命令均被拒绝", async () => {
  const dir = mkdtempSync(join(tmpdir(), "rx-workfeed-script-"));
  const lifetime = new AbortController();
  let spawns = 0;
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: new PassThrough(),
    kill: () => true,
  });
  const { server, origin } = await routeFixture(
    automationRoutes(loadConfig(), lifetime.signal, {
      automationBase: dir,
      binaries: { powershell: "fake-powershell" },
      spawnImpl: () => {
        spawns++;
        return child as unknown as ChildProcess;
      },
    }),
  );
  const api = (path: string, body?: unknown, action = "automation-write") =>
    fetch(origin + "/api/automation/" + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { origin, "content-type": "application/json", "x-ranxin-action": action },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const draft = {
    name: "示例检查",
    description: "",
    kind: "local-powershell",
    targetId: "",
    shell: "bash",
    body: "Write-Output 'test-only'",
    params: [],
    timeoutSec: 10,
  };
  try {
    const good = await api("scripts", draft);
    expect(good.status).toBe(201);
    const { script } = await good.json();
    const needs = await api("scripts", {
      ...draft,
      name: "填写环境",
      body: "Write-Output '{{env}}'",
      params: [
        {
          name: "env",
          label: "环境",
          required: true,
          secret: false,
          defaultValue: "",
          pattern: "",
          options: [],
        },
      ],
    });
    expect(needs.status).toBe(201);
    const { script: waiting } = await needs.json();
    const shortcuts = await (await api("shortcuts")).json();
    expect(shortcuts.find((row: { id: string }) => row.id === waiting.id)?.ready).toBe(false);
    expect(JSON.stringify(shortcuts)).not.toContain("Write-Output");
    expect(JSON.stringify(shortcuts)).not.toContain("defaultValue");
    const params = { scriptId: script.id, quick: true, values: {}, revision: script.revision };
    expect((await api("runs", params)).status).toBe(403);
    expect((await api("runs", { ...params, command: "anything" }, "automation-run")).status).toBe(
      400,
    );
    expect((await api("runs", { ...params, revision: 9999 }, "automation-run")).status).toBe(409);
    expect((await api("runs", { ...params, scriptId: waiting.id }, "automation-run")).status).toBe(
      409,
    );
    expect(spawns).toBe(0);
    expect((await api("runs", params, "automation-run")).status).toBe(202);
    expect((await api("runs", params, "automation-run")).status).toBe(409);
    expect(spawns).toBe(1);
    child.emit("close", 0, null);
  } finally {
    lifetime.abort();
    server.close();
    server.closeAllConnections();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 10 });
  }
});

test("快捷展示偏好只保存至多六个已登记格式的脚本 ID，支持清空和重置", () => {
  for (const v of ["default", "[]", '["s-111111111111"]'])
    expect(isPreferenceValue(workfeedScriptsKey, v)).toBe(true);
  for (const v of [
    '["powershell.exe"]',
    '["s-111111111111","s-111111111111"]',
    JSON.stringify(Array.from({ length: 7 }, (_, i) => "s-" + String(i).padStart(12, "0"))),
  ]) {
    expect(isPreferenceValue(workfeedScriptsKey, v)).toBe(false);
  }
});
