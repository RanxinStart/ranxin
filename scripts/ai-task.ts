import { resolve } from "node:path";
import { migrateTaskStore, runTask, TaskPathConflict } from "./task-queue.mts";
import { remoteQueue, RemoteQueueError } from "./task-queue-client.mts";
import { hasTaskSqlite } from "./task-store.mts";

const args = process.argv.slice(2);
if (args[0] === "--") args.shift();
if (args[0] === "--help") {
  console.log(
    [
      "bun run ai:task add <ID> <本地标题> <路径...|--read-only> --display <工作台短标题> --summary <任务简述>",
      "bun run ai:task assign|claim|release|recover|cancel <ID> <代理>",
      "bun run ai:task claim <ID> <代理> --wait [--timeout-seconds <1至86400>]",
      "等待模式只在路径冲突时监听队列变更，释放后重新尝试领取；默认等待 7200 秒，不自动回收其它任务。",
      "bun run ai:task renew <ID> <代理> [--display <工作台短标题>] [--summary <进展>]",
      "bun run ai:task done <ID> <代理> --summary <实际处理结果>",
      "只读任务不占写入路径、不建基线。短标题和简述可见，不含路径、凭证或私密内容。",
      "bun run ai:task user-inbox | user-input <ID>",
      "bun run ai:task user-add <ID> <短标题> <输入>   以用户来源录入排队，待分配",
      "bun run ai:task claim-user <ID> <代理> <路径...|--read-only>",
      "bun run ai:task cancel-queued <ID>   只在没有执行中任务时取消排队项，保留历史",
      "bun run ai:task next <代理>",
      "bun run ai:task list|coverage",
      "bun run ai:task migrate-sqlite   维护操作：先备份，暂停旧执行器，再迁移",
      "bun run ai:task history [ID]",
    ].join("\n"),
  );
} else {
  try {
    const root = resolve(import.meta.dir, "..");
    let result: unknown;
    if (args[0] === "migrate-sqlite") {
      if (args.length !== 1) throw new Error("用法：migrate-sqlite");
      result = await migrateTaskStore(root);
    } else if (hasTaskSqlite(root)) {
      if (args[0] === "claim" && args[3] === "--wait")
        console.error("已请求工作台领取；路径冲突时由工作台等待变更。");
      result = await remoteQueue(root, args);
    } else {
      result = await runTask(root, args, () => {
        console.error("路径暂被占用，已监听队列变更。领取成功或超时后命令会退出。");
      });
    }
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "任务操作失败");
    if ((error instanceof TaskPathConflict || (error instanceof RemoteQueueError && error.conflict)) && args[0] === "claim")
      console.error("可在领取命令末尾加 --wait，由队列变更唤醒，无需反复调用。");
    process.exitCode = 1;
  }
}
