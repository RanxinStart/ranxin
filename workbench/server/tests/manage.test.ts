import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { manage } from "../../scripts/manage.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";

test("AI manager restricts verbs, project revisions, service ownership and task updates", async () => {
  const base = mkdtempSync(join(tmpdir(), "rx-manage-"));
  const repo = join(base, "repo"),
    external = join(base, "outside"),
    own = join(repo, "projects", "demo");
  mkdirSync(own, { recursive: true });
  mkdirSync(external);
  writeFileSync(join(repo, "projects.json"), "{}");
  const server = createWorkbenchServer({ ...loadConfig(), repositoryRoot: repo });
  let id = "";
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("port");
    const run = async (op: string, input: Record<string, unknown> = {}) =>
      await manage(op, input, addr.port);
    const list = (await run("projects")) as { revision: string };
    const data = { dir: "projects/demo", name: "样例", revision: list.revision };
    const proc = Bun.spawn(
      [process.execPath, join(import.meta.dir, "../../scripts/manage.ts"), "project-register"],
      {
        stdin: new TextEncoder().encode(JSON.stringify(data)),
        stdout: "pipe",
        stderr: "pipe",
        env: { ...process.env, WORKBENCH_PORT: String(addr.port) },
      },
    );
    expect(await proc.exited).toBe(0);
    expect(JSON.parse(await new Response(proc.stdout).text()).entry.dir).toBe(data.dir);
    await expect(run("project-update", data)).rejects.toThrow();
    await expect(run("start")).rejects.toThrow();
    const entry = {
      kind: "watch",
      port: 38221,
      path: external,
      name: "临时服务",
      externalName: "外部项目",
    };
    await expect(run("service-add", { ...entry, command: "unknown" })).rejects.toThrow();
    await expect(run("service-add", { ...entry, path: own })).rejects.toThrow();
    const saved = (await run("service-add", entry)) as { id: string };
    id = saved.id;
    expect(JSON.stringify(await run("services"))).not.toContain("outside");
    await expect(run("service-remove", { id, port: 38222 })).rejects.toThrow();
    await run("service-remove", { id, port: 38221 });
    const task = (await run("task-create", {
      goal: "测试协作",
      owner: "本地 AI",
      project: data.dir,
      acceptance: "单测通过",
    })) as { id: string; revision: number };
    await run("task-update", { id: task.id, revision: task.revision, state: "cancelled" });
    await expect(
      run("task-update", { id: task.id, revision: task.revision, state: "todo" }),
    ).rejects.toThrow();
    const revision = ((await run("projects")) as { revision: string }).revision;
    await run("project-archive", { dir: data.dir, revision });
    expect(existsSync(own) && existsSync(external)).toBe(true);
  } finally {
    server.close();
    rmSync(base, { recursive: true, force: true });
  }
}, 15000);
