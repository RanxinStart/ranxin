import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { snapshot } from "../src/modules/baselines/service.ts";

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

test("baseline hashes changes to untracked source and omits hidden files", async () => {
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
    writeFileSync(join(root, ".hidden"), "ignored");
    writeFileSync(join(root, "file.ts"), "a");
    const before = await snapshot(root);
    writeFileSync(join(root, "file.ts"), "b");
    const after = await snapshot(root);
    expect(Object.keys(before.files)).toEqual(["file.ts"]);
    expect(before.files["file.ts"]).not.toBe(after.files["file.ts"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
