import { resolve } from "node:path";
import { runTask } from "./task-queue.mts";

const args = process.argv.slice(2);
if (args[0] === "--") args.shift();
if (args[0] === "--help") {
  console.log(
    [
      "bun run ai:task add <ID> <本地标题> <路径...|--read-only> --display <工作台短标题> --summary <任务简述>",
      "bun run ai:task assign|claim|release|recover|cancel <ID> <代理>",
      "bun run ai:task renew <ID> <代理> [--display <工作台短标题>] [--summary <进展>]",
      "bun run ai:task done <ID> <代理> --summary <实际处理结果>",
      "只读任务不占写入路径、不建基线。短标题和简述可见，不含路径、凭证或私密内容。",
      "bun run ai:task next <代理>",
      "bun run ai:task list|coverage",
      "bun run ai:task history [ID]",
    ].join("\n"),
  );
} else {
  try {
    console.log(JSON.stringify(await runTask(resolve(import.meta.dir, ".."), args), null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "任务操作失败");
    process.exitCode = 1;
  }
}
