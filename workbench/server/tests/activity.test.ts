import { expect, setSystemTime, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveCheckResult } from "../../../scripts/check-results.mts";
import { listTasks, migrateTaskStore, runTask } from "../../../scripts/task-queue.mts";
import { discoverTasksInstruction, queueSummary } from "../../web/src/lib/aiTasks.ts";
import type { ActivityDto } from "../../web/src/types/aiTasks.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";

test("activity is local, read-only and shows conflicts, coverage gaps and stale execution records", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-activity-"));
  const server = createWorkbenchServer({ ...loadConfig(), repositoryRoot: root });
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  try {
    git("init", "-q");
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-qm",
      "initial",
    );
    writeFileSync(join(root, ".gitignore"), "workbench/.local/\n");
    writeFileSync(join(root, "projects.json"), "{}");
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("listen failed");
    const baseUrl = "http://127.0.0.1:" + addr.port + "/api/baselines";
    const url = baseUrl + "/activity";
    expect(await (await fetch(url)).json()).toEqual({
      tasks: [],
      results: [],
      invalid: 0,
      userOrder: [],
    });
    expect((await fetch(url, { method: "POST" })).status).toBe(404);
    await runTask(root, ["add", "first", "private-text", "apps/private-text"]);
    await runTask(root, ["claim", "first", "worker1"]);
    await runTask(root, ["add", "second", "private-text", "apps", "--display", "整理工作动态"]);
    const queue = await (await fetch(url)).json();
    expect(queue.tasks[0]).not.toHaveProperty("displayName");
    expect(queue.tasks[0]).not.toHaveProperty("summary");
    expect(queue.tasks.map((task: { updatedAt: string }) => task.updatedAt)).toEqual(
      (await listTasks(root)).map((task) => task.updatedAt),
    );
    expect(queue.tasks[1].displayName).toBe("整理工作动态");
    expect(queue.tasks[1].conflicts).toEqual(["first"]);
    await runTask(root, [
      "renew",
      "first",
      "worker1",
      "--display",
      "更新任务登记",
      "--summary",
      "验证任务简述",
    ]);
    const renewed = await (await fetch(url)).json();
    expect(renewed.tasks[0].displayName).toBe("更新任务登记");
    expect(renewed.tasks[0].summary).toBe("验证任务简述");
    expect(renewed.tasks[0].updatedAt).toBe((await listTasks(root))[0]?.updatedAt);
    expect(renewed.tasks[1].updatedAt).toBe(queue.tasks[1].updatedAt);
    expect(renewed.tasks[0].baseline).toBe(queue.tasks[0].baseline);
    expect(JSON.stringify(renewed)).not.toContain("private-text");
    const baseline = queue.tasks[0].baseline;
    const report = await (await fetch(baseUrl + "?base=" + baseline)).json();
    expect(report.recorded.before).toBe(2);
    expect(report.recorded.after).toBe(2);
    expect(report.coverage.before.metadataOnly).toBe(0);
    const old = saveCheckResult(root, {
      origin: "local",
      source: "baseline",
      baseline,
      to: "a".repeat(40),
      fileCount: 2,
      status: "partial",
      exitCode: 1,
      checks: [
        {
          project: "scripts",
          status: "passed",
          reason: "private-text",
          exitCode: 0,
          step: { args: ["bun", "run", "workspace:test"] },
        },
        { project: "apps/ui", status: "uncovered", reason: "未配置检查命令" },
        { project: "clients/ui", status: "unavailable", reason: "平台不支持" },
      ],
    });
    saveCheckResult(root, {
      origin: "imported",
      source: "commits",
      to: git("rev-parse", "HEAD"),
      from: "b".repeat(40),
      fileCount: 1,
      status: "failed",
      exitCode: 1,
      checks: [{ project: "scripts", status: "failed", reason: "private-text", exitCode: 2 }],
    });
    saveCheckResult(root, {
      origin: "local",
      source: "commits",
      fileCount: 0,
      status: "error",
      exitCode: 1,
      checks: [],
      errorCode: "invalid-scope",
    });
    writeFileSync(join(root, "workbench/.local/check-results/broken.json"), "private-text");
    const response = await fetch(url);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body.invalid).toBe(1);
    expect(JSON.stringify(body)).not.toContain("private-text");
    expect(body.tasks[0].checkId).toBe(old.id);
    expect(body.tasks[0].coverage).toBe("unknown");
    expect(body.tasks[1].coverage).toBe("none");
    expect(body.results.find((r: { id: string }) => r.id === old.id).checks[0].action).toBe(
      "workspace:test",
    );
    expect(body.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ origin: "imported", freshness: "same", status: "failed" }),
        expect.objectContaining({ freshness: "stale", status: "partial" }),
        expect.objectContaining({
          freshness: "unknown",
          status: "error",
          errorCode: "invalid-scope",
        }),
      ]),
    );
    writeFileSync(join(root, "workbench/.local/task-queue/000000000001.json"), "private-text");
    const error = await fetch(url);
    expect(error.status).toBe(503);
    expect(await error.text()).not.toContain("private-text");
  } finally {
    server.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("two simultaneous claims in one project count only the changed task, even when both checks pass", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-coverage-"));
  const server = createWorkbenchServer({ ...loadConfig(), repositoryRoot: root });
  try {
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=test@example.invalid",
        "commit",
        "--allow-empty",
        "-qm",
        "initial",
      ],
      { cwd: root },
    );
    writeFileSync(join(root, ".gitignore"), "workbench/.local/\n");
    writeFileSync(join(root, "projects.json"), JSON.stringify({ "packages/demo": [1, "Demo"] }));
    mkdirSync(join(root, "packages/demo"), { recursive: true });
    writeFileSync(
      join(root, "packages/demo/package.json"),
      JSON.stringify({ scripts: { check: "bun --version" } }),
    );
    for (const id of ["a", "b"]) {
      await runTask(root, ["add", id, id, `packages/demo/${id}.ts`]);
      await runTask(root, ["claim", id, `worker-${id}`]);
    }
    writeFileSync(join(root, "packages/demo/b.ts"), "export {};");
    const moduleUrl = new URL("../../../scripts/check-plan.ts", import.meta.url);
    const child = `
      import { checkChanged } from ${JSON.stringify(moduleUrl.href)};
      import { readFileSync } from "node:fs";
      await checkChanged(process.cwd(), JSON.parse(readFileSync("projects.json","utf8")), [],
        ["--since", process.argv.at(-1), "--json"], () => { throw new Error("unexpected graph read") });
    `;
    for (const task of await listTasks(root)) {
      const summary = JSON.parse(
        execFileSync(process.execPath, ["-e", child, task.baseline ?? ""], {
          cwd: root,
          encoding: "utf8",
        }),
      );
      expect(summary.status).toBe("passed");
      expect(summary.fileCount).toBe(1);
    }
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("listen failed");
    const response = await fetch(`http://127.0.0.1:${addr.port}/api/baselines/activity`);
    expect(response.status).toBe(200);
    const data: ActivityDto = await response.json();
    expect(data.tasks.map((task) => [task.id, task.coverage])).toEqual([
      ["a", "outside"],
      ["b", "executed"],
    ]);
    expect(queueSummary(data)).toEqual({ total: 2, active: 2, conflicting: 0, checked: 1 });
    expect(data.results.find((r) => r.evidence?.taskId === "a")?.evidence?.checkIndexes).toEqual(
      [],
    );
    expect(data.results.find((r) => r.evidence?.taskId === "b")?.evidence?.checkIndexes).toEqual([
      0,
    ]);
  } finally {
    server.close();
    rmSync(root, { recursive: true, force: true });
  }
}, 15000);

test("expired task closure HTTP endpoint requires user origin, version and expired active lease", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-expired-api-"));
  const server = createWorkbenchServer({ ...loadConfig(), repositoryRoot: root });
  try {
    await migrateTaskStore(root);
    const start = new Date("2026-12-01T00:00:00.000Z").getTime();
    setSystemTime(new Date(start));
    await runTask(root, ["add", "cancel-me", "测试取消", "--read-only"]);
    await runTask(root, ["claim", "cancel-me", "old-agent"]);
    await runTask(root, ["add", "done-me", "测试完成", "--read-only"]);
    await runTask(root, ["claim", "done-me", "old-agent"]);
    const [cancel, done] = await listTasks(root);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("listen failed");
    const origin = "http://127.0.0.1:" + addr.port;
    const base = origin + "/api/baselines";
    const headers = {
      Origin: origin,
      "content-type": "application/json",
      "x-ranxin-action": "user-task",
    };
    const post = (id: string, body: unknown, override: Record<string, string> = {}) =>
      fetch(base + "/user-tasks/" + id + "/close-expired", {
        method: "POST",
        headers: { ...headers, ...override },
        body: JSON.stringify(body),
      });
    const cancelRequest = { status: "cancelled", expectedUpdatedAt: cancel.updatedAt };
    expect(
      (await post(cancel.id, cancelRequest, { Origin: "http://localhost:23601" })).status,
    ).toBe(403);
    expect((await post(cancel.id, cancelRequest, { "x-ranxin-action": "" })).status).toBe(403);
    expect((await post(cancel.id, { ...cancelRequest, owner: "fake" })).status).toBe(400);
    expect((await post(cancel.id, { ...cancelRequest, status: "active" })).status).toBe(400);
    expect((await post(cancel.id, cancelRequest)).status).toBe(409);
    setSystemTime(new Date(start + 7200_000));
    expect(
      (
        await post(cancel.id, {
          ...cancelRequest,
          expectedUpdatedAt: new Date(start - 1).toISOString(),
        })
      ).status,
    ).toBe(409);
    expect((await post("unknown", cancelRequest)).status).toBe(404);
    const cancelled = await post(cancel.id, cancelRequest);
    expect(cancelled.status).toBe(200);
    expect(await cancelled.json()).toMatchObject({
      id: cancel.id,
      status: "cancelled",
      manualClosure: { source: "user", reason: "lease-expired" },
    });
    expect((await post(cancel.id, cancelRequest)).status).toBe(409);
    const completed = await post(done.id, { status: "done", expectedUpdatedAt: done.updatedAt });
    expect(completed.status).toBe(200);
    const activity = await (await fetch(base + "/activity")).json();
    expect(activity.tasks).toMatchObject([
      {
        id: cancel.id,
        status: "cancelled",
        owner: "old-agent",
        coverage: "none",
        leaseUntil: null,
        manualClosure: { source: "user", reason: "lease-expired" },
      },
      {
        id: done.id,
        status: "done",
        owner: "old-agent",
        coverage: "none",
        leaseUntil: null,
        manualClosure: { source: "user", reason: "lease-expired" },
      },
    ]);
    expect(activity.results).toEqual([]);
  } finally {
    setSystemTime();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  }
}, 15000);

test("user inbox only accepts local intake, preserves latest input and does not publish it in activity", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-inbox-api-"));
  const server = createWorkbenchServer({ ...loadConfig(), repositoryRoot: root });
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("listen failed");
    const origin = "http://127.0.0.1:" + addr.port;
    const url = origin + "/api/baselines/user-tasks";
    const id = "user-" + crypto.randomUUID();
    const input = "保留最新输入\n第二行 <b>纯文本</b>";
    const item = { id, title: "测试用户登记", input };
    const headers = {
      Origin: origin,
      "content-type": "application/json",
      "x-ranxin-action": "user-task",
    };
    const post = (body: unknown, overrides: Record<string, string> = {}) =>
      fetch(url, {
        method: "POST",
        headers: { ...headers, ...overrides },
        body: JSON.stringify(body),
      });
    expect((await post(item, { Origin: "http://localhost:23601" })).status).toBe(403);
    expect((await post(item, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post(item, { "x-ranxin-action": "" })).status).toBe(403);
    expect((await post({ ...item, owner: "worker1" })).status).toBe(400);
    expect((await post({ ...item, input: " " })).status).toBe(400);
    expect((await post({ ...item, input: "长".repeat(4001) })).status).toBe(400);
    expect((await post(item)).status).toBe(201);
    const retry = await post(item);
    expect(retry.status).toBe(201);
    expect(await retry.json()).toEqual({ id });
    expect((await post({ ...item, input: "不覆盖既有输入" })).status).toBe(409);
    const list = await (await fetch(origin + "/api/baselines/activity")).json();
    expect(list.tasks).toHaveLength(1);
    expect(list.tasks[0]).toMatchObject({
      id,
      source: "user",
      owner: "",
      status: "queued",
      pathCount: 0,
      baseline: null,
    });
    expect(list.tasks[0]).not.toHaveProperty("input");
    expect((await fetch(url + "/" + id)).status).toBe(403);
    expect(
      (await fetch(url + "/" + id, { headers: { ...headers, "sec-fetch-site": "cross-site" } }))
        .status,
    ).toBe(403);
    const read = await fetch(url + "/" + id, { headers });
    expect(read.headers.get("cache-control")).toBe("no-store");
    expect(await read.json()).toEqual({ id, input });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  }
});

test("user task order route validates local origin and persists priority without changing assignment", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-order-api-"));
  const server = createWorkbenchServer({ ...loadConfig(), repositoryRoot: root });
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("listen failed");
    const origin = "http://127.0.0.1:" + addr.port;
    const url = origin + "/api/baselines/user-tasks/order";
    const headers = {
      Origin: origin,
      "content-type": "application/json",
      "x-ranxin-action": "user-task",
    };
    const ids = ["a", "b", "c"].map(() => "user-" + crypto.randomUUID());
    for (const [index, id] of ids.entries()) {
      const created = await fetch(origin + "/api/baselines/user-tasks", {
        method: "POST",
        headers,
        body: JSON.stringify({ id, title: `待办 ${index}`, input: `输入 ${index}` }),
      });
      expect(created.status).toBe(201);
    }
    const put = (body: unknown, overrides: Record<string, string> = {}) =>
      fetch(url, {
        method: "PUT",
        headers: { ...headers, ...overrides },
        body: JSON.stringify(body),
      });
    expect(
      (await put({ order: [ids[2], ids[0], ids[1]] }, { Origin: "http://localhost:23601" })).status,
    ).toBe(403);
    expect((await put({ order: [ids[2], ids[0], ids[1]] }, { "x-ranxin-action": "" })).status).toBe(
      403,
    );
    expect(
      (await put({ order: [ids[2], ids[0], ids[1]] }, { "sec-fetch-site": "cross-site" })).status,
    ).toBe(403);
    expect((await put({ order: [ids[2], ids[0], ids[1]], extra: true })).status).toBe(400);
    expect((await put({ order: [ids[0], ids[0], ids[1]] })).status).toBe(400);
    expect((await put({ order: [ids[0], ids[1]] })).status).toBe(409);
    expect((await put({ order: [ids[2], ids[0], ids[1]] })).status).toBe(200);
    const activity = (await (
      await fetch(origin + "/api/baselines/activity")
    ).json()) as ActivityDto;
    expect(activity.userOrder).toEqual([ids[2], ids[0], ids[1]]);
    expect(activity.tasks.every((task) => task.status === "queued" && task.owner === "")).toBe(
      true,
    );
    const inbox = (await runTask(root, ["user-inbox"])) as { id: string }[];
    expect(inbox.map((item) => item.id)).toEqual(ids);
    const missingOrigin = await fetch(url, {
      method: "PUT",
      headers: { "content-type": "application/json", "x-ranxin-action": "user-task" },
      body: JSON.stringify({ order: ids }),
    });
    expect(missingOrigin.status).toBe(403);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  }
});

test("user task drafts, edits, batch confirm and follow-ups keep versions and local origin", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-draft-api-"));
  const server = createWorkbenchServer({ ...loadConfig(), repositoryRoot: root });
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("listen failed");
    const origin = "http://127.0.0.1:" + addr.port;
    const url = origin + "/api/baselines/user-tasks";
    const headers = {
      Origin: origin,
      "content-type": "application/json",
      "x-ranxin-action": "user-task",
    };
    const post = (target: string, body: unknown, overrides: Record<string, string> = {}) =>
      fetch(target, {
        method: "POST",
        headers: { ...headers, ...overrides },
        body: JSON.stringify(body),
      });
    const put = (target: string, body: unknown, overrides: Record<string, string> = {}) =>
      fetch(target, {
        method: "PUT",
        headers: { ...headers, ...overrides },
        body: JSON.stringify(body),
      });
    const activity = async () =>
      (await (await fetch(origin + "/api/baselines/activity")).json()) as ActivityDto;
    const taskById = async (id: string) => (await activity()).tasks.find((task) => task.id === id)!;
    const draftId = "user-" + crypto.randomUUID();
    const pendingId = "user-" + crypto.randomUUID();
    const queuedId = "user-" + crypto.randomUUID();
    expect(
      (await post(url, { id: draftId, title: "灵感", input: "原始灵感", status: "draft" })).status,
    ).toBe(201);
    expect(
      (await post(url, { id: pendingId, title: "待确认", input: "待确认需求", status: "pending" }))
        .status,
    ).toBe(201);
    expect((await post(url, { id: queuedId, title: "直接排队", input: "立即领取" })).status).toBe(
      201,
    );
    expect(
      (
        await post(url, {
          id: "user-" + crypto.randomUUID(),
          title: "坏",
          input: "x",
          status: "bad",
        })
      ).status,
    ).toBe(400);
    expect(
      (await (await fetch(origin + "/api/baselines/activity")).json()).tasks.map(
        (task: { status: string }) => task.status,
      ),
    ).toEqual(["draft", "pending", "queued"]);
    const inboxBefore = (await runTask(root, ["user-inbox"])) as { id: string }[];
    expect(inboxBefore.map((item) => item.id)).toEqual([queuedId]);
    const draft = await taskById(draftId);
    const editUrl = url + "/" + draftId;
    expect(
      (
        await put(
          editUrl,
          { title: "x", input: "y", expectedUpdatedAt: draft.updatedAt },
          { Origin: "" },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await put(editUrl, {
          title: "x",
          input: "y",
          expectedUpdatedAt: draft.updatedAt,
          status: "active",
        })
      ).status,
    ).toBe(400);
    const edited = await put(editUrl, {
      title: "灵感补充",
      input: "补充后的需求",
      expectedUpdatedAt: draft.updatedAt,
      status: "pending",
    });
    expect(edited.status).toBe(200);
    const editedBody = (await edited.json()) as { id: string; status: string; updatedAt: string };
    expect(editedBody).toMatchObject({ id: draftId, status: "pending" });
    expect(
      (
        await put(editUrl, {
          title: "旧窗口",
          input: "覆盖",
          expectedUpdatedAt: draft.updatedAt,
        })
      ).status,
    ).toBe(409);
    const read = await fetch(editUrl, { headers });
    expect(await read.json()).toEqual({ id: draftId, input: "补充后的需求" });
    const confirmUrl = url + "/confirm";
    expect((await post(confirmUrl, { ids: [draftId, pendingId] }, { Origin: "" })).status).toBe(
      403,
    );
    expect((await post(confirmUrl, { ids: [draftId, pendingId], extra: true })).status).toBe(400);
    expect((await post(confirmUrl, { ids: [draftId, draftId] })).status).toBe(400);
    expect((await post(confirmUrl, { ids: [draftId, pendingId] })).status).toBe(200);
    const historyAfterConfirm = ((await runTask(root, ["history"])) as unknown[]).length;
    expect((await post(confirmUrl, { ids: [draftId, pendingId] })).status).toBe(200);
    expect(((await runTask(root, ["history"])) as unknown[]).length).toBe(historyAfterConfirm);
    const inboxAfter = (await runTask(root, ["user-inbox"])) as { id: string }[];
    expect(inboxAfter.map((item) => item.id)).toEqual([draftId, pendingId, queuedId]);
    await runTask(root, ["claim-user", draftId, "worker", "--read-only"]);
    const claimed = await taskById(draftId);
    expect(claimed.status).toBe("active");
    expect(
      (
        await put(editUrl, {
          title: "旧编辑",
          input: "覆盖已领取",
          expectedUpdatedAt: claimed.updatedAt,
        })
      ).status,
    ).toBe(409);
    expect((await post(confirmUrl, { ids: [draftId] })).status).toBe(409);
    await runTask(root, ["claim-user", queuedId, "worker", "--read-only"]);
    await runTask(root, ["done", queuedId, "worker"]);
    const followId = "user-" + crypto.randomUUID();
    expect(
      (
        await post(url, {
          id: followId,
          title: "后续草稿",
          input: "继续完善",
          fromTaskId: pendingId,
        })
      ).status,
    ).toBe(409);
    const follow = await post(url, {
      id: followId,
      title: "后续草稿",
      input: "继续完善",
      fromTaskId: queuedId,
    });
    expect(follow.status).toBe(201);
    expect(await follow.json()).toEqual({ id: followId });
    expect(await taskById(followId)).toMatchObject({
      source: "user",
      status: "draft",
      owner: "",
      displayName: "后续草稿",
    });
    expect(await taskById(queuedId)).toMatchObject({ status: "done", owner: "worker" });
    expect(await (await fetch(url + "/" + followId, { headers })).json()).toEqual({
      id: followId,
      input: "继续完善",
    });
    expect(
      ((await runTask(root, ["user-inbox"])) as { id: string }[]).map((item) => item.id),
    ).not.toContain(followId);
    expect(
      (
        await post(url, {
          id: "user-" + crypto.randomUUID(),
          title: "错误后续",
          input: "x",
          fromTaskId: queuedId,
          status: "queued",
        })
      ).status,
    ).toBe(400);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  }
});

test("discovery instruction is directly reusable, numbered and records only confirmed picks", () => {
  const root = "D:/MY-Project/ranxin";
  const instruction = discoverTasksInstruction(root);
  expect(instruction).toContain(`仓库：${root}`);
  for (const source of [
    "近期 Git 提交",
    "未提交改动",
    "已完成任务的后续空间",
    "有效待办",
    "常用项目",
    "技术偏好",
    "明确放弃的方向",
  ])
    expect(instruction).toContain(source);
  expect(instruction).toContain("排除重复、已完成、已放弃和过时事项");
  for (const field of ["短标题", "依据", "预期收益", "估计工作量"])
    expect(instruction).toContain(field);
  expect(instruction).toContain("已有问题");
  expect(instruction).toContain("新创意");
  expect(instruction).toContain("按编号");
  expect(instruction).toContain("bun run ai:task user-add");
  expect(instruction).toContain("用户来源、排队、待分配");
  expect(instruction).toContain("不要自行录入、领取或执行");
  expect(instruction).not.toContain("claim-user");
});
