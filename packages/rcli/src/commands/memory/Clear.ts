import { BaseCommand } from "../../base/BaseCommand";
import { prompt } from "enquirer";
import { createInterface } from "node:readline";
import { TModuleConfig, useLocalConfig } from "../../utils/localConfig";

async function confirmClear(count: number) {
  const message = `确认清空所有 memory（共 ${count} 条）？输入 yes 确认：`;
  if (process.stdin.isTTY) {
    const { confirm } = await prompt<{ confirm: string }>({
      type: "input",
      name: "confirm",
      message,
      initial: "",
    });
    return confirm === "yes";
  }
  // Enquirer can close its readline interface twice when a pipe reaches EOF.
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  try {
    for await (const line of lines) return line === "yes";
    return false;
  } finally {
    lines.close();
  }
}

export default class MemoryClear extends BaseCommand {
  static description = "清空所有 memory";

  async run() {
    const config = useLocalConfig("memory") as TModuleConfig<"memory">;

    if (config.items.length === 0) {
      this.warn("memory 已经为空");
      return;
    }

    if (!(await confirmClear(config.items.length))) {
      this.warn("已取消清空操作");
      return;
    }

    config.items = [];
    this.success("已清空所有 memory");
  }
}
