import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWorkbenchServer } from "../../workbench/server/src/app.ts";
import { loadConfig } from "../../workbench/server/src/config.ts";
import { queueIdentity } from "../task-queue-client.mts";
import { addUserTask, claimForBaseline, listTasks, migrateTaskStore, readUserTaskInput, runTask } from "../task-queue.mts";
import { readTaskStore, taskStorePath } from "../task-store.mts";

async function fixture(fn: (root: string) => Promise<void>) {
  const root = mkdtempSync(join(tmpdir(), "rx-sqlite-queue-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync("git", ["-c","user.name=test","-c","user.email=test@example.invalid","commit","--allow-empty","-qm","fixture"], { cwd: root });
    writeFileSync(join(root, "projects.json"), "{}");
    writeFileSync(join(root, ".gitignore"), "workbench/.local/\n");
    await fn(root);
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test("migrates and verifies all events, preserving the legacy originals and active baseline", () =>
  fixture(async (root) => {
    const id = "user-" + crypto.randomUUID();
    const inp = "仅保存在本机\n多行记录";
    await addUserTask(root, id, "测试用户任务", inp);
    await runTask(root, ["claim-user", id, "alice", "scripts/file.ts"]);
    const original = await listTasks(root);
    const journal = join(root, "workbench", ".local", "task-queue");
    const originalNames = readdirSync(journal);
    const originalBytes = originalNames.map((name) => readFileSync(join(journal, name)));
    expect(await migrateTaskStore(root)).toEqual({ migrated: true, events: 2 });
    expect(await migrateTaskStore(root)).toEqual({ migrated: false, events: 2 });
    expect(await listTasks(root)).toEqual(original);
    expect(await readUserTaskInput(root, id)).toEqual({ id, input: inp });
    expect(await claimForBaseline(root, original[0]!.baseline!)).toEqual({id, paths:["scripts/file.ts"]});
    expect(originalNames.map((name) => readFileSync(join(journal, name)))).toEqual(originalBytes);
    expect(() => mkdirSync(join(journal,"000000000003.json"))).toThrow();
    await runTask(root, ["done", id, "alice"]);
    expect((await listTasks(root))[0]?.status).toBe("done");
    expect(readTaskStore(root)).toHaveLength(3);
    expect(readdirSync(journal).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  }));

test("a frozen legacy log resumes and an incomplete database does not silently fall back", () =>
  fixture(async (root) => {
    await runTask(root, ["add", "legacy", "老任务", "--read-only"]);
    const dir = join(root, "workbench", ".local", "task-queue");
    mkdirSync(join(dir, "000000000002.json"));
    await expect(listTasks(root)).rejects.toThrow("任务日志不连续");
    writeFileSync(taskStorePath(root), "");
    await expect(listTasks(root)).rejects.toThrow();
    expect(await migrateTaskStore(root)).toEqual({ migrated: true, events: 1 });
    expect((await listTasks(root))[0]?.id).toBe("legacy");
  }));

test("HTTP protects queue commands, streams commits and wakes waiting claims only on changes", () =>
  fixture(async (root) => {
    await migrateTaskStore(root);
    const server = createWorkbenchServer({ ...loadConfig(), repositoryRoot: root });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("listen failed");
    const origin = "http://127.0.0.1:" + addr.port;
    const base = origin + "/api/baselines";
    const headers = { "content-type": "application/json", "x-ranxin-action": "task-queue-command", "x-ranxin-queue": queueIdentity(root) };
    const cmd = (args: string[], extra = {}) => fetch(base + "/queue-command", {
      method: "POST", headers: { ...headers, ...extra }, body: JSON.stringify({ args }),
    });
    const controller = new AbortController();
    try {
      expect((await cmd(["list"], { origin })).status).toBe(403);
      expect((await cmd(["list"], { "x-ranxin-queue": "wrong" })).status).toBe(403);
      const stream = await fetch(base + "/activity-events", { signal: controller.signal });
      const reader = stream.body!.getReader();
      expect(new TextDecoder().decode((await reader.read()).value)).toContain("event: queue");
      expect((await cmd(["add", "block", "占用", "scripts"])).status).toBe(200);
      expect(new TextDecoder().decode((await reader.read()).value)).toContain("event: queue");
      expect((await cmd(["claim", "block", "alice"])).status).toBe(200);
      expect((await cmd(["add", "waiting", "等待", "scripts/file.ts"])).status).toBe(200);
      let received = false;
      const wait = cmd(["claim", "waiting", "bob", "--wait", "--timeout-seconds", "8"]).then((r) => { received = true; return r; });
      await Bun.sleep(120);
      expect(received).toBe(false);
      expect((await cmd(["done", "block", "alice"])).status).toBe(200);
      expect((await wait).status).toBe(200);
      const id = "user-" + crypto.randomUUID();
      const add = await fetch(base + "/user-tasks", {
        method: "POST", headers: { "content-type": "application/json", origin, "x-ranxin-action": "user-task" },
        body: JSON.stringify({ id, title: "用户任务", input: "测试输入" }),
      });
      expect(add.status).toBe(201);
      const results = await Promise.all([cmd(["claim-user",id,"a","--read-only"]),cmd(["claim-user",id,"b","--read-only"])]);
      expect(results.map((r) => r.status).sort()).toEqual([200,400]);
      expect((await (await fetch(base + "/activity")).json()).tasks.find((t: {id:string}) => t.id === id).status).toBe("active");
      expect(readdirSync(join(root,"workbench",".local","task-queue"))).toEqual(["000000000001.json"]);
    } finally {
      controller.abort();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }), 15000);
