import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DESKTOP_WORKER_PORTS } from "../../shared/ports.ts";
import { loadConfig } from "../src/config.ts";
import { desktopGateway, forwardBusiness } from "../src/desktop/gateway.ts";

async function listen(s: Server) {
  await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", resolve));
  const port = (s.address() as AddressInfo).port;
  return { port, origin: "http://127.0.0.1:" + port };
}
async function close(s: Server) {
  const stopped = new Promise<void>((resolve) => s.close(() => resolve()));
  s.closeAllConnections();
  await stopped;
}
test("隔离副本：重启真实 Bun 子进程，保留静态入口与实时前端；执行中的自动化不允许切换", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ranxin-gateway-"));
  const root = join(dir, "workbench");
  for (const name of [
    "server/src/index.ts",
    "server/src/config.ts",
    "server/src/desktop/gateway.ts",
    "scripts/desktop.mjs",
    "shared/ports.ts",
    "shared/desktop-entry-ports.ts",
    "shared/desktop-profile.ts",
    "shared/desktop-mode-types.ts",
    "package.json",
    "../bun.lock",
    "node_modules/vite/package.json",
    "node_modules/@vitejs/plugin-vue/package.json",
    "node_modules/@tailwindcss/vite/package.json",
  ]) {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "fixture");
  }
  const config = {
    ...loadConfig(),
    root,
    repositoryRoot: dir,
    servicesBase: join(dir, "svc"),
    automationBase: join(dir, "autom"),
    desktopProfileBase: join(dir, "user"),
  };
  const s = await desktopGateway(config, (_req, res) => res.end("same-live-front"));
  try {
    const { origin } = await listen(s);
    const route = origin + "/api/desktop/restart-backend";
    const headers = {
      origin,
      "sec-fetch-site": "same-origin",
      "sec-fetch-dest": "empty",
      "x-ranxin-action": "restart-backend",
    };
    const restart = () => fetch(route, { method: "POST", headers });
    expect((await fetch(route)).status).toBe(405);
    expect(
      (await fetch(route, { method: "POST", headers: { ...headers, origin: "null" } })).status,
    ).toBe(403);
    expect((await fetch(route, { method: "POST", headers, body: "unexpected" })).status).toBe(400);
    const payload = await (await fetch(origin + "/api/runtime-version")).json();
    expect(payload.restartable).toBe(true);
    expect(payload.mode).toBe("live");
    expect((await fetch(origin + "/api/yande/preview?url=invalid")).status).toBe(403);
    const create = await fetch(origin + "/api/automation/scripts", {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        "x-ranxin-action": "automation-write",
      },
      body: JSON.stringify({
        name: "子进程交接验证",
        description: "",
        kind: "local-powershell",
        targetId: "",
        shell: "bash",
        body: "Write-Output START; Start-Sleep -Seconds 2; Write-Output END",
        params: [],
        timeoutSec: 20,
      }),
    });
    expect(create.status).toBe(201);
    const { script } = await create.json();
    const run = await fetch(origin + "/api/automation/runs", {
      method: "POST",
      headers: { origin, "content-type": "application/json", "x-ranxin-action": "automation-run" },
      body: JSON.stringify({ scriptId: script.id, revision: script.revision, values: {} }),
    });
    expect(run.status).toBe(202);
    const started = await run.json();
    const stream = await fetch(origin + "/api/automation/runs/" + started.run.id + "/events", {
      headers: { origin },
      signal: AbortSignal.timeout(14000),
    });
    expect(stream.headers.get("content-type")).toContain("text/event-stream");
    expect((await restart()).status).toBe(409);
    const log = await stream.text();
    expect(log).toContain("START");
    expect(log).toContain("END");
    expect(log).toContain("event: done");
    const calls = await Promise.all([restart(), restart()]);
    expect(calls.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await (await fetch(origin)).text()).toBe("same-live-front");
    expect(await (await fetch(origin + "/api/health")).json()).toEqual({ ok: true });
    expect(
      (await fetch(origin + "/api/automation/runs/" + started.run.id, { headers: { origin } }))
        .status,
    ).toBe(200);
    // 占满其余交接槽，验证新版本准备失败仍保留原进程、解除写冻结；不碰其他进程。
    const blockers: Server[] = [];
    try {
      for (const n of DESKTOP_WORKER_PORTS) {
        const blocker = createServer();
        const mine = await new Promise<boolean>((resolve) => {
          blocker.once("error", () => resolve(false));
          blocker.listen(n, "127.0.0.1", () => resolve(true));
        });
        if (mine) blockers.push(blocker);
      }
      expect((await restart()).status).toBe(503);
      expect(await (await fetch(origin + "/api/health")).json()).toEqual({ ok: true });
      const after = await fetch(origin + "/api/automation/scripts", {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          "x-ranxin-action": "automation-write",
        },
        body: "{}",
      });
      expect(after.status).toBe(400);
    } finally {
      for (const blocker of blockers) await close(blocker);
    }
    // 模型等业务依赖与服务端口更新不应被固定入口误拦截。
    writeFileSync(join(root, "package.json"), "business dependency changed");
    writeFileSync(join(dir, "bun.lock"), "workspace dependency changed");
    writeFileSync(join(root, "shared/ports.ts"), "business port changed");
    expect((await restart()).status).toBe(200);
    expect(await (await fetch(origin)).text()).toBe("same-live-front");
    writeFileSync(join(root, "node_modules/vite/package.json"), "changed live toolchain");
    expect((await restart()).status).toBe(409);
    writeFileSync(join(root, "node_modules/vite/package.json"), "fixture");
    writeFileSync(join(root, "server/src/index.ts"), "changed boot file");
    expect((await restart()).status).toBe(409);
  } finally {
    await close(s);
    await Bun.sleep(200);
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}, 30000);

test("透明转发图片流、已知长度、HEAD、Range、浏览器元数据和客户端取消", async () => {
  let release = () => {};
  let cancelled = () => {};
  const upstream = createServer((req, res) => {
    expect(req.headers["x-ranxin-internal"]).toBe("test-token");
    if (req.url === "/cancel") {
      res.writeHead(200);
      res.write("first");
      req.socket.once("close", () => cancelled());
      return;
    }
    expect(req.headers["sec-fetch-dest"]).toBe("image");
    if (req.method === "HEAD") {
      res.writeHead(200, { "content-length": "8" });
      res.end();
      return;
    }
    if (req.headers.range === "bytes=2-3") {
      res.writeHead(206, { "content-range": "bytes 2-3/8", "content-length": "2" });
      res.end("cd");
      return;
    }
    res.writeHead(200, { "content-type": "image/jpeg", "content-length": "8" });
    res.write("abcd");
    release = () => res.end("efgh");
  });
  const { port } = await listen(upstream);
  const outer = createServer((q, r) => forwardBusiness(q, r, { port, token: "test-token" }));
  try {
    const { origin } = await listen(outer);
    const headers = {
      "sec-fetch-dest": "image",
      "sec-fetch-site": "same-origin",
      "x-ranxin-internal": "ignored",
    };
    const r = await fetch(origin + "/api/yande/preview", {
      headers,
      signal: AbortSignal.timeout(4000),
    });
    expect(r.headers.get("content-length")).toBe("8");
    const reader = r.body!.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toBe("abcd");
    release();
    expect(new TextDecoder().decode((await reader.read()).value)).toBe("efgh");
    const partial = await fetch(origin, { headers: { ...headers, range: "bytes=2-3" } });
    expect(partial.status).toBe(206);
    expect(partial.headers.get("content-range")).toBe("bytes 2-3/8");
    expect(await partial.text()).toBe("cd");
    const head = await fetch(origin, { method: "HEAD", headers });
    expect(head.headers.get("content-length")).toBe("8");
    expect(await head.text()).toBe("");
    const abort = new AbortController();
    const finished = new Promise<void>((resolve) => {
      cancelled = resolve;
    });
    const response = await fetch(origin + "/cancel", { signal: abort.signal });
    await response.body!.getReader().read();
    abort.abort();
    await finished;
  } finally {
    release();
    await close(outer);
    await close(upstream);
  }
}, 10000);
