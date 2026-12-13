import { expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Registry } from "../../shared/registry.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";

async function fixture() {
  const root = mkdtempSync(join(tmpdir(), "ranxin-registry-"));
  mkdirSync(join(root, "apps", "demo"), { recursive: true });
  mkdirSync(join(root, "projects", "existing"), { recursive: true });
  writeFileSync(
    join(root, "projects.json"),
    JSON.stringify({ "apps/demo": [1, "示例", "服务", "active", { custom: "preserve" }] }),
  );
  const server = createWorkbenchServer({ ...loadConfig(), repositoryRoot: root });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("listen failed");
  const origin = "http://127.0.0.1:" + addr.port,
    url = origin + "/api/registry";
  const get = async () => (await (await fetch(url)).json()) as Registry;
  const data = await get();
  const post = (
    action: string,
    dir: string,
    overrides: Record<string, unknown> = {},
    revision = data.revision,
    requestOrigin = origin,
    header = "registry",
  ) =>
    fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: requestOrigin,
        "x-ranxin-action": header,
      },
      body: JSON.stringify({ action, revision, entry: { ...data.entries[0], dir, ...overrides } }),
    });
  return {
    root,
    data,
    get,
    post,
    close() {
      server.close();
      rmSync(root, { recursive: true, force: true });
    },
  };
}

test("registry creates an empty project, registers a local project, refuses stale writes", async () => {
  const f = await fixture();
  try {
    expect(f.data.candidates).toEqual(["projects/existing"]);
    const created = await f.post("create", "experiments/new-tool");
    expect(created.status).toBe(200);
    expect(existsSync(join(f.root, "experiments/new-tool/README.md"))).toBe(true);
    expect(existsSync(join(f.root, "experiments/new-tool/.git"))).toBe(false);
    expect(existsSync(join(f.root, "experiments/new-tool/node_modules"))).toBe(false);
    expect((await f.post("register", "projects/existing")).status).toBe(409);
    const after = await f.get();
    expect((await f.post("register", "projects/existing", {}, after.revision)).status).toBe(200);
    expect((await f.get()).candidates).toEqual([]);
    expect(existsSync(join(f.root, "projects/existing/README.md"))).toBe(false);
  } finally {
    f.close();
  }
});
test("registry archives and restores while preserving metadata and records an audit", async () => {
  const f = await fixture();
  try {
    const payload = {
      priority: 0,
      description: "测试",
      state: "archived",
      todos: ["回归"],
      domain: "local.example",
      deployable: true,
    };
    expect((await f.post("edit", "apps/demo", payload)).status).toBe(200);
    const after = await f.get();
    expect(after.entries[0]).toMatchObject(payload);
    expect(
      (await f.post("edit", "apps/demo", { ...payload, state: "active" }, after.revision)).status,
    ).toBe(200);
    expect((await f.get()).entries[0]?.state).toBe("active");
    expect(readFileSync(join(f.root, "projects.json"), "utf8")).toContain("preserve");
    const log = readFileSync(join(f.root, "workbench/.local/workspace/registry.jsonl"), "utf8");
    expect(log).toContain("saved");
    expect(log).not.toContain("回归");
  } finally {
    f.close();
  }
});
test("registry forbids forged requests, traversal, bad fields, missing and duplicate paths", async () => {
  const f = await fixture();
  try {
    for (const [origin, header] of [
      ["http://127.0.0.1:222", "registry"],
      ["https://example.org", "registry"],
      [undefined, ""],
    ]) {
      expect((await f.post("edit", "apps/demo", {}, undefined, origin, header)).status).toBe(403);
    }
    for (const dir of [
      "projects/../bad",
      "workbench",
      "apps/new",
      "clients/con",
      "clients/node_modules",
      "packages/.git",
      "projects/abc:def",
    ]) {
      expect((await f.post("create", dir)).status).toBe(400);
    }
    for (const invalid of [
      { state: "hidden" },
      { priority: 3 },
      { domain: "https://host/abc" },
      { todos: [false] },
      { deployable: "false" },
    ]) {
      expect((await f.post("edit", "apps/demo", invalid)).status).toBe(400);
    }
    expect((await f.post("register", "projects/missing")).status).toBe(409);
    expect((await f.post("create", "projects/existing")).status).toBe(409);
    expect((await f.get()).revision).toBe(f.data.revision);
  } finally {
    f.close();
  }
});
test("registry rejects nested Git and junction targets", async () => {
  const f = await fixture();
  try {
    mkdirSync(join(f.root, "projects/existing/nested/.git"), { recursive: true });
    symlinkSync(join(f.root, "apps"), join(f.root, "clients"), "junction");
    expect((await f.post("register", "projects/existing")).status).toBe(409);
    expect((await f.post("create", "clients/outside")).status).toBe(409);
    expect(existsSync(join(f.root, "apps/outside"))).toBe(false);
  } finally {
    f.close();
  }
});
