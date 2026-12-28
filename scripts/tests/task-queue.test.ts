import { expect, setSystemTime, test } from "bun:test";
import { execFileSync, spawn } from "node:child_process";
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { saveCheckResult } from "../check-results.mts";
import {
  addFollowUpTask,
  addUserTask,
  claimForBaseline,
  closeExpiredTask,
  migrateTaskStore,
  confirmUserTasks,
  editUserTask,
  inScope,
  listPendingUserTaskOrder,
  listTasks,
  readUserTaskInput,
  runTask,
  setUserTaskOrder,
} from "../task-queue.mts";

async function repo(check: (root: string) => Promise<void>) {
  const root = mkdtempSync(join(tmpdir(), "rx-queue-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync(
      "git",
      [
        "-c",
        "user.name=test",
        "-c",
        "user.email=test@example.invalid",
        "commit",
        "--allow-empty",
        "-qm",
        "test",
      ],
      { cwd: root },
    );
    writeFileSync(join(root, "projects.json"), "{}");
    await check(root);
  } finally {
    setSystemTime();
    rmSync(root, { recursive: true, force: true });
  }
}

test("manual queue cancellation rejects active work and keeps the journal", () =>
  repo(async (root) => {
    const task = (...args: string[]) => runTask(root, args);
    await task("add", "target", "目标", "--read-only");
    await task("add", "other", "另一个", "--read-only");
    await task("claim", "other", "agent");
    await expect(task("cancel-queued", "target")).rejects.toThrow("还有任务在执行");
    await expect(task("cancel-queued", "other")).rejects.toThrow("仍在排队");
    expect(await task("history", "target")).toHaveLength(1);
    await task("done", "other", "agent");
    expect(await task("cancel-queued", "target")).toMatchObject({
      action: "cancel",
      actor: "local",
      entry: { status: "cancelled" },
    });
    await expect(task("cancel-queued", "target")).rejects.toThrow("仍在排队");
    expect(await task("history", "target")).toHaveLength(2);
  }));

for (const sqlite of [false, true]) {
  test("expired user closure is atomic and retains history " + (sqlite ? "SQLite" : "legacy"), () =>
    repo(async (root) => {
      if (sqlite) await migrateTaskStore(root);
      const task = (...args: string[]) => runTask(root, args);
      const start = new Date("2026-12-01T00:00:00.000Z").getTime();
      setSystemTime(new Date(start));
      await task("add", "a", "待关闭", "apps/test");
      await task("claim", "a", "owner");
      const initial = (await listTasks(root))[0];
      const close = (status: "done" | "cancelled", expectedUpdatedAt = initial.updatedAt) =>
        closeExpiredTask(root, "a", { status, expectedUpdatedAt });
      await expect(close("done")).rejects.toThrow("租约到期");
      setSystemTime(new Date(start + 7200_000));
      const results = await Promise.allSettled([close("done"), close("cancelled")]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
      const closed = (await listTasks(root))[0];
      expect(["done", "cancelled"]).toContain(closed.status);
      expect(closed.owner).toBe("owner");
      expect(closed.baseline).toBe(initial.baseline);
      expect(closed.leaseUntil).toBeNull();
      expect(closed.updatedAt > initial.updatedAt).toBe(true);
      expect(closed.check).toBeNull();
      expect(closed.covered).toBe(false);
      expect(closed.manualClosure).toEqual({ source: "user", reason: "lease-expired" });
      const history = await task("history", "a");
      expect(history).toHaveLength(3);
      expect(history).toMatchObject([{}, {}, {
        action: closed.status === "done" ? "done" : "cancel",
        actor: "local",
        entry: { owner: "owner", manualClosure: { source: "user", reason: "lease-expired" } },
      }]);
      for (const action of ["renew", "done", "release", "cancel"])
        await expect(task(action, "a", "owner")).rejects.toThrow("未处于进行中");
      await task("add", "b", "竞态", "apps/test");
      await task("claim", "b", "owner");
      const before = (await listTasks(root)).find((t) => t.id === "b")!;
      setSystemTime(new Date(start + 14400_000));
      const race = await Promise.allSettled([
        task("renew", "b", "owner"),
        closeExpiredTask(root, "b", { status: "cancelled", expectedUpdatedAt: before.updatedAt }),
      ]);
      expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const current = (await listTasks(root)).find((t) => t.id === "b")!;
      if (current.status === "active") {
        expect(current.leaseUntil! > new Date().toISOString()).toBe(true);
        expect(current.manualClosure).toBeUndefined();
      } else {
        expect(current.status).toBe("cancelled");
        expect(current.manualClosure?.source).toBe("user");
      }
    }));
}

test("allocation, case-independent path boundaries, next, handoff and terminal states", () =>
  repo(async (root) => {
    const task = (...args: string[]) => runTask(root, args);
    expect(await listTasks(root)).toEqual([]);
    await task("add", "a", "模块", "apps/ranxin-view");
    await task("assign", "a", "alice");
    await expect(task("claim", "a", "bob")).rejects.toThrow("其他代理");
    await task("add", "b", "子目录", "APPS\\Ranxin-view\\WEB");
    await task("add", "c", "同前缀", "apps/ranxin-view2");
    await task("claim", "a", "alice");
    await expect(task("claim", "b", "bob")).rejects.toThrow("路径冲突");
    await task("next", "bob");
    const [a, b, c] = await listTasks(root);
    expect(a.baseline).toStartWith("queue-");
    expect(b.conflicts).toEqual(["a"]);
    expect(c.owner).toBe("bob");
    const result = saveCheckResult(root, {
      source: "baseline",
      baseline: a.baseline!,
      origin: "local",
      status: "failed",
      exitCode: 1,
      fileCount: 1,
      checks: [{ project: "apps/ranxin-view", status: "failed", reason: "检查失败", exitCode: 1 }],
    });
    expect((await listTasks(root))[0].check).toEqual({
      id: result.id,
      at: result.at,
      status: "failed",
    });
    expect((await listTasks(root))[2].check).toBeNull();
    expect((await listTasks(root))[0].covered).toBe(false);
    expect(await claimForBaseline(root, c.baseline!)).toEqual({ id: "c", paths: c.paths });
    saveCheckResult(root, {
      source: "baseline",
      baseline: c.baseline!,
      origin: "local",
      status: "passed",
      fileCount: 1,
      exitCode: 0,
      checks: [{ project: "apps/ranxin-view2", status: "passed", reason: "检查通过", exitCode: 0 }],
      evidence: { taskId: "c", matchedFiles: 1, checkIndexes: [0] },
    });
    expect(await task("coverage")).toMatchObject({
      total: 3,
      checked: 1,
      tasks: [
        { id: "a", covered: false },
        { id: "b", covered: false },
        { id: "c", covered: true },
      ],
    });
    await expect(task("release", "a", "bob")).rejects.toThrow("其他代理");
    await task("release", "a", "alice");
    await task("claim", "b", "bob");
    expect((await listTasks(root))[0].conflicts).toEqual(["b"]);
    await task("done", "b", "bob");
    await task("claim", "a", "bob");
    expect((await listTasks(root))[0].baseline).not.toBe(a.baseline);
    expect(await claimForBaseline(root, a.baseline!)).toEqual({ id: "a", paths: a.paths });
    expect((await listTasks(root))[0].check).toBeNull();
    await task("cancel", "a", "bob");
    await expect(task("claim", "a", "bob")).rejects.toThrow("排队");
    await expect(task("next", "bob")).rejects.toThrow("没有可领取");
  }));

test("a separate waiting process wakes on completion and claims the requested task", () =>
  repo(async (root) => {
    await runTask(root, ["add", "blocker", "先执行", "src"]);
    await runTask(root, ["add", "next-task", "等待执行", "src/sub"]);
    await runTask(root, ["claim", "blocker", "alice"]);
    const module = pathToFileURL(join(import.meta.dir, "../task-queue.mts")).href;
    const child = spawn(process.execPath, ["-e", `
      import { runTask } from ${JSON.stringify(module)};
      const waiting = runTask(
        process.argv[1], ["claim", "next-task", "bob", "--wait", "--timeout-seconds", "7"],
        () => console.error("waiting"),
      );
      console.log(JSON.stringify(await waiting));
    `, root], { windowsHide: true });
    const exit = new Promise<number | null>((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    const first = new Promise<void>((resolve, reject) => {
      child.stderr.once("data", (line) => String(line).trim() === "waiting" ? resolve() : reject(new Error(String(line))));
      child.once("error", reject);
      child.once("exit", () => reject(new Error("waiter exited before starting")));
    });
    try {
      await first;
      // The subprocess reports waiting only after the watcher is installed and a conflict is seen.
      expect(child.exitCode).toBeNull();
      expect((await listTasks(root)).find((row) => row.id === "next-task")?.status).toBe("queued");
      await runTask(root, ["done", "blocker", "alice"]);
      expect(await exit).toBe(0);
      expect(JSON.parse(output)).toMatchObject({ action: "claim", entry: { id: "next-task", owner: "bob", status: "active" } });
    } finally {
      if (child.exitCode === null) child.kill();
      await exit.catch(() => {});
    }
  }), 10000);

test("wait timeouts and invalid or terminal tasks do not change the queue", () =>
  repo(async (root) => {
    const task = (...args: string[]) => runTask(root, args);
    await task("add", "main", "正在执行", "src");
    await task("add", "blocked", "排队", "src");
    await task("claim", "main", "alice");
    await expect(task("claim", "blocked", "bob", "--wait", "--timeout-seconds", "0")).rejects.toThrow("用法");
    await expect(task("claim", "missing", "bob", "--wait")).rejects.toThrow("未找到任务");
    await expect(task("claim", "blocked", "bob", "--wait", "--timeout-seconds", "1")).rejects.toThrow("等待领取超时");
    expect((await listTasks(root)).find((row) => row.id === "blocked")?.status).toBe("queued");
    await task("cancel", "blocked", "bob");
    await expect(task("claim", "blocked", "bob", "--wait")).rejects.toThrow("仅排队");
  }));

test("workbench labels are opt-in, validated and preserved across claims and renewal", () =>
  repo(async (root) => {
    const task = (...args: string[]) => runTask(root, args);
    for (const invalid of [
      "",
      " ",
      "x".repeat(49),
      "apps/hidden",
      "C:\\Users\\private",
      "token=secret",
      "sk-abcdefghijklmn",
      "Bearer sensitive",
      "task\nnext",
      "内容\u202E反转",
    ])
      await expect(task("add", "a", "private", "src", "--display", invalid)).rejects.toThrow();
    await expect(task("add", "a", "private", "src", "--display")).rejects.toThrow();
    await expect(task("add", "a", "private", "--display", "无范围")).rejects.toThrow();
    await expect(task("add", "a", "private", "src", "--display", "新任务", "lib")).rejects.toThrow();
    expect(await listTasks(root)).toEqual([]);
    await task("add", "a", "private", "src", "lib", "--display", " 检查工作动态 ");
    await task("claim", "a", "alice");
    const [active] = await listTasks(root);
    expect(active).toMatchObject({
      paths: ["src", "lib"],
      title: "private",
      displayName: "检查工作动态",
      status: "active",
    });
    await expect(task("renew", "a", "bob", "--display", "接管")).rejects.toThrow("其他代理");
    await task("renew", "a", "alice", "--display", "验证工作动态");
    await task("done", "a", "alice");
    expect((await listTasks(root))[0]).toMatchObject({
      status: "done",
      baseline: active.baseline,
      displayName: "验证工作动态",
      title: "private",
    });
  }));

test("read-only tasks coexist with writers, keep summaries and never create a baseline", () =>
  repo(async (root) => {
    const task = (...args: string[]) => runTask(root, args);
    await task("add", "writer", "修改", ".");
    await task("claim", "writer", "alice");
    await expect(task("add", "bad", "问答", "src", "--read-only")).rejects.toThrow();
    await task("add", "question", "内部标题", "--read-only", "--summary", "解释星环位置", "--display", "说明星环");
    await task("claim", "question", "bob");
    expect((await listTasks(root))[1]).toMatchObject({
      readOnly: true, paths: [], baseline: null, status: "active", summary: "解释星环位置",
    });
    await task("renew", "question", "bob", "--summary", "核对星环轮廓");
    await expect(task("done", "question", "alice", "--summary", "接管")).rejects.toThrow("其他代理");
    expect((await listTasks(root))[1]?.summary).toBe("核对星环轮廓");
    await task("done", "question", "bob", "--summary", "已说明星环轮廓。");
    expect((await listTasks(root))[1]).toMatchObject({ status: "done", summary: "已说明星环轮廓。" });
    expect(readdirSync(join(root, "workbench/.local/workspace"))).toHaveLength(1);
  }));

test("rejects invalid or repeated summaries without changing the journal", () =>
  repo(async (root) => {
    for (const value of ["", " ", "--read-only", "a".repeat(121), "apps/private", "token=hidden", "a\nb", "Bearer sensitive", "a\u202eb"]) {
      await expect(runTask(root, ["add", "id", "内部", "src", "--summary", value])).rejects.toThrow();
    }
    await expect(runTask(root, ["add", "id", "内部", "src", "--summary", "一", "--summary", "二"])).rejects.toThrow();
    expect(await listTasks(root)).toEqual([]);
  }));

test("claim attribution includes only the assigned path and its descendants", () => {
  const paths = ["apps/ranxin-view/web", "README.md"];
  expect(inScope("ranxin-view\\WEB\\index.ts", paths)).toBe(true);
  expect(inScope("readme.md", paths)).toBe(true);
  expect(inScope("apps/ranxin-view", paths)).toBe(false);
  expect(inScope("apps/ranxin-view/web2/index.ts", paths)).toBe(false);
  expect(inScope("apps/ranxin-view/web/../server", paths)).toBe(false);
  expect(inScope("scripts/job.ts", ["."])).toBe(true);
  expect(inScope("D:/outside", ["."])).toBe(false);
});

test("two real CLI processes contend for the same path and only one claim is published", () =>
  repo(async (root) => {
    await runTask(root, ["add", "first", "全仓", "."]);
    await runTask(root, ["add", "second", "文件", "src/index.ts"]);
    const module = JSON.stringify(pathToFileURL(join(import.meta.dir, "../task-queue.mts")).href);
    const contend = async (id: string) => {
      const code =
        "import {runTask} from " +
        module +
        "; await runTask(process.cwd(),['claim','" +
        id +
        "','agent']);";
      const child = Bun.spawn([process.execPath, "-e", code], { cwd: root, stderr: "pipe" });
      const error = await new Response(child.stderr).text();
      return { code: await child.exited, error };
    };
    const results = await Promise.all([contend("first"), contend("second")]);
    expect(results.filter((r) => r.code === 0)).toHaveLength(1);
    expect(results.find((r) => r.code !== 0)?.error).toContain("路径冲突");
    const tasks = await listTasks(root);
    expect(tasks.filter((t) => t.status === "active")).toHaveLength(1);
    expect(readdirSync(join(root, "workbench/.local/workspace"))).toHaveLength(1);
  }));

test("renew and explicit expiry recovery retain the previous owner and baseline in history", () =>
  repo(async (root) => {
    const task = (...args: string[]) => runTask(root, args);
    const start = Date.now();
    setSystemTime(new Date(start));
    await task("add", "a", "回收", "src");
    await task("claim", "a", "one");
    setSystemTime(new Date(start + 3600_000));
    await task("renew", "a", "one");
    setSystemTime(new Date(start + 7200_000));
    await expect(task("recover", "a", "coordinator")).rejects.toThrow("到期");
    setSystemTime(new Date(start + 10900_000));
    await expect(task("next", "two")).rejects.toThrow("没有可领取");
    await task("recover", "a", "coordinator");
    await task("next", "two");
    const history = await task("history", "a");
    expect(history[1].entry.owner).toBe("one");
    expect(history[3].actor).toBe("coordinator");
    expect(history[3].entry.baseline).toBe(history[1].entry.baseline);
    expect(history[4].entry.owner).toBe("two");
  }));

test("traversal, NTFS aliases, symlinks, hard links and damaged journals fail closed", () =>
  repo(async (root) => {
    const add = (path: string) => runTask(root, ["add", "a", "路径", path]);
    for (const path of [
      "../src",
      "src/../lib",
      "/path",
      "C:\\src",
      ".git",
      "a.",
      "a ",
      "a~1",
      ".env.local",
      "x:y",
      "CON",
      "src//file",
    ]) {
      await expect(add(path)).rejects.toThrow();
    }
    mkdirSync(join(root, "real"));
    symlinkSync(join(root, "real"), join(root, "alias"), "junction");
    linkSync(join(root, "projects.json"), join(root, "linked"));
    await expect(add("alias/file")).rejects.toThrow("链接");
    await expect(add("linked")).rejects.toThrow("链接");
    await add("pending/new.ts");
    const journal = join(root, "workbench/.local/task-queue");
    linkSync(
      join(journal, "000000000001.json"),
      join(journal, "dc1bed26-cd2b-4d4f-8923-a760ac933982.tmp"),
    );
    expect(await listTasks(root)).toHaveLength(1);
    symlinkSync(join(root, "real"), join(root, "pending"), "junction");
    await expect(runTask(root, ["claim", "a", "one"])).rejects.toThrow("链接");
    writeFileSync(join(root, "workbench/.local/task-queue/000000000003.json"), "{}");
    await expect(listTasks(root)).rejects.toThrow("不连续");
  }));

test("unassigned user tasks require explicit scope and only one worker can claim", () =>
  repo(async (root) => {
    const task = (...args: string[]) => runTask(root, args);
    const id = "user-" + crypto.randomUUID();
    const privateText = "原始输入\n不会出现在普通清单";
    await addUserTask(root, id, "用户待办", privateText);
    expect(await task("user-inbox")).toMatchObject([{ id, displayName: "用户待办" }]);
    expect(await task("user-input", id)).toEqual({ id, input: privateText });
    expect(JSON.stringify(await task("list"))).not.toContain(privateText);
    expect(JSON.stringify(await task("history", id))).not.toContain(privateText);
    await expect(task("next", "agent")).rejects.toThrow("没有可领取");
    await expect(task("assign", id, "agent")).rejects.toThrow("claim-user");
    await expect(task("claim", id, "agent")).rejects.toThrow("claim-user");
    await expect(task("claim-user", id, "agent")).rejects.toThrow("请提供");
    await task("add", "blocker", "占用", "scripts");
    await task("claim", "blocker", "agent");
    await expect(task("claim-user", id, "agent", "scripts/example.ts")).rejects.toThrow("路径冲突");
    expect(await task("user-inbox")).toMatchObject([{ id }]);
    await task("done", "blocker", "agent");
    const accepted = await Promise.allSettled([
      task("claim-user", id, "agent", "scripts/example.ts"),
      task("claim-user", id, "another", "scripts/example.ts"),
    ]);
    expect(accepted.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const entry = (await listTasks(root)).find((item) => item.id === id);
    expect(entry?.baseline).toStartWith("queue-");
    expect(await claimForBaseline(root, entry!.baseline!)).toEqual({ id, paths: ["scripts/example.ts"] });
    await task("done", id, entry!.owner);
    expect(await task("user-inbox")).toEqual([]);
    expect(await task("user-input", id)).toEqual({ id, input: privateText });
    const readonly = "user-" + crypto.randomUUID();
    await addUserTask(root, readonly, "只读", "核对已有结果");
    expect(await task("claim-user", readonly, "agent", "--read-only")).toMatchObject({
      entry: { readOnly: true, paths: [], baseline: null, status: "active" },
    });
  }));

test("pending user task order is adjustable while registration-order inbox stays unchanged", () =>
  repo(async (root) => {
    const task = (...args: string[]) => runTask(root, args);
    const first = "user-" + crypto.randomUUID();
    const second = "user-" + crypto.randomUUID();
    const third = "user-" + crypto.randomUUID();
    await addUserTask(root, first, "第一项", "先登记");
    await addUserTask(root, second, "第二项", "第二个");
    await addUserTask(root, third, "第三项", "第三个");
    expect(await task("user-inbox")).toMatchObject([{ id: first }, { id: second }, { id: third }]);
    expect(await listPendingUserTaskOrder(root)).toEqual([first, second, third]);
    expect(await setUserTaskOrder(root, [third, first, second])).toEqual({
      order: [third, first, second],
    });
    expect(await listPendingUserTaskOrder(root)).toEqual([third, first, second]);
    expect(await task("user-inbox")).toMatchObject([{ id: first }, { id: second }, { id: third }]);
    expect((await listTasks(root)).find((item) => item.id === third)).toMatchObject({
      status: "queued",
      owner: "",
    });
    const before = (await task("history")).length;
    await setUserTaskOrder(root, [third, first, second]);
    expect((await task("history")).length).toBe(before);
    const fourth = "user-" + crypto.randomUUID();
    await addUserTask(root, fourth, "第四项", "第四个");
    expect(await listPendingUserTaskOrder(root)).toEqual([third, first, second, fourth]);
    await expect(setUserTaskOrder(root, [third, first])).rejects.toThrow("已变化");
    await expect(
      setUserTaskOrder(root, [third, "user-" + crypto.randomUUID(), first, second, fourth]),
    ).rejects.toThrow("已变化");
    await expect(setUserTaskOrder(root, [third, third, first, second, fourth])).rejects.toThrow(
      "重复",
    );
    await expect(setUserTaskOrder(root, "bad")).rejects.toThrow("无效");
    expect(JSON.stringify(await task("history"))).not.toContain("先登记");
    await task("claim-user", third, "agent", "--read-only");
    expect(await listPendingUserTaskOrder(root)).toEqual([first, second, fourth]);
    await task("done", third, "agent", "--summary", "完成第三项");
    await task("cancel-queued", fourth);
    expect(await listPendingUserTaskOrder(root)).toEqual([first, second]);
  }));

test("drafts and pending items stay unclaimable, edits are versioned and follow-ups stay independent", () =>
  repo(async (root) => {
    const task = (...args: string[]) => runTask(root, args);
    const draftId = "user-" + crypto.randomUUID();
    const pendingId = "user-" + crypto.randomUUID();
    const queuedId = "user-" + crypto.randomUUID();
    await addUserTask(root, draftId, "灵感草稿", "先记一个灵感", { status: "draft" });
    await addUserTask(root, pendingId, "待确认需求", "补充后再排队", { status: "pending" });
    await addUserTask(root, queuedId, "直接排队", "立即进入收件箱");
    expect((await task("user-inbox") as { id: string }[]).map((item) => item.id)).toEqual([queuedId]);
    expect((await listTasks(root)).map((item) => [item.id, item.status])).toEqual([
      [draftId, "draft"],
      [pendingId, "pending"],
      [queuedId, "queued"],
    ]);
    expect(JSON.stringify(await task("list"))).not.toContain("先记一个灵感");
    for (const id of [draftId, pendingId]) {
      await expect(task("claim-user", id, "agent", "--read-only")).rejects.toThrow("排队中的用户任务");
      await expect(task("claim", id, "agent")).rejects.toThrow();
      await expect(task("assign", id, "agent")).rejects.toThrow();
    }
    await expect(task("next", "agent")).rejects.toThrow("没有可领取");
    expect(await readUserTaskInput(root, draftId)).toEqual({ id: draftId, input: "先记一个灵感" });
    const draft = (await listTasks(root)).find((item) => item.id === draftId)!;
    const edited = await editUserTask(root, draftId, {
      title: "灵感草稿",
      input: "补充后的完整需求",
      expectedUpdatedAt: draft.updatedAt,
      status: "pending",
    });
    expect(edited).toMatchObject({ id: draftId, status: "pending" });
    expect(edited.updatedAt > draft.updatedAt).toBe(true);
    expect(await readUserTaskInput(root, draftId)).toEqual({ id: draftId, input: "补充后的完整需求" });
    await expect(
      editUserTask(root, draftId, {
        title: "旧窗口",
        input: "覆盖",
        expectedUpdatedAt: draft.updatedAt,
      }),
    ).rejects.toThrow("已被更新");
    await expect(
      editUserTask(root, draftId, { title: "", input: "x", expectedUpdatedAt: edited.updatedAt }),
    ).rejects.toThrow("标题");
    expect(await confirmUserTasks(root, [draftId, pendingId])).toEqual({ ids: [draftId, pendingId] });
    const historyAfterConfirm = (await task("history")).length;
    expect(await confirmUserTasks(root, [draftId, pendingId])).toEqual({ ids: [draftId, pendingId] });
    expect((await task("history")).length).toBe(historyAfterConfirm);
    const inbox = (await task("user-inbox") as { id: string }[]).map((item) => item.id);
    expect(inbox).toEqual([draftId, pendingId, queuedId]);
    await task("claim-user", draftId, "agent", "--read-only");
    const claimed = (await listTasks(root)).find((item) => item.id === draftId)!;
    await expect(
      editUserTask(root, draftId, {
        title: "旧编辑",
        input: "覆盖已领取",
        expectedUpdatedAt: claimed.updatedAt,
      }),
    ).rejects.toThrow("已被领取");
    await expect(confirmUserTasks(root, [draftId])).rejects.toThrow("已被领取");
    const followId = "user-" + crypto.randomUUID();
    await expect(
      addFollowUpTask(root, queuedId, followId, "后续草稿", "基于原任务继续"),
    ).rejects.toThrow("只能从已完成任务");
    await task("claim-user", queuedId, "agent", "--read-only");
    await task("done", queuedId, "agent");
    const originalAfter = (await listTasks(root)).find((item) => item.id === queuedId)!;
    expect(originalAfter.status).toBe("done");
    expect(await addFollowUpTask(root, queuedId, followId, "后续草稿", "基于原任务继续")).toEqual({
      id: followId,
    });
    expect(await addFollowUpTask(root, queuedId, followId, "后续草稿", "基于原任务继续")).toEqual({
      id: followId,
    });
    expect((await task("history", followId)).length).toBe(1);
    expect(await readUserTaskInput(root, followId)).toEqual({ id: followId, input: "基于原任务继续" });
    expect((await listTasks(root)).find((item) => item.id === followId)).toMatchObject({
      source: "user",
      status: "draft",
      owner: "",
      paths: [],
    });
    expect((await task("user-inbox") as { id: string }[]).map((item) => item.id)).not.toContain(followId);
    expect((await listTasks(root)).find((item) => item.id === queuedId)).toMatchObject({
      status: "done",
      owner: "agent",
      updatedAt: originalAfter.updatedAt,
    });
  }));

test("user-add records confirmed discovery candidates as queued user tasks without claiming", () =>
  repo(async (root) => {
    const task = (...args: string[]) => runTask(root, args);
    const id = "user-" + crypto.randomUUID();
    const input = "依据：近期提交与未提交改动\n验收：可直接使用";
    expect(await task("user-add", id, "发现的新创意", input)).toEqual({ id });
    expect(await task("user-add", id, "发现的新创意", input)).toEqual({ id });
    expect((await task("history", id)).length).toBe(1);
    expect((await listTasks(root)).find((item) => item.id === id)).toMatchObject({
      source: "user",
      status: "queued",
      owner: "",
      displayName: "发现的新创意",
      baseline: null,
    });
    expect((await task("user-inbox") as { id: string }[]).map((item) => item.id)).toEqual([id]);
    expect(await task("user-input", id)).toEqual({ id, input });
    await expect(task("user-add", "bad-id", "标题", "输入")).rejects.toThrow("标识无效");
    await expect(task("user-add", "user-" + crypto.randomUUID(), "", "输入")).rejects.toThrow("标题");
    await expect(task("user-add", id)).rejects.toThrow("用法");
  }));
