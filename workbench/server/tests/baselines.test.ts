import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { begin, compare, list, remove, snapshot } from "../src/modules/baselines/service.ts";

test("baseline API compares historical changes without returning file fingerprints", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-base-"));
  const server = createWorkbenchServer({ ...loadConfig(), repositoryRoot: root });
  try {
    const dir = join(root, "workbench/.local/workspace");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(root, "projects.json"), JSON.stringify({ "clients/a": [1, "A"] }));
    for (const [name, files] of Object.entries({
      a: { "clients/a/a.ts": "old", "gone.ts": "old", ".env": "excluded" },
      b: { "clients/a/a.ts": "new", "added.ts": "new" },
    })) {
      writeFileSync(
        join(dir, name + ".baseline.json"),
        JSON.stringify({ head: "f".repeat(40), at: new Date().toISOString(), files }),
      );
    }
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("listen failed");
    const url = "http://127.0.0.1:" + addr.port + "/api/baselines";
    expect(await (await fetch(url)).json()).toHaveLength(2);
    const response = await fetch(url + "?base=a&target=b");
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.changes.map((c: { status: string }) => c.status)).toEqual(["A", "M", "D"]);
    expect(data.files).toEqual(["added.ts", "clients/a/a.ts", "gone.ts"]);
    expect(data.checks).toContain("bun run check clients/a");
    expect(JSON.stringify(data)).not.toContain("excluded");
    expect((await fetch(url + "?base=../a")).status).toBe(400);
    expect((await fetch(url + "?base=a&target=missing")).status).toBe(404);
    expect((await fetch(url, { method: "POST" })).ok).toBe(false);
  } finally {
    server.close();
    rmSync(root, { recursive: true, force: true });
  }
});

async function inRepository(check: (root: string) => Promise<void>) {
  const root = mkdtempSync(join(tmpdir(), "rx-hash-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync(
      "git",
      [
        "-c",
        "user.name=fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "commit",
        "--allow-empty",
        "-qm",
        "fixture",
      ],
      { cwd: root },
    );
    await check(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("baseline hashes changes to untracked source and omits hidden files", () =>
  inRepository(async (root) => {
    writeFileSync(join(root, ".hidden"), "ignored");
    writeFileSync(join(root, "file.ts"), "a");
    const before = await snapshot(root);
    writeFileSync(join(root, "file.ts"), "b");
    const after = await snapshot(root);
    expect(Object.keys(before.files)).toEqual(["file.ts"]);
    expect(before.files["file.ts"]).not.toBe(after.files["file.ts"]);
  }));

test("real repository tracks public source and moves while omitting sensitive paths and links", () =>
  inRepository(async (root) => {
    const sources = [
      ".gitignore",
      ".cnb.yml",
      "apps/ranxin-control/web/src/types/credentials.ts",
      "docs/standards/secrets-management.md",
      "apps/ranxin-control/server/src/modules/api_key/service.rs",
    ];
    for (const path of sources) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), "# before");
    }
    writeFileSync(join(root, "projects.json"), '{"apps/ranxin-control":{}}');
    writeFileSync(join(root, "large.bin"), Buffer.alloc(2_000_001));
    writeFileSync(join(root, "old.ts"), "move");
    writeFileSync(join(root, "deleted.ts"), "remove");
    execFileSync("git", ["add", "."], { cwd: root });
    const forbidden = [
      ".env",
      ".env.local",
      "credentials.json",
      "secrets.txt",
      "id_ed25519",
      "private.key",
      "private.pem",
    ];
    for (const path of forbidden) writeFileSync(join(root, path), "fixture-sensitive");
    linkSync(join(root, ".env"), join(root, "alias.ts"));
    symlinkSync(join(root, "docs"), join(root, "alias-dir"), "junction");
    const first = await begin(root, "start");
    expect(first.coverage?.metadataOnly).toBe(1);
    expect(first.coverage?.links).toBeGreaterThanOrEqual(1);
    const persisted = readFileSync(
      join(root, "workbench/.local/workspace/start.baseline.json"),
      "utf8",
    );
    for (const name of [...forbidden, "fixture-sensitive", "alias.ts", "alias-dir"]) {
      expect(persisted).not.toContain(name);
    }
    for (const path of sources) writeFileSync(join(root, path), "# after");
    renameSync(join(root, "old.ts"), join(root, "新增.ts"));
    unlinkSync(join(root, "deleted.ts"));
    writeFileSync(join(root, "large.bin"), Buffer.alloc(2_000_002));
    const report = await compare(root, "start");
    expect(report.from).toBe(report.to);
    expect(report.affected).toContain("apps/ranxin-control");
    expect(report.files).toEqual(
      [...sources, "large.bin", "old.ts", "新增.ts", "deleted.ts"].sort(),
    );
    expect(report.changes.filter((item) => item.status === "D")).toHaveLength(2);
    expect(report.coverage.after?.metadataOnly).toBe(1);
    expect(report.limitations.join("")).toContain("并发");
    expect(JSON.stringify(report)).not.toContain("fixture-sensitive");
  }));

test("concurrent tasks publish distinct complete snapshots and cannot replace a named one", () =>
  inRepository(async (root) => {
    writeFileSync(join(root, "projects.json"), "{}");
    const [a, b] = await Promise.all([begin(root), begin(root)]);
    expect(a.name).not.toBe(b.name);
    expect((await compare(root, a.name, b.name)).files).toEqual([]);
    const results = await Promise.allSettled([begin(root, "same"), begin(root, "same")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await list(root)).toHaveLength(3);
    writeFileSync(join(root, "untracked.ts"), "change");
    await expect(begin(root, "same")).rejects.toThrow("同名");
    expect((await compare(root, "same")).files).toEqual(["untracked.ts"]);
    await expect(remove(root, "")).rejects.toThrow("请指定");
    await remove(root, "same");
    expect(await list(root)).toHaveLength(2);
  }));
