import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { begin } from "../../workbench/server/src/modules/baselines/service.ts";
import { buildPlan, changeScope, options, runChecks } from "../check-plan.ts";
import { commandEnv, commands } from "../engineering.mts";

test("npm checks skip Bun node shims without removing other tool directories", () => {
  const keep = ["/tools/node", "/tools/bun-node-tools", "/tools/bun-node/bin"];
  for (const key of ["PATH", "Path"]) {
    const path = [
      "/tmp/bun-node",
      "/tmp/bun-node-38afee6c8/",
      "temp\\bun-node-1234ABCD",
      ...keep,
    ].join(delimiter);
    const input = { [key]: path };
    expect(commandEnv(input)[key]).toBe(keep.join(delimiter));
    expect(input[key]).toBe(path);
  }
});

const catalog = {
  "clients/desktop-template": [1, "Client"],
  "packages/a": [1, "A"],
  "packages/b": [1, "B"],
  "projects/empty": [1, "No scripts"],
  workbench: [0, "Workbench"],
  docs: [0, "Rules"],
  scripts: [0, "Tools"],
};
const client = "clients/desktop-template";
const rust = client + "/src-tauri/src/lib.rs";
const json = { json: true };
async function fixture(
  run: (
    root: string,
    git: (...args: string[]) => string,
    write: (path: string, data?: string) => void,
  ) => Promise<void>,
) {
  const root = mkdtempSync(join(tmpdir(), "rx-plan-"));
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=test", "-c", "user.email=fixture@example.invalid", ...args],
      { cwd: root, encoding: "utf8" },
    ).trim();
  function write(path: string, data = "") {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), data);
  }
  try {
    git("init", "-q");
    write("projects.json", JSON.stringify(catalog));
    write(".gitignore", "workbench/.local/\n");
    write("packages/a/package.json", JSON.stringify({ scripts: { check: "bun --version" } }));
    write(
      "packages/b/package.json",
      JSON.stringify({ scripts: { check: "bun run nonexistent.ts" } }),
    );
    write("packages/a/历史 文件.ts", "moved");
    write("packages/a/deleted.ts");
    write(
      client + "/package.json",
      JSON.stringify({ scripts: { check: "bun --version", "native:check": "cargo check" } }),
    );
    write(client + "/src-tauri/Cargo.toml");
    write(rust);
    git("add", ".");
    git("commit", "-qm", "before");
    await run(root, git, write);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("clean checkout includes both sides of a cross-project rename, deletion and real exit codes", () =>
  fixture(async (root, git) => {
    renameSync(join(root, "packages/a/历史 文件.ts"), join(root, "packages/b/新 文件.ts"));
    unlinkSync(join(root, "packages/a/deleted.ts"));
    git("add", "-A");
    git("commit", "-qm", "move");
    expect(git("status", "--porcelain")).toBe("");
    const scope = await changeScope(root, [], options(["--base", "HEAD~1", "--head", "HEAD"]));
    expect(scope.files).toEqual([
      "packages/a/deleted.ts",
      "packages/a/历史 文件.ts",
      "packages/b/新 文件.ts",
    ]);
    const result = runChecks(root, buildPlan(root, catalog, scope.files), json);
    expect(result.checks.map((c) => c.status)).toEqual(["passed", "failed"]);
    expect(result.exitCode).toBe(1);
    const empty = await changeScope(root, [], { base: "HEAD" });
    expect(runChecks(root, buildPlan(root, catalog, empty.files), json).status).toBe("no-changes");
    await expect(changeScope(root, [], { base: "missing-ref" })).rejects.toThrow();
    await expect(changeScope(root, [], { base: "HEAD", head: "HEAD~1" })).rejects.toThrow();
    await expect(changeScope(root, ["dirty"], { base: "HEAD" })).rejects.toThrow();
  }));

test("baseline isolates an existing creative edit and selects native checks for Rust alone", () =>
  fixture(async (root, _, write) => {
    write("workbench/projects/example/brief.md", "preexisting");
    await begin(root, "task");
    write(rust, "fn main() {}");
    const scope = await changeScope(root, ["workbench/projects/example/brief.md", rust], {
      since: "task",
    });
    expect(scope.files).toEqual([rust]);
    const checks = buildPlan(root, catalog, scope.files);
    expect(checks.map((c) => c.step?.args)).toEqual([["bun", "run", "native:check"]]);
    expect(runChecks(root, checks, { plan: true, strict: true }, "aix").exitCode).toBe(1);
    expect(checks[0]?.status).toBe("unavailable");
    await expect(changeScope(root, [], { since: "missing" })).rejects.toThrow();
    for (const dir of ["projects/image-fill", "clients/you-guan"]) {
      write(dir + "/src-tauri/Cargo.toml");
      write(dir + "/package.json", JSON.stringify({ scripts: { build: "vite build" } }));
      expect(commands(root, dir).check?.length).toBe(2);
      const native = buildPlan(root, { [dir]: [] }, [dir + "/src-tauri/build.rs"]);
      expect(native.map((c) => c.step?.args)).toEqual([["cargo", "check", "--locked"]]);
    }
  }));

test("strict plans separate missing checks and missing tools, even with a registry fallback", () =>
  fixture(async (root) => {
    const checks = buildPlan(root, catalog, ["projects/empty/main.py", "AGENTS.md"]);
    expect(checks.some((c) => c.step?.args.includes("rules:check"))).toBe(true);
    expect(checks.some((c) => c.step?.args.includes("project:check"))).toBe(true);
    expect(checks.some((c) => c.status === "uncovered")).toBe(true);
    expect(runChecks(root, checks, { plan: true }).status).toBe("partial");
    expect(runChecks(root, checks, { plan: true, strict: true }).exitCode).toBe(1);
    const missing = runChecks(
      root,
      [
        {
          project: ".",
          reason: "",
          step: { cwd: ".", args: ["missing-xyz-123"] },
          status: "planned",
        },
      ],
      { plan: true },
    );
    expect(missing.checks[0]?.status).toBe("unavailable");
  }));

test("related selection walks reverse dependencies through cycles without unrelated creative changes", () =>
  fixture(async (root) => {
    const graph = {
      nodes: [
        { id: "a", project: "packages/a" },
        { id: "b", project: "packages/b" },
        { id: "c", project: client },
      ],
      edges: [
        { from: "c", to: "b" },
        { from: "b", to: "a" },
        { from: "a", to: "b" },
      ],
    };
    const checks = buildPlan(root, catalog, ["packages/a/lib.ts"], graph);
    expect([...new Set(checks.map((c) => c.project))]).toEqual([
      "packages/a",
      "packages/b",
      client,
    ]);
    const creative = buildPlan(root, catalog, ["workbench/projects/example/brief.md"]);
    expect(creative.map((c) => c.step?.args)).toEqual([["bun", "run", "workbench:check"]]);
  }));

test("flags are order independent and invalid scopes cannot silently fall back to worktree", () => {
  expect(
    options(["--", "--related", "--since", "task", "--plan", "--strict", "--json"]),
  ).toMatchObject({
    related: true,
    since: "task",
    plan: true,
    strict: true,
    json: true,
  });
  for (const flags of [
    ["--head", "HEAD"],
    ["--since", "task", "--base", "HEAD"],
    ["--base=--help"],
    ["--since", ""],
    ["--unknown"],
  ])
    expect(() => options(flags)).toThrow();
});
