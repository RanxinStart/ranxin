import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SkillSyncState } from "../../shared/local-skills.ts";
import { DESKTOP_PORT, DEV_API_PORT, DEV_UI_PORT } from "../../shared/ports.ts";
import { AppError } from "../src/error.ts";
import { sendResult } from "../src/http/response.ts";
import { localSkillRoutes } from "../src/modules/local-skills/mod.ts";
import { localSkillSyncRoutes, skillSyncHost } from "../src/modules/local-skills/sync.ts";
import {
  type OnlineRelease,
  parseCatalog,
  type SkillSyncClient,
} from "../src/modules/local-skills/sync-client.ts";
import { createRouter } from "../src/router.ts";

const cleanup: Array<() => void | Promise<void>> = [];
afterEach(async () => {
  for (const item of cleanup.splice(0).reverse()) await item();
});
const release = (name: string, version = "1.0.0", sha = "a"): OnlineRelease => ({
  name,
  version,
  sha256: sha.repeat(64),
});
const wait = async (check: () => Promise<SkillSyncState>) => {
  for (let i = 0; i < 100; i++) {
    const value = await check();
    if (value.status !== "running") return value;
    await Bun.sleep(20);
  }
  throw Error("同步未完成");
};

async function fixture(listenerPort?: number, browserPort = listenerPort) {
  const root = mkdtempSync(join(tmpdir(), "rx-sync-"));
  cleanup.push(() => rmSync(root, { recursive: true, force: true }));
  const library = join(root, "library", "ranxin-skill");
  mkdirSync(library, { recursive: true });
  const cache = join(root, "prepared");
  mkdirSync(cache);
  let releases = [release("online-demo"), release("local-only"), release("broken")];
  let listCalls = 0;
  let prepares = 0;
  const client: SkillSyncClient = {
    async list() {
      listCalls++;
      await Bun.sleep(30);
      return releases;
    },
    async prepare(item) {
      prepares++;
      if (item.name === "broken") throw Error("模拟下载失败");
      const directory = join(cache, item.name + "-" + item.version);
      mkdirSync(directory, { recursive: true });
      writeFileSync(
        join(directory, "SKILL.md"),
        `---\nname: ${item.name}\ndescription: 版本 ${item.version}\n---\nDO NOT EXECUTE`,
      );
      mkdirSync(join(directory, "scripts"), { recursive: true });
      writeFileSync(join(directory, "scripts", "helper.py"), "SAMPLE NOT EXECUTED");
      writeFileSync(join(directory, ".package.skill"), "not copied");
      return directory;
    },
  };
  const lifetime = new AbortController();
  const router = createRouter([
    ...localSkillRoutes(root),
    ...localSkillSyncRoutes(root, lifetime.signal, client, (port) =>
      listenerPort === undefined ? `127.0.0.1:${port}` : skillSyncHost(listenerPort),
    ),
  ]);
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const method = req.method ?? "GET";
      const match = router.match(method, url.pathname);
      if (!match) {
        res.writeHead(404).end();
        return;
      }
      sendResult(
        req,
        res,
        await match.handler({ req, url, method, params: match.params, head: false }),
      );
    } catch (error) {
      res
        .writeHead(error instanceof AppError ? error.status : 500, {
          "content-type": "application/json",
        })
        .end("{}");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanup.push(
    () =>
      new Promise<void>((resolve) => {
        lifetime.abort();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw Error("端口不可用");
  const origin = `http://127.0.0.1:${address.port}`;
  const browserOrigin = browserPort === undefined ? origin : `http://127.0.0.1:${browserPort}`;
  const url = origin + "/api/local-skills/sync";
  const headers = {
    "x-ranxin-action": "skill-sync",
    "sec-fetch-site": "same-origin",
    "sec-fetch-dest": "empty",
    ...(browserPort === undefined ? {} : { host: new URL(browserOrigin).host }),
  };
  const post = (body = "{}", extra = {}) =>
    fetch(url, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json", origin: browserOrigin, ...extra },
      body,
    });
  const status = async () => (await (await fetch(url, { headers })).json()) as SkillSyncState;
  return {
    root,
    library,
    cache,
    client,
    post,
    status,
    origin,
    url,
    headers,
    setReleases: (v: OnlineRelease[]) => {
      releases = v;
    },
    counts: () => ({ listCalls, prepares }),
  };
}

test("同步当前发布版、重复请求单飞，保留原本的本地技能并显示部分失败", async () => {
  const f = await fixture();
  const local = join(f.library, "local-only");
  mkdirSync(local);
  writeFileSync(join(local, "SKILL.md"), "LOCAL PRIVATE");
  expect((await f.post()).status).toBe(202);
  expect((await f.post()).status).toBe(202);
  const s = await wait(f.status);
  expect(s).toMatchObject({
    status: "complete",
    total: 3,
    processed: 3,
    copied: 1,
    skipped: 1,
    failed: 1,
  });
  expect(f.counts()).toEqual({ listCalls: 1, prepares: 2 });
  expect(readFileSync(join(local, "SKILL.md"), "utf8")).toBe("LOCAL PRIVATE");
  expect(readFileSync(join(f.library, "online-demo", "scripts", "helper.py"), "utf8")).toBe(
    "SAMPLE NOT EXECUTED",
  );
  expect(readdirSync(join(f.library, "online-demo"))).not.toContain(".package.skill");
  const rows = (await (await fetch(f.origin + "/api/local-skills")).json()) as {
    folder: string;
    onlineVersion?: string;
  }[];
  expect(rows.find((item) => item.folder === "online-demo")?.onlineVersion).toBe("1.0.0");
  f.setReleases([release("online-demo")]);
  await f.post();
  expect(await wait(f.status)).toMatchObject({ unchanged: 1, copied: 0, failed: 0 });
  expect(f.counts().prepares).toBe(2);
  expect(readFileSync(join(local, "SKILL.md"), "utf8")).toBe("LOCAL PRIVATE");
});

test("仅更新未修改的同步技能，保留旧版本和本地配置/修改", async () => {
  const f = await fixture();
  f.setReleases([release("online-demo")]);
  await f.post();
  await wait(f.status);
  f.setReleases([release("online-demo", "2.0.0", "b")]);
  await f.post();
  expect(await wait(f.status)).toMatchObject({ updated: 1 });
  expect(readFileSync(join(f.library, "online-demo", "SKILL.md"), "utf8")).toContain("2.0.0");
  const backup = readdirSync(f.library).find((name) => name.startsWith(".sync-backup-"));
  expect(backup).toBeDefined();
  if (!backup) throw Error("missing backup");
  expect(readFileSync(join(f.library, backup, "online-demo", "SKILL.md"), "utf8")).toContain(
    "1.0.0",
  );
  const rows = (await (await fetch(f.origin + "/api/local-skills")).json()) as unknown[];
  expect(rows).toHaveLength(1);
  mkdirSync(join(f.library, "online-demo", "config"));
  writeFileSync(join(f.library, "online-demo", "config", "config.json"), '{"local":true}');
  f.setReleases([release("online-demo", "3.0.0", "c")]);
  await f.post();
  expect(await wait(f.status)).toMatchObject({ skipped: 1, updated: 0 });
  expect(readFileSync(join(f.library, "online-demo", "config", "config.json"), "utf8")).toBe(
    '{"local":true}',
  );
  expect(readFileSync(join(f.library, "online-demo", "SKILL.md"), "utf8")).toContain("2.0.0");
});

test("使用线上标签，元数据变更不下载技能或改变本地内容", async () => {
  const f = await fixture();
  const getRows = async () =>
    (await (await fetch(f.origin + "/api/local-skills")).json()) as {
      folder: string;
      onlineVersion?: string;
      onlineTags?: string[];
    }[];
  const base = release("online-demo");
  f.setReleases([base]);
  await f.post();
  expect(await wait(f.status)).toMatchObject({ copied: 1 });
  const file = join(f.library, "online-demo", "SKILL.md");
  const body = readFileSync(file, "utf8");
  expect((await getRows())[0]?.onlineTags).toBeUndefined();

  f.setReleases([{ ...base, tags: ["testing", "design"] }]);
  await f.post();
  expect(await wait(f.status)).toMatchObject({ updated: 1 });
  expect((await getRows())[0]).toMatchObject({
    onlineVersion: "1.0.0",
    onlineTags: ["testing", "design"],
  });
  expect(readFileSync(file, "utf8")).toBe(body);
  expect(f.counts().prepares).toBe(1);
  expect(readdirSync(f.library)).toEqual(["online-demo"]);

  f.setReleases([base]);
  await f.post();
  expect(await wait(f.status)).toMatchObject({ unchanged: 1 });
  expect((await getRows())[0]?.onlineTags).toEqual(["testing", "design"]);

  f.setReleases([{ ...base, tags: [] }]);
  await f.post();
  expect(await wait(f.status)).toMatchObject({ updated: 1 });
  expect((await getRows())[0]?.onlineTags).toBeUndefined();
  expect(readFileSync(file, "utf8")).toBe(body);
  expect(f.counts().prepares).toBe(1);
});

test("线上目录标签只接收 ID，原样容纳新标签，不补造标签", () => {
  const published = { ...release("valid"), active: true };
  expect(
    parseCatalog({ skills: [{ ...published, tags: ["design", "future-id", "design"] }] }),
  ).toEqual([{ ...release("valid"), tags: ["design", "future-id"] }]);
  expect(parseCatalog({ skills: [{ ...published, tags: ["this has spaces"] }] })).toEqual([
    release("valid"),
  ]);
  expect(parseCatalog({ skills: [{ ...published, tags: [] }] })).toEqual([
    { ...release("valid"), tags: [] },
  ]);
});

test("老线上接口换版但不返回标签时保留已知标签，明确的空数组才清除", async () => {
  const f = await fixture();
  const getRows = async () =>
    (await (await fetch(f.origin + "/api/local-skills")).json()) as {
      onlineVersion?: string;
      onlineTags?: string[];
    }[];
  f.setReleases([{ ...release("online-demo"), tags: ["design", "testing"] }]);
  await f.post();
  expect(await wait(f.status)).toMatchObject({ copied: 1 });
  f.setReleases([release("online-demo", "1.1.0", "b")]);
  await f.post();
  expect(await wait(f.status)).toMatchObject({ updated: 1 });
  expect((await getRows())[0]).toMatchObject({
    onlineVersion: "1.1.0",
    onlineTags: ["design", "testing"],
  });
  f.setReleases([{ ...release("online-demo", "1.2.0", "c"), tags: [] }]);
  await f.post();
  expect(await wait(f.status)).toMatchObject({ updated: 1 });
  const row = (await getRows())[0];
  expect(row.onlineVersion).toBe("1.2.0");
  expect(row.onlineTags).toBeUndefined();
  expect(f.counts().prepares).toBe(3);
});

test("人工修改后，即使同一发布版新增线上标签也不改任何本地内容", async () => {
  const f = await fixture();
  const base = release("online-demo");
  f.setReleases([{ ...base, tags: ["testing"] }]);
  await f.post();
  expect(await wait(f.status)).toMatchObject({ copied: 1 });
  const directory = join(f.library, "online-demo");
  const manifest = join(directory, ".ranxin-sync.json");
  const original = readFileSync(manifest, "utf8");
  const skill = join(directory, "SKILL.md");
  writeFileSync(skill, "LOCAL FIXTURE EDIT");
  f.setReleases([{ ...base, tags: ["design"] }]);
  await f.post();
  expect(await wait(f.status)).toMatchObject({ skipped: 1, updated: 0 });
  expect(readFileSync(manifest, "utf8")).toBe(original);
  expect(readFileSync(skill, "utf8")).toBe("LOCAL FIXTURE EDIT");
  expect(f.counts().prepares).toBe(1);
});

test("仅支持日常端口同源和固定开发代理，不接受旧端口或跨源写入", async () => {
  const desktop = await fixture(DESKTOP_PORT);
  expect((await desktop.post()).status).toBe(202);
  expect((await wait(desktop.status)).status).toBe("complete");
  const dev = await fixture(DEV_API_PORT, DEV_UI_PORT);
  expect((await dev.post()).status).toBe(202);
  expect((await wait(dev.status)).status).toBe("complete");
  expect(
    (
      await dev.post("{}", {
        host: `127.0.0.1:${DEV_API_PORT}`,
        origin: `http://127.0.0.1:${DEV_API_PORT}`,
      })
    ).status,
  ).toBe(403);
  expect((await dev.post("{}", { origin: "https://outside.example" })).status).toBe(403);
  expect((await dev.post("{}", { "sec-fetch-site": "cross-site" })).status).toBe(403);
  expect((await dev.post("{}", { origin: "http://127.0.0.1:4311" })).status).toBe(403);
  expect(dev.counts().listCalls).toBe(1);
  const legacy = await fixture(4320, 4311);
  expect((await legacy.post()).status).toBe(403);
  expect(legacy.counts().listCalls).toBe(0);
  const unregistered = await fixture(23611, 23611);
  expect((await unregistered.post()).status).toBe(403);
  expect(unregistered.counts().listCalls).toBe(0);
});

test("同步接口拒绝跨源、任意地址和无标记请求；目录清单拒绝异常版本", async () => {
  const f = await fixture();
  expect((await f.post("{}", { origin: "https://outside.example" })).status).toBe(403);
  expect((await f.post('{"url":"https://outside.example"}')).status).toBe(400);
  expect((await fetch(f.url, { method: "POST", body: "{}" })).status).toBe(403);
  expect(f.counts().listCalls).toBe(0);
  expect(() => parseCatalog({ skills: [{ ...release("../x"), active: true }] })).toThrow();
  expect(() => parseCatalog({ skills: [{ ...release("valid"), active: false }] })).toThrow();
  expect(() => parseCatalog({ skills: [{ ...release("valid", "v1"), active: true }] })).toThrow();
  expect(() =>
    parseCatalog({
      skills: [
        { ...release("valid"), active: true },
        { ...release("valid"), active: true },
      ],
    }),
  ).toThrow();
  expect(parseCatalog({ skills: [{ ...release("valid"), active: true }] })).toEqual([
    release("valid"),
  ]);
});
