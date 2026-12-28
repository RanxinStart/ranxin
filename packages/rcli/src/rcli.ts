import { run } from "@oclif/core";
import { COMMANDS } from "./commands";
import Dynamic from "./commands/index";

async function main(argv: string[]) {
  const [name] = argv;
  if (!name) {
    console.error("使用方式: rcli <命令> [参数]");
    process.exitCode = 1;
    return;
  }
  if (name.startsWith("-") || Object.hasOwn(COMMANDS, name)) {
    await run(argv, __dirname);
  } else {
    await Dynamic.run(argv, __dirname);
  }
}

main(process.argv.slice(2)).catch((err: unknown) => {
  const code = (err as { oclif?: { exit?: number } } | null)?.oclif?.exit ?? 1;
  if (code !== 0) console.error(err instanceof Error ? err.message : "命令已取消");
  process.exitCode = code;
});
