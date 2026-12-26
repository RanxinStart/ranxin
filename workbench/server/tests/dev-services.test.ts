import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { devServices } from "../src/modules/jobs/dev.ts";

const tools = "apps/ranxin-tools";
test("preview never takes over a listener, follows a caller-selected port or trusts imported projects", async () => {
  const service = devServices("unused", async () => ({ busy: true }));
  expect(await service.status([tools, "projects/new"])).toEqual([
    { dir: tools, port: 23611, busy: true, state: "occupied" },
  ]);
  await expect(service.start(tools, () => true)).rejects.toMatchObject({ status: 409 });
  expect(() => service.stop(tools)).toThrow("本次工作台");
  await expect(service.start("projects/new", () => true)).rejects.toMatchObject({ status: 400 });
  await expect(service.start(tools, () => false)).rejects.toMatchObject({ status: 400 });
  const previews = await service.status(
    [
      tools,
      "apps/ranxin-view",
      "apps/ranxin-control",
      "apps/ranxin-agent-memory",
      "apps/ranxin-skill",
      "infra/ranxin-data",
    ],
    true,
  );
  expect(previews.map(({ port }) => port)).toEqual([23611, 23612, 23613, 23614, 23615, 23616]);
});

test("a saved manual service cannot claim a newly reserved Workbench port", async () => {
  const service = devServices("unused", async () => ({ busy: false }), undefined, {
    read: () => [
      { id: "legacy", port: 23611, kind: "vite", project: "", entry: "", name: "", path: "" },
    ],
    check: () => {
      throw Error("must not inspect or start the legacy service");
    },
  });
  await expect(service.start("legacy", () => true)).rejects.toMatchObject({ status: 409 });
  expect(service.active()).toEqual([]);
});

test("preview API requires loopback same origin, an exact request and a trusted Vite installation", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-preview-"));
  const server = createWorkbenchServer({ ...loadConfig(), repositoryRoot: root });
  try {
    const web = join(root, tools, "web");
    mkdirSync(web, { recursive: true });
    writeFileSync(join(root, "projects.json"), JSON.stringify({ [tools]: [1, "tools"] }));
    writeFileSync(
      join(web, "package.json"),
      JSON.stringify({ scripts: { dev: "vite --host 0.0.0.0" }, devDependencies: { vite: "*" } }),
    );
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("listen");
    const origin = "http://127.0.0.1:" + addr.port;
    const start = { dir: tools, action: "dev:start" };
    const post = (body: unknown, from = origin) =>
      fetch(origin + "/api/jobs", {
        method: "POST",
        headers: { origin: from, "x-ranxin-action": "run", "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    expect((await post(start, "https://example.org")).status).toBe(403);
    expect((await post({ ...start, port: 7000 })).status).toBe(400);
    expect((await post({ ...start, dir: "../other" })).status).toBe(400);
    expect((await post({ ...start, dir: "projects/import" })).status).toBe(400);
    expect((await post(start)).status).toBe(409);
    expect((await post({ dir: tools, action: "dev:stop" })).status).toBe(409);
  } finally {
    server.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("only a managed child receives graceful close, even after the project is archived", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-preview-child-"));
  const signal = new AbortController();
  const manager = devServices(root, async () => ({ busy: false }), signal.signal);
  const other = devServices(root, async () => ({ busy: false }));
  const web = join(root, tools, "web"),
    vitePkg = join(web, "node_modules/vite"),
    node = join(vitePkg, "dist/node");
  try {
    mkdirSync(node, { recursive: true });
    writeFileSync(join(vitePkg, "package.json"), JSON.stringify({ main: "./dist/node/index.js" }));
    writeFileSync(
      join(web, "package.json"),
      JSON.stringify({ scripts: { dev: "vite" }, devDependencies: { vite: "*" } }),
    );
    writeFileSync(join(web, "vite.config.ts"), "");
    // Simulate Vite without opening a fixed port or executing any imported project.
    writeFileSync(
      join(node, "index.js"),
      `
    exports.createServer=async config=>{
      if(config.envFile!==false || config.server.host!=="127.0.0.1" || config.server.port!==23611 || !config.server.strictPort)throw Error("unexpected");
      config.server.proxy={"test":{}};
      config.plugins[0].configResolved(config);
      return {config,listen:async()=>{},httpServer:{address:()=>({address:config.server.host,port:config.server.port})},
        close:async()=>require("node:fs").writeFileSync("closed.marker","ok")};
    };`,
    );
    await manager.start(tools, () => true);
    await expect(manager.start(tools, () => true)).rejects.toMatchObject({ status: 409 });
    const state = async () => (await manager.status([]))[0]?.state;
    for (let i = 0; i < 100 && (await state()) === "starting"; i++) await Bun.sleep(30);
    expect(await state()).toBe("running");
    expect(() => other.stop(tools)).toThrow("本次工作台");
    signal.abort();
    for (let i = 0; i < 100 && (await state()); i++) await Bun.sleep(30);
    expect(await state()).toBeUndefined();
    expect(await Bun.file(join(web, "closed.marker")).text()).toBe("ok");
  } finally {
    signal.abort();
    rmSync(root, { recursive: true, force: true });
  }
}, 10000);

test("workspace previews resolve catalog-linked and root-hoisted Vite", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-workspace-vite-"));
  const signal = new AbortController();
  const view = "apps/ranxin-view";
  const manager = devServices(root, async () => ({ busy: false }), signal.signal);
  const viteManifest = { main: "./dist/node/index.js" };
  const viteCode = `
exports.createServer=async config=>{
  config.plugins[0].configResolved(config);
  return {config,listen:async()=>{},httpServer:{address:()=>({address:config.server.host,port:config.server.port})},
    close:async()=>require("node:fs").writeFileSync(process.cwd()+"/resolved.marker","ok")};
};`;
  try {
    const storeVite = join(root, "node_modules/.bun/vite@8.4.5/node_modules/vite");
    mkdirSync(join(storeVite, "dist/node"), { recursive: true });
    writeFileSync(join(storeVite, "package.json"), JSON.stringify(viteManifest));
    writeFileSync(join(storeVite, "dist/node/index.js"), viteCode);

    const toolsWeb = join(root, tools, "web");
    mkdirSync(join(toolsWeb, "node_modules"), { recursive: true });
    symlinkSync(
      storeVite,
      join(toolsWeb, "node_modules/vite"),
      process.platform === "win32" ? "junction" : "dir",
    );

    const hoistedVite = join(root, "node_modules/vite");
    mkdirSync(join(hoistedVite, "dist/node"), { recursive: true });
    writeFileSync(join(hoistedVite, "package.json"), JSON.stringify(viteManifest));
    writeFileSync(join(hoistedVite, "dist/node/index.js"), viteCode);

    for (const dir of [tools, view]) {
      const web = join(root, dir, "web");
      mkdirSync(web, { recursive: true });
      writeFileSync(
        join(web, "package.json"),
        JSON.stringify({ scripts: { dev: "vite" }, devDependencies: { vite: "catalog:" } }),
      );
      writeFileSync(join(web, "vite.config.ts"), "");
    }

    const states = (await manager.status([tools, view])).map(({ state }) => state);
    expect(states).toEqual(["idle", "idle"]);

    await manager.start(tools, () => true);
    const toolsState = async () =>
      (await manager.status([])).find((item) => item.dir === tools)?.state;
    for (let i = 0; i < 100 && (await toolsState()) !== "running"; i++) await Bun.sleep(30);
    expect(await toolsState()).toBe("running");
    manager.stop(tools);
    for (let i = 0; i < 100 && (await toolsState()); i++) await Bun.sleep(30);
    expect(await Bun.file(join(toolsWeb, "resolved.marker")).text()).toBe("ok");
  } finally {
    signal.abort();
    rmSync(root, { recursive: true, force: true });
  }
}, 10000);
