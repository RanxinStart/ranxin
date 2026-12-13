import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { history } from "../src/modules/git/mod.ts";
import { diagnosis } from "../src/modules/jobs/mod.ts";

test("Git areas validate and filter independently, branch graph has resolvable tips", async () => {
  const { repositoryRoot } = loadConfig();
  const read = (params: string) => history(repositoryRoot, new URLSearchParams(params));
  await expect(read("area=--help")).rejects.toThrow("范围");
  await expect(read("area=index&base=HEAD")).rejects.toThrow("范围");
  for (const area of ["index", "worktree"]) {
    const report = await read("project=workbench&area=" + area);
    if (!("files" in report) || !report.files) throw new Error("Missing files");
    expect(
      report.files.every(
        (f) => f.path.startsWith("workbench/") && f.status[area === "index" ? 1 : 0] === " ",
      ),
    ).toBe(true);
    expect(report.tips.length).toBeGreaterThan(0);
    expect(
      report.tips.every((t) => t.id?.length === 40 && t.parents.every((id) => id.length === 40)),
    ).toBe(true);
    expect(report.commits.length).toBeGreaterThan(0);
  }
});

test("project history includes commits before and after the directory migration", async () => {
  const { repositoryRoot } = loadConfig();
  const options = (project: string) => history(repositoryRoot, new URLSearchParams({ project }));
  const [old, current] = await Promise.all([options("ranxin-tools"), options("apps/ranxin-tools")]);
  if (!("commits" in old) || !("commits" in current)) throw new Error("Missing Git history");
  expect(current.commits?.length).toBeGreaterThan(0);
  expect(current.commits).toEqual(old.commits);
});

test("diagnosis emits only known labels and numeric codes", () => {
  expect(diagnosis("error TS2375: do not echo this text")).toBe("TypeScript 类型检查失败 · TS2375");
  expect(diagnosis("error[E0502]: hidden")).toBe("Rust 编译失败 · E0502");
  expect(diagnosis("unclassified line")).toBe("");
  expect(diagnosis("0 fail")).toBe("");
  expect(diagnosis("7 fail")).toContain("测试");
});

test("real queued failure produces a safe summary with a failing step", async () => {
  const root = mkdtempSync(join(tmpdir(), "ranxin-task-"));
  const server = createWorkbenchServer({ ...loadConfig(), repositoryRoot: root });
  try {
    mkdirSync(join(root, "workbench"));
    writeFileSync(
      join(root, "projects.json"),
      JSON.stringify({ workbench: [1, "fixture", "local"] }),
    );
    writeFileSync(
      join(root, "workbench", "package.json"),
      JSON.stringify({ scripts: { check: "bun run failed.ts" } }),
    );
    writeFileSync(
      join(root, "workbench", "failed.ts"),
      'console.error("error TS2322: internal-text"); process.exit(1)',
    );
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("listen failed");
    const origin = "http://127.0.0.1:" + addr.port;
    const url = origin + "/api/jobs";
    const response = await fetch(url, {
      method: "POST",
      headers: { origin, "x-ranxin-action": "run", "content-type": "application/json" },
      body: JSON.stringify({ dir: "workbench", action: "check" }),
    });
    expect(response.status).toBe(202);
    for (let i = 0; i < 80; i++) {
      const data = (await (await fetch(url)).json()) as {
        jobs: { state: string; logs: string[] }[];
      };
      const job = data.jobs[0];
      if (job?.state === "failed") {
        expect(job.logs.join(" ")).toContain("失败原因 · TypeScript 类型检查失败 · TS2322");
        expect(job.logs.join(" ")).not.toContain("internal-text");
        return;
      }
      await Bun.sleep(50);
    }
    throw new Error("Job did not fail in time");
  } finally {
    server.close();
    rmSync(root, { recursive: true, force: true });
  }
}, 10000);
