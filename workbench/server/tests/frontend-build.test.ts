import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sourceFingerprint } from "../../shared/runtime-version.ts";
import type { WorkbenchConfig } from "../src/config.ts";
import { buildFrontend, frontendBuildRoutes } from "../src/lib/frontend-build.ts";
import type { RequestContext } from "../src/router.ts";

function fixture() {
  const repo = mkdtempSync(join(tmpdir(), "rx-refresh-"));
  const root = join(repo, "workbench");
  const dist = join(root, "web/dist");
  mkdirSync(join(root, "web/src"), { recursive: true });
  mkdirSync(join(root, "shared"));
  mkdirSync(join(dist, "assets"), { recursive: true });
  for (const path of [
    "web/src/app.ts",
    "web/index.html",
    "web/vite.config.ts",
    "web/package.json",
    "package.json",
  ])
    writeFileSync(join(root, path), "test");
  const config: WorkbenchConfig = {
    root,
    repositoryRoot: repo,
    rulesRoot: join(repo, "docs"),
    host: "127.0.0.1",
    port: 23600,
    webDist: dist,
    desktopLaunch: { base: root, mode: "built" },
  };
  const source = () => {
    const hash = sourceFingerprint(root, repo, "frontend");
    if (!hash) throw Error("missing test source");
    return hash;
  };
  function output(out: string, name: string, hash = source()) {
    mkdirSync(join(out, "assets"), { recursive: true });
    writeFileSync(join(out, "assets", `${name}.js`), "void 0");
    writeFileSync(
      join(out, "index.html"),
      '<meta name="workbench-build" content="' +
        hash +
        '|2026-12-30T16:00:00.000Z"><script type="module" src="/assets/' +
        name +
        '.js"></script>',
    );
  }
  output(dist, "old", "a".repeat(64));
  return {
    config,
    source,
    output,
    dist,
    clean: () => rmSync(repo, { recursive: true, force: true }),
  };
}

test("前端构建先在隔离目录完成，再切换入口并保留旧资源；相同指纹不再构建", async () => {
  const f = fixture();
  try {
    const previous = readFileSync(join(f.dist, "index.html"), "utf8");
    const version = await buildFrontend(f.config, async (stage) => {
      f.output(stage, "new");
      expect(readFileSync(join(f.dist, "index.html"), "utf8")).toBe(previous);
    });
    expect(version.source).toBe(f.source());
    expect(readFileSync(join(f.dist, "index.html"), "utf8")).toContain("new.js");
    expect(existsSync(join(f.dist, "assets/old.js"))).toBe(true);
    expect(existsSync(join(f.dist, "assets/new.js"))).toBe(true);
    await buildFrontend(f.config, async () => {
      throw Error("should not run");
    });
  } finally {
    f.clean();
  }
});

test("构建失败、无效产物或中途源码变化不切换旧入口", async () => {
  const f = fixture();
  try {
    const old = readFileSync(join(f.dist, "index.html"), "utf8");
    for (const build of [
      async () => {
        throw Error("failed");
      },
      async (stage: string) => f.output(stage, "invalid", "b".repeat(64)),
      async (stage: string) => {
        f.output(stage, "changed");
        writeFileSync(join(f.config.root, "web/src/app.ts"), "changed");
      },
    ]) {
      await expect(buildFrontend(f.config, build)).rejects.toThrow();
      expect(readFileSync(join(f.dist, "index.html"), "utf8")).toBe(old);
    }
  } finally {
    f.clean();
  }
});

test("只有固定桌面构建模式、同源无参数请求可构建，重复请求拒绝", async () => {
  const f = fixture();
  try {
    let finish!: () => void;
    const wait = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const build = async (stage: string) => {
      await wait;
      f.output(stage, "new");
    };
    const signal = new AbortController().signal;
    expect(frontendBuildRoutes({ ...f.config, desktopLaunch: undefined }, signal, build)).toEqual(
      [],
    );
    expect(
      frontendBuildRoutes(
        { ...f.config, desktopLaunch: { base: f.config.root, mode: "live" } },
        signal,
        build,
      ),
    ).toEqual([]);
    const handler = frontendBuildRoutes(f.config, signal, build)[0]?.handler;
    if (!handler) throw Error("missing test route");
    const path = "/api/desktop/build-frontend";
    const req = {
      headers: {
        host: "127.0.0.1:23600",
        origin: "http://127.0.0.1:23600",
        "sec-fetch-site": "same-origin",
        "sec-fetch-dest": "empty",
        "x-ranxin-action": "build-frontend",
      },
      socket: { localPort: 23600 },
      url: path,
    } as unknown as IncomingMessage;
    const ctx: RequestContext = {
      req,
      url: new URL(path, "http://127.0.0.1:23600"),
      method: "POST",
      params: {},
      head: false,
    };
    const blocked = {
      ...ctx,
      req: { ...req, headers: { ...req.headers, origin: "null" } } as IncomingMessage,
    };
    await expect(Promise.resolve(handler(blocked))).rejects.toThrow("仅工作台");
    const withBody = {
      ...ctx,
      req: { ...req, headers: { ...req.headers, "content-length": "2" } } as IncomingMessage,
    };
    await expect(Promise.resolve(handler(withBody))).rejects.toThrow("不接受参数");
    const first = handler(ctx);
    await expect(Promise.resolve(handler(ctx))).rejects.toThrow("正在构建");
    finish();
    expect((await first).status).toBe(200);
  } finally {
    f.clean();
  }
});
