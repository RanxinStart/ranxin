import { expect, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { catalog } from "../src/modules/jobs/catalog.ts";
import { devServices } from "../src/modules/jobs/dev.ts";
import { localUrl, probe } from "../src/modules/jobs/health.ts";
import { registerSczq, scriptArgs, sczqController } from "../src/modules/jobs/lifecycle.ts";

test("lifecycle is local-only, bound to the script fingerprint and current state; supervisor survives readiness", async () => {
  const base = mkdtempSync(join(tmpdir(), "rx-lifecycle-"));
  try {
    const root = join(base, "ranxin"),
      project = join(base, "sczq-business-platform"),
      scripts = join(base, "07-脚本");
    const runtime = join(project, ".local/runtime");
    for (const folder of [root, runtime, scripts]) mkdirSync(folder, { recursive: true });
    writeFileSync(join(root, "projects.json"), "{}");
    const script = join(scripts, "sczq-dev.ps1");
    writeFileSync(script, "# fixture only");
    const state = join(runtime, "sczq-dev-processes.json");
    const registry = catalog(root, base);
    const sha256 = createHash("sha256").update(readFileSync(script)).digest("hex");
    const calls: string[][] = [];
    let ok = false;
    let http200 = false;
    let time = Date.now() - 1000;
    let exit: ((ok: boolean) => void) | undefined;
    const listen = async () => ({ busy: false });
    const ctrl = sczqController(
      registry,
      listen,
      () => {},
      async (file, action, batch, onExit) => {
        exit = onExit;
        calls.push(scriptArgs(file, action, batch));
      },
      async (endpoint) => ({
        ...endpoint,
        ok: http200 && (!endpoint.requireOk || ok),
        status: http200 ? 200 : null,
      }),
      () => time,
    );
    const { id } = ctrl;
    expect(await ctrl.status()).toEqual([]);
    expect(() =>
      registry.add({ name: "unsafe", kind: "lifecycle", path: project, port: 3258, script }),
    ).toThrow();
    expect(() => registerSczq(registry, { script, sha256: "wrong", withBatch: true })).toThrow();
    registerSczq(registry, { script, sha256, withBatch: true });
    const row = async () => (await ctrl.status())[0];
    expect(await row()).toMatchObject({
      canStart: true,
      canStop: false,
      state: "idle",
      withBatch: true,
    });
    const panel = join(project, "workbench-service.json");
    const serviceChecks = [
      { id: "backend", label: "后端服务" },
      { id: "frontend", label: "页面入口" },
    ];
    const panelBase = { version: 1, entries: [], serviceTitle: "服务检查" };
    writeFileSync(panel, JSON.stringify({ ...panelBase, serviceChecks: serviceChecks.slice(1) }));
    expect(await row()).toMatchObject({ panelIssue: expect.stringContaining("原有管理方式") });
    writeFileSync(panel, JSON.stringify({ ...panelBase, serviceChecks }));
    expect(await row()).toMatchObject({
      panelIssue: "",
      probes: [
        { ...serviceChecks[0], requireOk: true, url: "http://127.0.0.1:8058/health" },
        { ...serviceChecks[1], url: "http://127.0.0.1:3258/bizhub/" },
      ],
    });
    expect(calls).toHaveLength(0);
    expect(() =>
      registry.add({ name: "duplicate", path: project, kind: "watch", port: 8058 }),
    ).toThrow();
    await expect(ctrl.execute({ id, action: "start", script })).rejects.toMatchObject({
      status: 400,
    });
    await expect(ctrl.execute({ id, action: "stop" })).rejects.toMatchObject({ status: 409 });
    await ctrl.execute({ id, action: "start" });
    expect(calls[0]?.slice(-4)).toEqual([script, "-Action", "Start", "-WithBatch"]);
    writeFileSync(join(project, ".local/sczq-batch.err.log"), "PoolTimeout: private-fixture-text");
    exit?.(false);
    const failure = await row();
    expect(failure?.issue).toContain("跑批获取数据库连接超时");
    expect(JSON.stringify(failure)).not.toContain("private-fixture-text");
    calls.pop();
    await ctrl.execute({ id, action: "start" });
    await expect(ctrl.execute({ id, action: "start" })).rejects.toMatchObject({ status: 409 });
    expect(await row()).toMatchObject({ state: "starting" });
    let instance = randomUUID();
    const save = () =>
      writeFileSync(
        state,
        "\uFEFF" +
          JSON.stringify({ instance, processes: [{ id: 1, created: 639328354256266900 }] }),
      );
    save();
    http200 = true;
    time += 180_001;
    expect(await row()).toMatchObject({ state: "failed", canRestart: true });
    expect((await row())?.issue).toContain("180 秒");
    ok = true;
    expect(await row()).toMatchObject({
      state: "running",
      canStop: true,
      canRestart: true,
      instance,
    });
    ok = false;
    expect(await row()).toMatchObject({ state: "failed", canRestart: true });
    await ctrl.execute({ id, action: "restart", instance, withBatch: false });
    expect(calls[1]?.slice(-2)).toEqual(["-Action", "Restart"]);
    await expect(ctrl.execute({ id, action: "stop", instance })).rejects.toMatchObject({
      status: 409,
    });
    const old = instance;
    instance = randomUUID();
    save();
    ok = true;
    expect(await row()).toMatchObject({ state: "running", withBatch: false });
    await expect(ctrl.execute({ id, action: "stop", instance: old })).rejects.toMatchObject({
      status: 409,
    });
    writeFileSync(state, "{");
    setTimeout(save, 60);
    expect(await row()).toMatchObject({ state: "running", instance });
    await ctrl.execute({ id, action: "stop", instance });
    expect(calls[2]?.slice(-2)).toEqual(["-Action", "Stop"]);
    writeFileSync(script, "# changed");
    expect(await row()).toMatchObject({ state: "missing", canStop: false });
    await expect(ctrl.execute({ id, action: "restart", instance })).rejects.toMatchObject({
      status: 409,
    });
    expect(calls.length).toBe(3);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
test("health accepts only local HTTP, requires HTTP 200, backend status ok and never follows redirects", async () => {
  for (const url of [
    "https://127.0.0.1:3001/",
    "http://example.org:3001",
    "http://127.0.0.1:3001/?key=test",
    "http://127.0.0.1:23602/api/services",
    "http://localhost:23601/api/services",
    "http://127.0.0.1:23600/api/services",
  ])
    expect(() => localUrl(url)).toThrow();
  expect(localUrl("http://localhost:3258/bizhub/home").port).toBe("3258");
  const base = mkdtempSync(join(tmpdir(), "rx-health-"));
  const server = createServer((req, res) => {
    if (req.url === "/redirect") {
      res.writeHead(302, { location: "/ok" });
      res.end();
      return;
    }
    if (req.url === "/down") {
      res.statusCode = 503;
      res.end("down");
      return;
    }
    res.end(JSON.stringify({ status: req.url === "/ok" ? "ok" : "fail" }));
  });
  try {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const address = server.address();
    if (!address || typeof address === "string") throw Error("test listener");
    const origin = "http://127.0.0.1:" + address.port;
    expect(() => localUrl(origin + "/api/services", address.port)).toThrow();
    expect(
      await probe({ id: "self", label: "self", url: origin + "/ok" }, address.port),
    ).toMatchObject({ ok: false, status: null });
    const check = (path: string, requireOk: boolean) =>
      probe({ id: "test", label: "health", url: origin + path, requireOk });
    expect(await check("/ok", true)).toMatchObject({ ok: true, status: 200 });
    expect(await check("/bad", true)).toMatchObject({ ok: false, status: 200 });
    expect(await check("/bad", false)).toMatchObject({ ok: true, status: 200 });
    expect(await check("/down", false)).toMatchObject({ ok: false, status: 503 });
    expect(await check("/redirect", false)).toMatchObject({ ok: false, status: 302 });
    const registry = catalog(base, base);
    writeFileSync(join(base, "projects.json"), "{}");
    const path = join(base, "projects", "test");
    mkdirSync(path, { recursive: true });
    const row = registry.add({
      name: "watch",
      path,
      project: "projects/test",
      kind: "health",
      url: origin + "/ok",
    });
    expect(row.port).toBe(address.port);
    const dev = devServices(base, async () => ({ busy: false }), undefined, registry);
    await expect(dev.start(row.id, () => true)).rejects.toMatchObject({ status: 400 });
    expect(await dev.status([row.id])).toEqual([]);
  } finally {
    server.close();
    rmSync(base, { recursive: true, force: true });
  }
});
