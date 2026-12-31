import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GitPushResult, GitPushState } from "../../shared/git-push.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";

test("remote push is confirmed, exact branch only, per-remote, and preserves failures", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-git-push-"));
  const repo = join(root, "repo");
  const first = join(root, "first.git");
  const second = join(root, "second.git");
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  git(root, "init", "--bare", first);
  git(root, "init", "--bare", second);
  git(root, "init", "-b", "v5", repo);
  git(repo, "config", "user.name", "Test");
  git(repo, "config", "user.email", "test@example.invalid");
  git(repo, "config", "commit.gpgsign", "false");
  writeFileSync(join(repo, "file.txt"), "first");
  git(repo, "add", "file.txt");
  git(repo, "commit", "-m", "first");
  git(repo, "branch", "other");
  git(repo, "tag", "test-tag");
  git(repo, "remote", "add", "alpha", first);
  git(repo, "remote", "add", "beta", second);
  const server = createWorkbenchServer({ ...loadConfig(), repositoryRoot: repo });
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw Error("listen failed");
    const origin = "http://127.0.0.1:" + address.port;
    const url = origin + "/api/git/push";
    const state = async () => (await (await fetch(url)).json()) as GitPushState;
    const send = (body: unknown, confirmed = true) =>
      fetch(url, {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          ...(confirmed ? { "x-ranxin-action": "git-push" } : {}),
        },
        body: JSON.stringify(body),
      });
    const getResults = async (remote: string | null) => {
      const response = await send({ revision: (await state()).revision, remote });
      expect(response.status).toBe(200);
      return ((await response.json()) as { results: GitPushResult[] }).results;
    };
    const initial = await state();
    expect(initial.branch).toBe("v5");
    expect(initial.remotes.map((r) => r.name)).toEqual(["alpha", "beta"]);
    expect(JSON.stringify(initial)).not.toContain(first);
    expect((await send({ revision: initial.revision, remote: "alpha" }, false)).status).toBe(403);
    expect((await send({ revision: initial.revision, remote: "--mirror" })).status).toBe(400);
    expect((await send({ revision: initial.revision, remote: "unknown" })).status).toBe(400);
    expect((await send({ revision: initial.revision, remote: "alpha", force: true })).status).toBe(
      400,
    );
    expect(git(first, "for-each-ref")).toBe("");
    writeFileSync(join(repo, "file.txt"), "uncommitted");
    expect((await getResults("alpha"))[0]?.status).toBe("success");
    expect(git(first, "for-each-ref", "--format=%(refname)")).toBe("refs/heads/v5");
    expect(git(first, "show", "v5:file.txt")).toBe("first");
    expect(git(second, "for-each-ref")).toBe("");
    expect(git(repo, "status", "--porcelain")).toBe("M file.txt");
    git(repo, "remote", "add", "broken", join(root, "missing.git"));
    expect((await send({ revision: initial.revision, remote: null })).status).toBe(409);
    const all = await getResults(null);
    expect(all.map((r) => [r.remote, r.status])).toEqual([
      ["alpha", "success"],
      ["beta", "success"],
      ["broken", "rejected"],
    ]);
    expect(git(second, "for-each-ref", "--format=%(refname)")).toBe("refs/heads/v5");
    git(repo, "config", "remote.beta.mirror", "true");
    expect((await getResults("beta"))[0]?.status).toBe("unavailable");
    git(repo, "checkout", "--detach");
    expect((await state()).branch).toBeNull();
    expect((await send({ revision: (await state()).revision, remote: null })).status).toBe(409);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  }
}, 30000);
