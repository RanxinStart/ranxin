import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrateWorkbenchRecords } from "../../../scripts/migrate-workbench-records.ts";
import { overlaps, protectedText, type RecordDto } from "../../shared/coordination.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";

test("local collaboration enforces origin, versions, state and file boundaries", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-coordination-"));
  const server = createWorkbenchServer({
    ...loadConfig(),
    repositoryRoot: root,
    root: join(root, "workbench"),
  });
  try {
    const git = (...args: string[]) => execFileSync("git", args, { cwd: root, windowsHide: true });
    git("init", "-q");
    mkdirSync(join(root, "workbench"));
    writeFileSync(
      join(root, "projects.json"),
      JSON.stringify({ workbench: [0, "Workspace"], "apps/dev": [0, "dev"] }),
    );
    writeFileSync(join(root, ".gitignore"), "workbench/.local/\n");
    git("add", "projects.json", ".gitignore");
    git(
      "-c",
      "user.name=fixture",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-qm",
      "fixture",
    );
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("listen");
    const origin = "http://127.0.0.1:" + addr.port;
    const url = origin + "/api/baselines/coordination";
    const post = (item: unknown, from = origin) =>
      fetch(url, {
        method: "POST",
        headers: {
          origin: from,
          "content-type": "application/json",
          "x-ranxin-action": "coordinate",
        },
        body: JSON.stringify(item),
      });
    const body = {
      project: "workbench",
      goal: "fixture-private-goal",
      owner: "manual",
      paths: "src/test.ts",
      state: "active",
      acceptance: "tests pass",
      next: "",
      reviewer: "",
      evidence: "",
      revision: 0,
    };
    expect((await post(body, "http://localhost:65530")).status).toBe(403);
    expect((await post({ ...body, paths: "../other" })).status).toBe(400);
    expect((await post({ ...body, goal: "token=placeholder" })).status).toBe(400);
    expect((await post({ ...body, state: "done" })).status).toBe(400);
    const saved = await post(body);
    expect(saved.status).toBe(200);
    const row = (await saved.json()) as RecordDto;
    expect(row.baseline.startsWith("task-")).toBe(true);
    expect(protectedText(row.baseline)).toBe(row.baseline);
    expect(row.head.length).toBe(40);
    expect(await migrateWorkbenchRecords(root, false)).toEqual({
      migrated: true,
      counts: { baseline: 1, check: 0, coordination: 1 },
    });
    const edits = await Promise.all([
      post({ ...row, state: "review" }),
      post({ ...row, state: "review" }),
    ]);
    expect(edits.map((r) => r.status).sort()).toEqual([200, 409]);
    const updated = ((await (await fetch(url)).json()) as RecordDto[])[0];
    expect(updated?.revision).toBe(2);
    expect((await post({ ...updated, state: "done" })).status).toBe(400);
    expect(
      (await post({ ...updated, state: "done", reviewer: "manual", evidence: "OK" })).status,
    ).toBe(200);
    const path = "workbench/.local/workspace/coordination/" + row.id + ".1.task";
    git("check-ignore", path);
    for (const endpoint of [
      "/api/insights/source?path=" + encodeURIComponent(path),
      "/files/projects/demo/" + path,
      "/api/git?file=" + encodeURIComponent(path),
      "/api/insights/source?path=workbench%2F.local%2Frecords-v1.sqlite",
    ]) {
      const response = await fetch(origin + endpoint);
      expect(await response.text()).not.toContain(body.goal);
    }
    expect(await migrateWorkbenchRecords(root, false)).toEqual({
      migrated: false,
      counts: { baseline: 1, check: 0, coordination: 3 },
    });
    expect(
      overlaps(row, [
        row,
        { ...row, id: "another", paths: "src/TEST.ts" },
        { ...row, id: "other", project: "apps/dev" },
      ]),
    ).toHaveLength(1);
    expect(protectedText("token=placeholder")).not.toContain("placeholder");
  } finally {
    server.close();
    rmSync(root, { recursive: true, force: true });
  }
});
