import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { runCI, isolatedEnv } from "../ci-changed.ts";
import { importCheckResult, listCheckResults, coversTask } from "../check-results.mts";
import { listTasks, runTask } from "../task-queue.mts";
import { begin } from "../../workbench/server/src/modules/baselines/service.ts";

type Write = (file: string, body: string) => void;
type Git = (...args: string[]) => string;
test("only files and executed steps inside each original claim count, even within one project", () =>
  fixture(async (root, _git, write) => {
    for (const [id, path] of [
      ["one", "packages/a/lib"],
      ["two", "packages/a/library"],
      ["three", "packages/b"],
    ] as const) {
      await runTask(root, ["add", id, id, path]);
      await runTask(root, ["claim", id, "worker"]);
    }
    const [one, two, three] = (await listTasks(root)).map((t) => t.baseline!);
    const check = (baseline: string) => runCI(root, ["--since", baseline]);
    expect((await check(two!)).evidence).toEqual({
      taskId: "two",
      matchedFiles: 0,
      checkIndexes: [],
    });
    write("packages/a/library/feature.ts", "changed");
    const outside = await check(one!);
    expect(outside.status).toBe("passed");
    expect(outside.evidence).toEqual({ taskId: "one", matchedFiles: 0, checkIndexes: [] });
    const inside = await check(two!);
    expect(inside.evidence).toEqual({ taskId: "two", matchedFiles: 1, checkIndexes: [0] });
    expect(coversTask({ ...inside, evidence: undefined }, "two", two!)).toBe(false);
    expect(coversTask({ ...inside, origin: "imported" }, "two", two!)).toBe(false);
    expect(coversTask(inside, "one", one!)).toBe(false);
    expect((await check(three!)).evidence?.checkIndexes).toEqual([]);
    expect((await listTasks(root)).map((t) => t.covered)).toEqual([false, true, false]);
    write("packages/b/file.ts", "bad");
    const mixed = await check(three!);
    expect(mixed.checks.length).toBe(2);
    expect(mixed.checks[mixed.evidence!.checkIndexes[0]!]!.project).toBe("packages/b");
    expect(mixed.evidence?.checkIndexes.length).toBe(1);
    expect(mixed.status).toBe("failed");
    expect(coversTask(mixed, "three", three!)).toBe(true);
    write(
      "packages/a/package.json",
      JSON.stringify({ dependencies: { missing: "1.0.0" }, scripts: { check: "bun --version" } }),
    );
    const unavailable = await check(two!);
    expect(unavailable.evidence).toEqual({ taskId: "two", matchedFiles: 1, checkIndexes: [] });
    expect(coversTask(unavailable, "two", two!)).toBe(false);
  }));

async function fixture(testCase: (root: string, git: Git, write: Write) => Promise<void>) {
  const root = mkdtempSync(join(tmpdir(), "rx-ci-"));
  function git(...args: string[]) {
    return execFileSync(
      "git",
      ["-c", "user.name=test", "-c", "user.email=test@example.invalid", ...args],
      { cwd: root, encoding: "utf8" },
    ).trim();
  }
  function write(file: string, body: string) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), body);
  }
  try {
    git("init", "-q");
    write(".gitignore", "workbench/.local/\nnode_modules/\n");
    write("projects.json", JSON.stringify({ "packages/a": [1, "A"], "packages/b": [1, "B"] }));
    write("package.json", JSON.stringify({ scripts: { "project:check": "bun --version" } }));
    write("packages/a/package.json", JSON.stringify({ scripts: { check: "bun check.js" } }));
    write("packages/a/check.js", "console.log('PRIVATE_OUTPUT_MARKER'); process.exit(0)");
    write("packages/b/package.json", JSON.stringify({ scripts: { check: "bun fail.js" } }));
    write("packages/b/fail.js", "process.exit(23)");
    git("add", ".");
    git("commit", "-qm", "bootstrap");
    await testCase(root, git, write);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("real multi-commit CNB push, first branch, safe import, no changes and missing base", () =>
  fixture(async (root, git, write) => {
    const base = git("rev-parse", "HEAD");
    write("packages/b/b.ts", "bad");
    git("add", ".");
    git("commit", "-qm", "failed project");
    write("packages/a/a.ts", "good");
    git("add", ".");
    git("commit", "-qm", "passing project");
    const head = git("rev-parse", "HEAD");
    const run = (before: string) =>
      runCI(root, ["--cnb", "--install"], { CNB_BEFORE_SHA: before, CNB_COMMIT: head });
    const result = await run(base);
    expect(result.status).toBe("failed");
    expect(result.exitCode).toBe(1);
    expect(result.checks.map((c) => c.project)).toEqual(["packages/a", "packages/b"]);
    expect(JSON.stringify(result)).not.toContain("PRIVATE_OUTPUT_MARKER");
    expect((await run("0".repeat(40))).fileCount).toBeGreaterThan(2);
    expect((await run("bad;echo 1")).status).toBe("error");
    expect((await run("a".repeat(40))).status).toBe("error");
    const green = await runCI(root, ["--base", "HEAD~1"]);
    expect(green.checks[0]?.action).toBe("check");
    expect(green.status).toBe("passed");
    expect(green.exitCode).toBe(0);
    expect((await runCI(root, ["--base", "HEAD"])).status).toBe("no-changes");
    expect((await runCI(root, ["--base", "not-a-ref"])).status).toBe("error");
    expect((await runCI(root, [])).exitCode).toBe(1);
    expect(listCheckResults(root)).toHaveLength(8);
    const inbox = "workbench/.local/check-inbox/" + result.id + ".json";
    const other = join(root, "viewer");
    const send = (data: unknown) => write("viewer/" + inbox, JSON.stringify(data));
    const load = () => importCheckResult(other, result.id);
    send({ ...result, command: "not-allowed" });
    expect(load).toThrow();
    send({ ...result, baseline: "task-1" });
    expect(load).toThrow();
    send({ ...result, evidence: { taskId: "a", matchedFiles: 1, checkIndexes: [0] } });
    expect(load).toThrow();
    send({ ...result, checks: [{ ...result.checks[0], reason: "arbitrary text" }] });
    expect(load).toThrow();
    send({ ...result, status: "passed", exitCode: 0 });
    expect(load).toThrow();
    send(result);
    expect(load().origin).toBe("imported");
    expect(load).toThrow();
    expect(listCheckResults(other, "task-1")).toHaveLength(0);
    expect(() => importCheckResult(other, "../outside")).toThrow();
  }));

test("only task edits are checked and missing dependencies remain nonzero", () =>
  fixture(async (root, _git, write) => {
    write("packages/b/preexisting.ts", "existing failure");
    await begin(root, "isolated");
    write("packages/a/edited.ts", "good");
    const success = await runCI(root, ["--since", "isolated"]);
    expect(success.status).toBe("passed");
    expect(success.checks.map((c) => c.project)).toEqual(["packages/a"]);
    expect(listCheckResults(root, "isolated")[0]?.id).toBe(success.id);
    write(
      "packages/a/package.json",
      JSON.stringify({ dependencies: { missing: "1.0.0" }, scripts: { check: "bun --version" } }),
    );
    const partial = await runCI(root, ["--since", "isolated"]);
    expect(partial.exitCode).toBe(1);
    expect(partial.status).toBe("partial");
    expect(partial.checks[0]?.reason).toBe("缺少本地依赖");
    expect((await runCI(root, ["--since", "isolated", "--install"])).checks[0]?.reason).toBe(
      "缺少锁文件",
    );
    expect((await runCI(root, ["--base", "HEAD"])).status).toBe("error");
    expect(listCheckResults(root, "isolated")).toHaveLength(3);
  }));

test("malformed summaries and linked report stores cannot be consumed", () =>
  fixture(async (root, _git, write) => {
    let bad = 0;
    expect(listCheckResults(root)).toHaveLength(0);
    write("workbench/.local/check-results/junk.json", "not json");
    expect(listCheckResults(root, undefined, () => bad++)).toHaveLength(0);
    expect(bad).toBe(1);
    mkdirSync(join(root, "linked"));
    symlinkSync(join(root, "workbench"), join(root, "linked/workbench"), "junction");
    expect(() => listCheckResults(join(root, "linked"))).toThrow();
  }));

test("CNB workflow uses trusted pushes only, fixed invocation, and an isolated child environment", () => {
  const workflow = Bun.YAML.parse(
    readFileSync(resolve(import.meta.dirname, "../../.cnb.yml"), "utf8"),
  );
  expect(Object.keys(workflow)).toEqual(["v4"]);
  expect(Object.keys(workflow.v4)).toEqual(["push"]);
  const job = workflow.v4.push[0];
  expect(job.stages.at(-1).script).toContain("bun scripts/ci-changed.ts --cnb --install");
  expect(job.stages.at(-1).script).toContain("env -i");
  expect(JSON.stringify(job)).not.toMatch(/CNB_TOKEN|docker\.sock|privileged|pull_request/);
  expect(Object.keys(isolatedEnv()).some((k) => /TOKEN|PASSWORD|SECRET|CNB_/i.test(k))).toBe(false);
});
