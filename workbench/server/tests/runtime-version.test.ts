import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RuntimeVersionReport } from "../../shared/runtime-version.ts";
import { parseBuildStamp, sourceFingerprint } from "../../shared/runtime-version.ts";
import { builtFrontend, runtimeVersionRoute } from "../src/lib/runtime-version.ts";
import type { RequestContext } from "../src/router.ts";

test("构建指纹只认含有效入口资源的部署产物，老 index 不猜测", () => {
  const temp = mkdtempSync(join(tmpdir(), "rx-runtime-"));
  try {
    const source = "a".repeat(64),
      builtAt = "2026-12-20T12:00:00.000Z";
    const stamp = source + "|" + builtAt;
    expect(parseBuildStamp(stamp)).toEqual({ source, builtAt });
    expect(parseBuildStamp(source + "|昨天")).toBeNull();
    writeFileSync(
      join(temp, "index.html"),
      '<script type="module" src="/assets/index-new.js"></script>',
    );
    expect(builtFrontend(temp)).toBeNull();
    writeFileSync(
      join(temp, "index.html"),
      '<meta name="workbench-build" content="' +
        stamp +
        '"><script type="module" crossorigin src="/assets/index-new.js"></script>',
    );
    expect(builtFrontend(temp)).toBeNull();
    mkdirSync(join(temp, "assets"));
    writeFileSync(join(temp, "assets", "index-new.js"), "void 0");
    expect(builtFrontend(temp)).toEqual({ source, builtAt });
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("源码快照独立于构建产物和本机配置，只按实际内容变化", () => {
  const temp = mkdtempSync(join(tmpdir(), "rx-runtime-source-"));
  try {
    const add = (path: string, text: string) => writeFileSync(join(temp, path), text);
    for (const dir of ["web/src", "shared", "web/dist"])
      mkdirSync(join(temp, dir), { recursive: true });
    for (const file of [
      "web/package.json",
      "package.json",
      "web/index.html",
      "web/vite.config.ts",
      "web/src/app.ts",
    ])
      add(file, "fixture");
    const before = sourceFingerprint(temp, temp, "frontend");
    expect(before).toMatch(/^[a-f0-9]{64}$/);
    add("web/dist/index.html", "built");
    add("web/src/.env", "not an input");
    expect(sourceFingerprint(temp, temp, "frontend")).toBe(before);
    add("web/src/app.ts", "changed");
    expect(sourceFingerprint(temp, temp, "frontend")).not.toBe(before);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("同一后端实例发现源码变化时，仍报告启动时的版本", async () => {
  const repo = mkdtempSync(join(tmpdir(), "rx-runtime-backend-"));
  const root = join(repo, "workbench");
  try {
    for (const dir of ["workbench/server/src", "workbench/shared", "scripts"])
      mkdirSync(join(repo, dir), { recursive: true });
    for (const file of [
      "workbench/package.json",
      "workbench/server/package.json",
      "workbench/server/src/service.ts",
      "scripts/check-results.mts",
      "scripts/engineering.mts",
      "scripts/layout.mjs",
      "scripts/projects.js",
      "scripts/task-baselines.ts",
      "scripts/task-queue-client.mts",
      "scripts/task-queue.mts",
      "scripts/task-store.mts",
      "scripts/workbench-record-store.mts",
    ])
      writeFileSync(join(repo, file), "baseline");
    const now = Date.parse("2026-12-20T12:00:00.000Z");
    const route = runtimeVersionRoute(
      {
        repositoryRoot: repo,
        root,
        rulesRoot: "",
        webDist: join(root, "web/dist"),
        host: "127.0.0.1",
        port: 23600,
      },
      false,
      () => now,
    );
    async function read(fresh = false): Promise<RuntimeVersionReport> {
      const result = await route.handler({
        url: new URL("http://127.0.0.1/api/runtime-version" + (fresh ? "?fresh=1" : "")),
      } as RequestContext);
      expect(result.headers["cache-control"]).toBe("no-store");
      return JSON.parse(String(result.body));
    }
    const initial = await read();
    expect(initial.backendRunning?.source).toBe(initial.backendSource);
    expect(initial.backendSource).toMatch(/^[a-f0-9]{64}$/);
    writeFileSync(join(root, "server/src/service.ts"), "changed");
    expect((await read()).backendSource).toEqual(initial.backendSource);
    const changed = await read(true);
    expect(changed.backendRunning).toEqual(initial.backendRunning);
    expect(changed.backendSource).not.toBe(initial.backendSource);
    expect(changed.frontendBuilt).toBeNull();
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
