import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createWorkbenchServer } from "../src/app.ts";
import type { Manifest } from "../src/lib/manifest.ts";

const cleanups: Array<() => void | Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function workspace() {
  const root = mkdtempSync(join(tmpdir(), "ranxin-archive-"));
  cleanups.push(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function project(root: string, id: string, status: Manifest["status"]): string {
  const dir = join(root, "projects", id);
  mkdirSync(dir, { recursive: true });
  const now = new Date().toISOString();
  const manifest: Manifest = {
    schemaVersion: 1,
    id,
    title: id,
    status,
    createdAt: now,
    updatedAt: now,
    artifacts: [],
    events: [],
  };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  writeFileSync(join(dir, "brief.md"), `# ${id}\n`);
  return dir;
}

async function serve(root: string): Promise<string> {
  const repositoryRoot = resolve(import.meta.dir, "../../../");
  const server = createWorkbenchServer({
    root,
    repositoryRoot,
    rulesRoot: join(repositoryRoot, "docs/rules"),
    host: "127.0.0.1",
    port: 0,
    webDist: join(root, "missing-dist"),
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  cleanups.push(() => new Promise<void>((done) => server.close(() => done())));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("测试服务器未绑定端口");
  return `http://127.0.0.1:${address.port}`;
}

const trusted = (base: string) => ({
  origin: base,
  "content-type": "application/json",
});

function statusUrl(base: string, id: string) {
  return `${base}/api/projects/${id}/status`;
}

function readManifest(dir: string): Manifest {
  return JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as Manifest;
}

describe("project archive mutations", () => {
  test("archives then restores a project and records each status change", async () => {
    const root = workspace();
    const dir = project(root, "home", "draft");
    const base = await serve(root);

    const archived = await fetch(statusUrl(base, "home"), {
      method: "POST",
      headers: trusted(base),
      body: JSON.stringify({ status: "archived" }),
    });
    expect(archived.status).toBe(200);
    expect(readManifest(dir).status).toBe("archived");

    const restored = await fetch(statusUrl(base, "home"), {
      method: "POST",
      headers: trusted(base),
      body: JSON.stringify({ status: "draft" }),
    });
    expect(restored.status).toBe(200);
    const manifest = readManifest(dir);
    expect(manifest.status).toBe("draft");
    const changes = manifest.events.filter((event) => event.action === "project-status-changed");
    expect(changes.map((event) => [event.from, event.to])).toEqual([
      ["draft", "archived"],
      ["archived", "draft"],
    ]);
  });

  test("rejects invalid status values and untrusted writes", async () => {
    const root = workspace();
    const dir = project(root, "home", "draft");
    const base = await serve(root);

    expect(
      (
        await fetch(statusUrl(base, "home"), {
          method: "POST",
          headers: trusted(base),
          body: JSON.stringify({ status: "unknown" }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await fetch(statusUrl(base, "home"), {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://evil.example" },
          body: JSON.stringify({ status: "archived" }),
        })
      ).status,
    ).toBe(403);
    expect(readManifest(dir).status).toBe("draft");
  });

  test("deletes only archived projects in one batch and refuses partial-invalid batches", async () => {
    const root = workspace();
    const archivedA = project(root, "done-a", "archived");
    const archivedB = project(root, "done-b", "archived");
    const active = project(root, "keep", "draft");
    const base = await serve(root);
    const url = `${base}/api/projects/archive/delete`;

    const refused = await fetch(url, {
      method: "POST",
      headers: trusted(base),
      body: JSON.stringify({ ids: ["done-a", "keep"] }),
    });
    expect(refused.status).toBe(409);
    // Nothing was deleted: validation happens before any removal.
    expect((await fetch(`${base}/api/projects/done-a`)).status).toBe(200);

    const ok = await fetch(url, {
      method: "POST",
      headers: trusted(base),
      body: JSON.stringify({ ids: ["done-a", "done-b"] }),
    });
    expect(ok.status).toBe(200);
    const payload = (await ok.json()) as { result: { deleted: Array<{ id: string }> } };
    expect(payload.result.deleted.map((item) => item.id)).toEqual(["done-a", "done-b"]);

    expect((await fetch(`${base}/api/projects/done-a`)).status).toBe(404);
    expect((await fetch(`${base}/api/projects/done-b`)).status).toBe(404);
    expect((await fetch(`${base}/api/projects/keep`)).status).toBe(200);
    expect(active).toBeTruthy();
    expect(archivedA).toBeTruthy();
    expect(archivedB).toBeTruthy();
  });

  test("rejects duplicate, empty and non-string id batches", async () => {
    const root = workspace();
    project(root, "done-a", "archived");
    const base = await serve(root);
    const url = `${base}/api/projects/archive/delete`;
    for (const ids of [["done-a", "done-a"], [], [42]]) {
      expect(
        (
          await fetch(url, {
            method: "POST",
            headers: trusted(base),
            body: JSON.stringify({ ids }),
          })
        ).status,
      ).toBe(400);
    }
  });
});
