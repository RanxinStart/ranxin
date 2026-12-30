import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/config.ts";
import { AppError } from "../src/error.ts";
import { jsonResult, sendResult } from "../src/http/response.ts";
import { downloadRoutes } from "../src/modules/files/downloads.ts";
import { createRouter } from "../src/router.ts";

test("trusted downloads preserve bytes, never overwrite, validate types and restrict reveal", async () => {
  const root = await mkdtemp(join(tmpdir(), "rx-download-test-"));
  const folder = join(root, "downloads");
  await mkdir(folder);
  const project = join(root, "projects", "sample");
  await mkdir(join(project, "images"), { recursive: true });
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=",
    "base64",
  );
  await writeFile(join(project, "images", "样图.png"), png);
  const stamp = "2026-12-30T00:00:00Z";
  await writeFile(
    join(project, "manifest.json"),
    JSON.stringify({
      schemaVersion: 1,
      id: "sample",
      title: "test",
      status: "draft",
      createdAt: stamp,
      updatedAt: stamp,
      artifacts: [
        {
          id: "a-1",
          path: "images/样图.png",
          title: "test",
          note: "",
          status: "draft",
          storage: "saved",
          updatedAt: stamp,
        },
      ],
      events: [],
    }),
  );
  const seen: string[] = [];
  const config = loadConfig({ WORKBENCH_ROOT: root, WORKBENCH_PORT: "0" });
  const router = createRouter(
    downloadRoutes(
      config,
      async (path) => {
        seen.push(path);
      },
      async () => folder,
    ),
  );
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const match = router.match(req.method || "", url.pathname);
    try {
      if (!match) throw new AppError(404, "missing");
      sendResult(
        req,
        res,
        await match.handler({
          req,
          url,
          method: req.method || "",
          params: match.params,
          head: false,
        }),
      );
    } catch (error) {
      const e = error instanceof AppError ? error : new AppError(500, String(error));
      sendResult(req, res, jsonResult({ error: e.message }, e.status));
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("missing listener");
  const base = "http://127.0.0.1:" + addr.port;
  const headers = {
    origin: base,
    "sec-fetch-site": "same-origin",
    "x-ranxin-action": "download-local",
    "content-type": "application/octet-stream",
  };
  const upload = (name: string, data: Buffer | string, overrides: Record<string, string> = {}) =>
    fetch(base + "/api/downloads/file?" + new URLSearchParams({ name }), {
      method: "POST",
      headers: { ...headers, ...overrides },
      body: data,
    });
  try {
    const first = await upload("图像.png", png);
    expect(first.status).toBe(200);
    const saved = await first.json();
    expect(await readFile(saved.path)).toEqual(png);
    const duplicates = await Promise.all([upload("图像.png", png), upload("图像.png", png)]);
    const names = await Promise.all(duplicates.map(async (r) => (await r.json()).filename));
    expect(new Set(names)).toEqual(new Set(["图像 (1).png", "图像 (2).png"]));
    expect(await readFile(saved.path)).toEqual(png);
    expect((await upload("../escape.png", png)).status).toBe(400);
    expect((await upload("payload.exe", png)).status).toBe(415);
    expect((await upload("payload.png", "<html>")).status).toBe(415);
    expect((await upload("allow.svg", "<svg/>")).status).toBe(415);
    expect((await upload("results.json", "not-json")).status).toBe(415);
    expect((await upload("results.csv", "中文,标签", { origin: "null" })).status).toBe(403);
    expect((await upload("results.csv", "中文,标签", { "x-ranxin-action": "wrong" })).status).toBe(
      403,
    );
    expect(
      (await upload("results.csv", "中文,标签", { "sec-fetch-site": "same-site" })).status,
    ).toBe(403);
    expect((await upload("results.csv", "中文,标签")).status).toBe(200);
    const registered = await fetch(base + "/api/downloads/artifact?project=sample&id=a-1", {
      method: "POST",
      headers,
    });
    expect(registered.status).toBe(200);
    const record = await registered.json();
    expect(record.filename).toBe("样图.png");
    expect(await readFile(record.path)).toEqual(png);
    const reveal = await fetch(
      base + "/api/downloads/reveal?token=" + encodeURIComponent(saved.token),
      { method: "POST", headers },
    );
    expect(reveal.status).toBe(200);
    expect(seen).toEqual([saved.path]);
    expect(
      (
        await fetch(base + "/api/downloads/reveal?token=" + encodeURIComponent(folder), {
          method: "POST",
          headers,
        })
      ).status,
    ).toBe(404);
    expect((await readdir(folder)).some((entry) => entry.startsWith(".ranxin-download-"))).toBe(
      false,
    );
  } finally {
    server.closeAllConnections();
    server.close();
    await rm(root, { recursive: true, force: true });
  }
}, 20000);
