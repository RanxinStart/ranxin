import { afterEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DEV_API_PORT, DEV_UI_ORIGIN, DEV_UI_PORT } from "../../shared/ports.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { type Artifact, hash, type Manifest } from "../src/lib/manifest.ts";

const cleanups: Array<() => void | Promise<void>> = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    await cleanup();
  }
});

function workspace(): { root: string; dir: string } {
  const root = mkdtempSync(join(tmpdir(), "ranxin-api-"));
  cleanups.push(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "projects", "home");
  for (const folder of ["images", "html", "attachments"]) {
    mkdirSync(join(dir, folder), { recursive: true });
  }
  return { root, dir };
}

function saved(dir: string, path: string, content = path): Artifact {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
  return {
    id: `a-${randomUUID()}`,
    path,
    title: path,
    note: "",
    status: "draft",
    storage: "saved",
    updatedAt: new Date().toISOString(),
    sha256: hash(content),
    bytes: Buffer.byteLength(content),
  };
}

function pending(path: string): Artifact {
  return {
    id: `a-${randomUUID()}`,
    path,
    title: path,
    note: "",
    status: "draft",
    storage: "pending",
    updatedAt: new Date().toISOString(),
  };
}

function writeManifest(dir: string, artifacts: Artifact[], title = "首页"): void {
  const now = new Date().toISOString();
  const manifest: Manifest = {
    schemaVersion: 1,
    id: "home",
    title,
    status: "draft",
    createdAt: now,
    updatedAt: now,
    artifacts,
    events: [],
  };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
}

async function serve(
  root: string,
  webDist = join(root, "missing-dist"),
  reveal?: (file: string, directory?: boolean) => Promise<void>,
): Promise<string> {
  const repositoryRoot = resolve(import.meta.dir, "../../../");
  const server = createWorkbenchServer(
    {
      root,
      repositoryRoot,
      rulesRoot: join(repositoryRoot, "docs/rules"),
      host: "127.0.0.1",
      port: 0,
      webDist,
    },
    reveal,
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("测试服务器未绑定端口");
  return `http://127.0.0.1:${address.port}`;
}

function postSnapshot(base: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(`${base}/api/projects/home/snapshots`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: base,
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

test("project version groups override filename grouping and default new assets to draft", async () => {
  const { root, dir } = workspace();
  const draft = saved(dir, "images/old-v9.png");
  const review = saved(dir, "images/new-v1.png");
  const fresh = saved(dir, "images/unassigned-v4.png");
  writeManifest(dir, [draft, review, fresh]);
  writeFileSync(
    join(dir, "version-groups.json"),
    JSON.stringify({
      defaultVersion: "v0.1",
      labels: { "v0.1": "v0.1 · 草稿", "v2.1": "v2.1 · 二审" },
      assignments: { [draft.id]: "v0.1", [review.id]: "v2.1" },
    }),
  );
  const base = await serve(root);
  const payload = (await (await fetch(`${base}/api/projects/home`)).json()) as {
    project: {
      versions: Array<{ key: string; label: string; count: number }>;
      artifacts: Array<{ id: string; versionKey: string }>;
    };
  };
  const detail = payload.project;
  expect(detail.versions.map(({ key, label, count }) => ({ key, label, count }))).toEqual([
    { key: "v0.1", label: "v0.1 · 草稿", count: 2 },
    { key: "v2.1", label: "v2.1 · 二审", count: 1 },
  ]);
  expect(detail.artifacts.find((item) => item.id === fresh.id)?.versionKey).toBe("v0.1");
  const summaries = await (await fetch(`${base}/api/projects`)).json();
  expect(JSON.stringify(summaries)).toContain("v2.1 · 二审");
});

test("discarded resources appear together and return to their assigned version when restored", async () => {
  const { root, dir } = workspace();
  const discarded = saved(dir, "images/choice-v3.png", "image-data");
  const pendingDiscard = pending("images/pending-v2.png");
  const kept = saved(dir, "images/kept-v1.png");
  discarded.status = "discarded";
  pendingDiscard.status = "discarded";
  writeManifest(dir, [discarded, pendingDiscard, kept]);
  writeFileSync(
    join(dir, "version-groups.json"),
    JSON.stringify({
      defaultVersion: "v0.1",
      labels: { "v0.1": "草稿", "v2.1": "二审" },
      assignments: { [discarded.id]: "v2.1" },
    }),
  );
  const base = await serve(root);
  const read = async () =>
    (await (await fetch(`${base}/api/projects/home`)).json()).project as {
      versions: Array<{ key: string; label: string; count: number }>;
      artifacts: Array<{ id: string; versionKey: string; fileUrl: string | null }>;
    };
  const detail = await read();
  expect(detail.versions.find((version) => version.key === "v0.0")).toMatchObject({
    label: "v0.0 · 废稿",
    count: 2,
  });
  expect(detail.artifacts.find((item) => item.id === discarded.id)?.versionKey).toBe("v0.0");
  expect(detail.artifacts.find((item) => item.id === pendingDiscard.id)?.fileUrl).toBeNull();
  const url = detail.artifacts.find((item) => item.id === discarded.id)?.fileUrl;
  expect(url).toBeTruthy();
  expect(await (await fetch(`${base}${url}`)).text()).toBe("image-data");
  discarded.status = "draft";
  writeManifest(dir, [discarded, pendingDiscard, kept]);
  expect((await read()).artifacts.find((item) => item.id === discarded.id)?.versionKey).toBe(
    "v2.1",
  );
});

describe("local binding", () => {
  test("rejects non-loopback host configuration", () => {
    expect(loadConfig({}).host).toBe("127.0.0.1");
    expect(loadConfig({}).port).toBe(DEV_API_PORT);
    expect(loadConfig({ WORKBENCH_PORT: "0" }).port).toBe(0);
    expect(loadConfig({ WORKBENCH_PORT: "24000" }).port).toBe(24000);
    for (const port of ["", "4311", "4320", "4531", String(DEV_UI_PORT), "23611", "24001"]) {
      expect(() => loadConfig({ WORKBENCH_PORT: port })).toThrow("WORKBENCH_PORT");
    }
    expect(() => loadConfig({ WORKBENCH_HOST: "0.0.0.0" })).toThrow("127.0.0.1");
  });
});

describe("project api", () => {
  test("lists version groups and saved resources", async () => {
    const { root, dir } = workspace();
    writeManifest(dir, [
      saved(dir, "html/v1/index.html"),
      saved(dir, "html/v2/index.html"),
      saved(dir, "images/cover-v1.png", "png"),
      pending("images/wait.png"),
    ]);
    const base = await serve(root);

    const response = await fetch(`${base}/api/projects`);
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      projects: Array<{
        id: string;
        title: string;
        artifactCount: number;
        savedCount: number;
        pendingCount: number;
        versionCount: number;
        snapshotCount: number;
        versions: Array<{ key: string; count: number }>;
        cover: { path: string } | null;
      }>;
    };
    expect(payload.projects).toHaveLength(1);
    const project = payload.projects[0];
    expect(project?.id).toBe("home");
    expect(project?.title).toBe("首页");
    expect(project?.artifactCount).toBe(4);
    expect(project?.savedCount).toBe(3);
    expect(project?.pendingCount).toBe(1);
    expect(project?.versionCount).toBe(3);
    expect(project?.snapshotCount).toBe(0);
    expect(project?.versions.map((version) => version.key)).toEqual(["v1", "v2", "base"]);
    expect(project?.versions.map((version) => version.count)).toEqual([2, 1, 1]);
    expect(project?.cover?.path).toBe("images/cover-v1.png");
  });

  test("returns brief, artifact views and snapshots without exposing pending files", async () => {
    const { root, dir } = workspace();
    writeFileSync(join(dir, "brief.md"), "## 方向\n保留纸感\n");
    writeManifest(dir, [saved(dir, "html/v1/index.html"), pending("images/wait.png")]);
    const base = await serve(root);

    const response = await fetch(`${base}/api/projects/home`);
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      project: {
        id: string;
        brief: { content: string; sha256: string; bytes: number };
        artifacts: Array<{
          path: string;
          kind: string;
          versionKey: string;
          versionConflict: boolean;
          fileUrl: string | null;
          previewUrl: string | null;
        }>;
        snapshots: unknown[];
      };
    };
    expect(payload.project.brief.content).toBe("## 方向\n保留纸感\n");
    expect(payload.project.brief.sha256).toBe(hash("## 方向\n保留纸感\n"));
    const [html, wait] = payload.project.artifacts;
    expect(html?.kind).toBe("html");
    expect(html?.versionKey).toBe("v1");
    expect(html?.fileUrl).toBe("/files/projects/home/html/v1/index.html");
    expect(html?.previewUrl).toBeNull();
    expect(wait?.fileUrl).toBeNull();
    expect(payload.project.snapshots).toEqual([]);
  });

  test("rejects unknown projects and invalid ids", async () => {
    const { root } = workspace();
    const base = await serve(root);
    expect((await fetch(`${base}/api/projects/missing`)).status).toBe(404);
    expect((await fetch(`${base}/api/projects/bad_id`)).status).toBe(400);
    expect((await fetch(`${base}/api/unknown`)).status).toBe(404);
  });

  test("serves only the current rule version as read-only data", async () => {
    const { root } = workspace();
    const base = await serve(root);
    const catalogResponse = await fetch(`${base}/api/rules`);
    expect(catalogResponse.status).toBe(200);
    const catalog = (await catalogResponse.json()) as {
      categories: Array<{ id: string }>;
      documents: Array<{ id: string; version: string; versions: Array<{ version: string }> }>;
    };
    expect(catalog.categories.length).toBeGreaterThan(0);
    const architecture = catalog.documents.find((document) => document.id === "architecture");
    expect(architecture?.version).toBeTruthy();

    const currentResponse = await fetch(`${base}/api/rules/architecture`);
    expect(currentResponse.status).toBe(200);
    const current = (await currentResponse.json()) as {
      document: { version: string };
      sourceText: string;
      visual: { sections: Array<{ id: string }> };
    };
    expect(current.document.version).toBe(architecture?.version);
    expect(current.sourceText).toContain("架构");
    expect(current.visual.sections).not.toHaveLength(0);

    expect(architecture?.versions).toHaveLength(1);
    const currentVersionUrl = `${base}/api/rules/architecture?version=${encodeURIComponent(current.document.version)}`;
    expect((await fetch(currentVersionUrl)).status).toBe(200);
    expect((await fetch(`${base}/api/rules/architecture?version=0.0`)).status).toBe(404);

    expect((await fetch(`${base}/api/rules/unknown-rule`)).status).toBe(404);
    expect(
      (
        await fetch(`${base}/api/rules/architecture`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        })
      ).status,
    ).toBe(404);
  });
});

describe("file api", () => {
  test("serves SVG images in a restrictive sandbox and registered JSON as original text", async () => {
    const { root, dir } = workspace();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>Hello</text></svg>';
    const json = '{ "id": 9007199254740993 }\n';
    writeManifest(dir, [
      saved(dir, "images/图案.SVG", svg),
      saved(dir, "attachments/data.json", json),
      pending("attachments/wait.json"),
    ]);
    const base = await serve(root);
    const detail = (await (await fetch(`${base}/api/projects/home`)).json()) as {
      project: {
        artifacts: Array<{ kind: string; previewUrl: string | null; fileUrl: string | null }>;
      };
    };
    expect(detail.project.artifacts.map(({ kind }) => kind)).toEqual(["svg", "json", "json"]);
    expect(detail.project.artifacts[0]?.previewUrl).toContain("%E5%9B%BE%E6%A1%88.SVG");
    expect(detail.project.artifacts[2]?.fileUrl).toBeNull();

    const vector = await fetch(`${base}/files/projects/home/images/%E5%9B%BE%E6%A1%88.SVG`);
    expect(vector.status).toBe(200);
    expect(vector.headers.get("content-type")).toBe("image/svg+xml");
    expect(vector.headers.get("content-disposition")).toBe("inline");
    expect(vector.headers.get("content-security-policy")).toBe(
      "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
    );
    expect(await vector.text()).toBe(svg);

    const data = await fetch(`${base}/files/projects/home/attachments/data.json`);
    expect(data.status).toBe(200);
    expect(data.headers.get("content-type")).toContain("application/json");
    expect(await data.text()).toBe(json);
    expect((await fetch(`${base}/files/projects/home/attachments/wait.json`)).status).toBe(404);
  });

  test("sandbox and cross-site requests cannot access workbench APIs", async () => {
    const { root } = workspace();
    const base = await serve(root);
    const url = base + "/api/health";
    expect((await fetch(url)).status).toBe(200);
    expect((await fetch(url, { headers: { origin: "null" } })).status).toBe(403);
    expect((await fetch(url, { headers: { "sec-fetch-site": "cross-site" } })).status).toBe(403);
    expect((await postSnapshot(base, {}, { origin: "null" })).status).toBe(403);
  });

  test("HTML previews allow network resources and requests while keeping the sandbox", async () => {
    const { root, dir } = workspace();
    writeManifest(dir, [
      saved(dir, "html/preview.htm", "<!doctype html><link rel=stylesheet href=style.css>"),
      saved(dir, "html/style.css", "body { color: red }"),
      pending("html/pending.html"),
    ]);
    const base = await serve(root);
    const html = await fetch(`${base}/files/projects/home/html/preview.htm?preview=desktop`, {
      headers: { host: "untrusted.invalid" },
    });
    expect(html.status).toBe(200);
    const csp = html.headers.get("content-security-policy") ?? "";
    for (const directive of [
      "sandbox allow-scripts;",
      "default-src 'none';",
      "connect-src http: https: ws: wss: blob: data:;",
      "form-action 'none';",
      "script-src 'unsafe-inline' http: https:",
      "style-src 'unsafe-inline' http: https:",
      "img-src http: https:",
      "font-src http: https:",
      "media-src http: https:",
      "worker-src http: https:",
      "frame-src http: https:",
    ])
      expect(csp).toContain(directive);
    expect(csp).not.toMatch(/allow-same-origin|allow-downloads|allow-popups|untrusted.invalid/);
    expect(csp).toContain(`frame-ancestors ${base}`);
    expect(html.headers.get("referrer-policy")).toBe("no-referrer");
    const wrapper = await fetch(`${base}/files/desktop/home/html/preview.htm`);
    expect(wrapper.status).toBe(200);
    expect(wrapper.headers.get("content-security-policy")).toContain(
      `frame-src ${base}/files/projects/home/html/preview.htm;`,
    );
    const wrapperBody = await wrapper.text();
    expect(wrapperBody).toContain('sandbox="allow-scripts"');
    expect(wrapperBody).toContain("?preview=desktop");
    const reloaded = await fetch(`${base}/files/projects/home/html/preview.htm`, {
      headers: { "sec-fetch-dest": "iframe" },
    });
    expect(reloaded.headers.get("content-security-policy")).toBe(csp);
    const normal = await fetch(`${base}/files/projects/home/html/preview.htm`);
    expect(normal.headers.get("content-security-policy")).toContain("allow-downloads");
    const pendingWrapper = await fetch(`${base}/files/desktop/home/html/pending.html`);
    expect(pendingWrapper.status).toBe(404);
    expect((await fetch(`${base}/files/desktop/home/html/style.css`)).status).toBe(404);
    expect((await fetch(new URL("style.css", html.url))).status).toBe(200);
    expect(
      (await fetch(`${base}/files/projects/home/html/pending.html?preview=desktop`)).status,
    ).toBe(404);
  });

  test("serves only registered saved files with safe headers", async () => {
    const { root, dir } = workspace();
    writeManifest(dir, [
      saved(dir, "html/v1/index.html", "<html><body>v1</body></html>"),
      saved(dir, "html/v1/style.css", "body { color: red }"),
      saved(dir, "html/v1/app.js", "console.log('ok')"),
      saved(dir, "images/cover-v1.png", "png"),
      saved(dir, "attachments/notes.txt", "notes"),
    ]);
    writeFileSync(join(dir, "images", "unregistered.png"), "secret");
    const base = await serve(root);

    const html = await fetch(`${base}/files/projects/home/html/v1/index.html`);
    expect(html.status).toBe(200);
    expect(html.headers.get("content-type")).toContain("text/html");
    expect(html.headers.get("content-security-policy")).toBe(
      "sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads",
    );
    expect(await html.text()).toContain("v1");

    for (const name of ["style.css", "app.js"]) {
      const resource = await fetch(new URL(name, html.url));
      expect(resource.status).toBe(200);
      expect(resource.headers.get("content-disposition")).toBe("inline");
    }

    const image = await fetch(`${base}/files/projects/home/images/cover-v1.png`);
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(image.headers.get("content-disposition")).toBe("inline");

    const text = await fetch(`${base}/files/projects/home/attachments/notes.txt`);
    expect(text.status).toBe(200);
    expect(text.headers.get("content-disposition")).toBe("attachment");

    expect((await fetch(`${base}/files/projects/home/images/unregistered.png`)).status).toBe(404);
    expect(
      (await fetch(`${base}/files/projects/home/html/%2e%2e/%2e%2e/manifest.json`)).status,
    ).toBe(404);
    expect((await fetch(`${base}/files/projects/home/manifest.json`)).status).toBe(404);
  });
});

describe("reveal file", () => {
  test("only reveals registered saved files from trusted local pages", async () => {
    const { root, dir } = workspace();
    const item = saved(dir, "attachments/中文 & example.txt");
    const waiting = pending("attachments/wait.txt");
    writeManifest(dir, [item, waiting]);
    const seen: string[] = [];
    const base = await serve(root, undefined, async (file) => {
      seen.push(file);
    });
    const url = (id: string) => `${base}/api/projects/home/artifacts/${id}/reveal`;
    const post = (id: string, headers: Record<string, string>, body = "{}") =>
      fetch(url(id), { method: "POST", headers, body });
    const valid = { origin: base, "content-type": "application/json" };
    expect((await post(item.id, valid)).status).toBe(200);
    expect(seen).toEqual([join(dir, item.path)]);
    // Forging the development UI Origin and Host is not enough on an unrelated listener.
    for (const origin of [DEV_UI_ORIGIN, "http://127.0.0.1:4311", "http://127.0.0.1:23611"]) {
      const { host } = new URL(origin);
      expect((await post(item.id, { ...valid, origin, host })).status).toBe(403);
    }
    expect((await post(item.id, { "content-type": "application/json" })).status).toBe(403);
    expect((await post(item.id, { ...valid, origin: "http://evil.example" })).status).toBe(403);
    expect((await post(item.id, { ...valid, host: "evil.example" })).status).toBe(403);
    expect((await post(item.id, { ...valid, "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post(item.id, { ...valid, "content-type": "text/plain" })).status).toBe(415);
    expect((await post(item.id, valid, JSON.stringify({ path: "C:/" }))).status).toBe(400);
    expect((await post(waiting.id, valid)).status).toBe(404);
    expect((await post("a-deadbeef", valid)).status).toBe(404);
    unlinkSync(join(dir, item.path));
    expect((await post(item.id, valid)).status).toBe(404);
    expect(seen).toHaveLength(1);
  });

  test("opens the physical common directory for registered resources and rejects unsafe requests", async () => {
    const { root, dir } = workspace();
    const first = saved(dir, "attachments/同一目录/one.txt");
    const second = saved(dir, "attachments/同一目录/sub/two.txt");
    const third = saved(dir, "images/three.png");
    const waiting = pending("attachments/wait.txt");
    writeManifest(dir, [first, second, third, waiting]);
    const seen: Array<[string, boolean | undefined]> = [];
    const base = await serve(root, undefined, async (file, directory) => {
      seen.push([file, directory]);
    });
    const valid = { origin: base, "content-type": "application/json" };
    const post = (body: unknown, headers = valid) =>
      fetch(`${base}/api/projects/home/reveal-directory`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
    expect((await post({ artifactIds: [second.id, first.id] })).status).toBe(200);
    expect((await post({ artifactIds: [first.id, third.id] })).status).toBe(200);
    expect((await post({ artifactIds: [second.id] })).status).toBe(200);
    expect((await post({ artifactIds: [] })).status).toBe(200);
    expect(seen).toEqual([
      [join(dir, "attachments/同一目录"), true],
      [dir, true],
      [join(dir, "attachments/同一目录/sub"), true],
      [dir, true],
    ]);
    expect((await post({ artifactIds: [first.id], path: "C:/" })).status).toBe(400);
    expect((await post({ artifactIds: [123] })).status).toBe(400);
    expect((await post({ artifactIds: ["../outside"] })).status).toBe(404);
    expect((await post({ artifactIds: [waiting.id] })).status).toBe(404);
    expect(
      (await post({ artifactIds: [first.id] }, { ...valid, origin: "http://evil.example" })).status,
    ).toBe(403);
    unlinkSync(join(dir, first.path));
    expect((await post({ artifactIds: [first.id] })).status).toBe(404);
    expect(seen).toHaveLength(4);
  });

  test("surfaces file manager failures", async () => {
    const { root, dir } = workspace();
    const item = saved(dir, "attachments/file.txt");
    writeManifest(dir, [item]);
    const base = await serve(root, undefined, async () => {
      throw new Error("failed");
    });
    const response = await fetch(`${base}/api/projects/home/artifacts/${item.id}/reveal`, {
      method: "POST",
      headers: { origin: base, "content-type": "application/json" },
      body: "{}",
    });
    expect(response.status).toBe(500);
  });
});

describe("snapshot api", () => {
  test("records a snapshot with the current brief and artifact metadata", async () => {
    const { root, dir } = workspace();
    writeFileSync(join(dir, "brief.md"), "# 第一次定稿\n");
    const html = saved(dir, "html/v1/index.html", "<h1>v1</h1>");
    writeManifest(dir, [html]);
    const base = await serve(root);

    const response = await postSnapshot(base, { title: "  定稿一  " });
    expect(response.status).toBe(201);
    const payload = (await response.json()) as {
      snapshot: {
        id: string;
        title: string;
        project: { title: string; status: string };
        brief: { content: string };
        artifacts: Array<{ id: string; drift: string }>;
        drift: { missing: number; changed: number; total: number };
      };
    };
    expect(payload.snapshot.title).toBe("定稿一");
    expect(payload.snapshot.project).toEqual({ title: "首页", status: "draft" });
    expect(payload.snapshot.brief.content).toBe("# 第一次定稿\n");
    expect(payload.snapshot.artifacts).toHaveLength(1);
    expect(payload.snapshot.artifacts[0]?.id).toBe(html.id);
    expect(payload.snapshot.artifacts[0]?.drift).toBe("ok");
    expect(payload.snapshot.drift).toEqual({ missing: 0, changed: 0, total: 1 });

    const workflow = JSON.parse(readFileSync(join(dir, "workflow.json"), "utf8")) as {
      snapshots: Array<{ id: string }>;
    };
    expect(workflow.snapshots).toHaveLength(1);

    const detail = await fetch(
      `${base}/api/projects/home/snapshots/${encodeURIComponent(payload.snapshot.id)}`,
    );
    expect(detail.status).toBe(200);
    expect(((await detail.json()) as { snapshot: { title: string } }).snapshot.title).toBe(
      "定稿一",
    );
    expect((await fetch(`${base}/api/projects/home/snapshots/s-missing`)).status).toBe(404);
  });

  test("reports later file changes as drift instead of hiding history", async () => {
    const { root, dir } = workspace();
    writeManifest(dir, [saved(dir, "html/v1/index.html", "v1")]);
    const base = await serve(root);
    const created = (await (await postSnapshot(base, { title: "快照" })).json()) as {
      snapshot: { id: string };
    };
    const url = `${base}/api/projects/home/snapshots/${encodeURIComponent(created.snapshot.id)}`;

    writeFileSync(join(dir, "html/v1/index.html"), "v2");
    const changed = (await (await fetch(url)).json()) as {
      snapshot: {
        artifacts: Array<{ drift: string }>;
        drift: { changed: number; missing: number };
      };
    };
    expect(changed.snapshot.artifacts[0]?.drift).toBe("changed");
    expect(changed.snapshot.drift).toEqual({ missing: 0, changed: 1, total: 1 });

    unlinkSync(join(dir, "html/v1/index.html"));
    const missing = (await (await fetch(url)).json()) as {
      snapshot: {
        artifacts: Array<{ drift: string }>;
        drift: { changed: number; missing: number };
      };
    };
    expect(missing.snapshot.artifacts[0]?.drift).toBe("missing");
    expect(missing.snapshot.drift).toEqual({ missing: 1, changed: 0, total: 1 });
  });

  test("refuses to snapshot when current files differ from the manifest", async () => {
    const { root, dir } = workspace();
    writeManifest(dir, [saved(dir, "html/v1/index.html", "v1")]);
    writeFileSync(join(dir, "html/v1/index.html"), "edited");
    const base = await serve(root);

    const response = await postSnapshot(base, { title: "不应记录" });
    expect(response.status).toBe(409);
    const payload = (await response.json()) as {
      error: string;
      details: { issues: string[] };
    };
    expect(payload.error).toContain("不一致");
    expect(payload.details.issues[0]).toContain("html/v1/index.html");
  });

  test("requires json content type and a local origin", async () => {
    const { root, dir } = workspace();
    writeManifest(dir, []);
    const base = await serve(root);

    const wrongType = await fetch(`${base}/api/projects/home/snapshots`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "{}",
    });
    expect(wrongType.status).toBe(415);

    const foreign = await postSnapshot(base, {}, { origin: "http://evil.example" });
    expect(foreign.status).toBe(403);

    const notObject = await postSnapshot(base, []);
    expect(notObject.status).toBe(400);

    const tooLong = await postSnapshot(base, { title: "x".repeat(121) });
    expect(tooLong.status).toBe(400);
  });
});

describe("static hosting", () => {
  test("explains the missing build instead of returning a blank page", async () => {
    const { root } = workspace();
    const base = await serve(root);
    const response = await fetch(base);
    expect(response.status).toBe(503);
    expect(await response.text()).toContain("bun run build");
  });

  test("serves the SPA shell and assets from the build directory", async () => {
    const { root } = workspace();
    const webDist = join(root, "dist");
    mkdirSync(join(webDist, "assets"), { recursive: true });
    writeFileSync(join(webDist, "index.html"), "<html>app</html>");
    writeFileSync(join(webDist, "assets", "app.js"), "console.log(1)");
    const base = await serve(root, webDist);

    const page = await fetch(`${base}/projects/home`);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(await page.text()).toBe("<html>app</html>");

    const asset = await fetch(`${base}/assets/app.js`);
    expect(asset.status).toBe(200);
    expect(asset.headers.get("content-type")).toContain("javascript");

    expect((await fetch(`${base}/assets/missing.js`)).status).toBe(404);
  });
});

test("registered MP4 streams a byte range and rejects missing or unpublished files", async () => {
  const { root, dir } = workspace();
  const clip = saved(dir, "attachments/clip.MP4", "0123456789");
  saved(dir, "attachments/unregistered.mp4");
  const missing = saved(dir, "attachments/missing.mp4");
  unlinkSync(join(dir, missing.path));
  writeManifest(dir, [clip, missing, pending("attachments/pending.mp4")]);
  const url = await serve(root);
  const detail = (await (await fetch(url + "/api/projects/home")).json()) as {
    project: {
      artifacts: Array<{ id: string; kind: string; fileUrl: string; previewUrl: string | null }>;
    };
  };
  const entry = detail.project.artifacts.find((item) => item.id === clip.id);
  expect(entry).toMatchObject({ kind: "video", previewUrl: null });
  const media = url + entry?.fileUrl;
  const head = await fetch(media, { method: "HEAD" });
  expect(head.status).toBe(200);
  expect(head.headers.get("content-type")).toBe("video/mp4");
  expect(head.headers.get("content-disposition")).toBe("inline");
  expect(head.headers.get("content-length")).toBe("10");
  expect(head.headers.get("accept-ranges")).toBe("bytes");
  expect(await head.text()).toBe("");
  const full = await fetch(media);
  expect(full.status).toBe(200);
  expect(await full.text()).toBe("0123456789");
  for (const [range, expectedHeader, expectedBody] of [
    ["bytes=2-5", "bytes 2-5/10", "2345"],
    ["bytes=-2", "bytes 8-9/10", "89"],
    ["bytes=8-", "bytes 8-9/10", "89"],
  ] as const) {
    const part = await fetch(media, { headers: { range } });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(expectedHeader);
    expect(part.headers.get("content-length")).toBe(String(expectedBody.length));
    expect(await part.text()).toBe(expectedBody);
  }
  const beyond = await fetch(media, { headers: { range: "bytes=10-" } });
  expect(beyond.status).toBe(416);
  expect(beyond.headers.get("content-range")).toBe("bytes */10");
  expect(await beyond.text()).toBe("");
  for (const name of ["missing", "pending", "unregistered"]) {
    const denied = await fetch(url + "/files/projects/home/attachments/" + name + ".mp4", {
      headers: { range: "bytes=0-4" },
    });
    expect(denied.status).toBe(404);
  }
});
