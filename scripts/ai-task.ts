import { resolve } from "node:path";
import { runTask } from "./task-queue.mts";

const args = process.argv.slice(2);
if (args[0] === "--") args.shift();
if (args[0] === "--help") {
  console.log(
    [
      "bun run ai:task add <ID> <标题> <路径...>",
      "bun run ai:task assign|claim|renew|release|recover|done|cancel <ID> <代理>",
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
