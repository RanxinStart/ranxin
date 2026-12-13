import { BaseCommand } from "@/base/BaseCommand";
import { prompt } from "enquirer";
import { TModuleConfig, useLocalConfig } from "@/utils/localConfig";

export default class MemoryClear extends BaseCommand {
  static description = "清空所有 memory";

  async run() {
    const config = useLocalConfig("memory") as TModuleConfig<"memory">;

    if (config.items.length === 0) {
      this.warn("memory 已经为空");
      return;
    }

    const { confirm } = await prompt<{ confirm: string }>({
      type: "input",
      name: "confirm",
      message: `确认清空所有 memory（共 ${config.items.length} 条）？输入 yes 确认：`,
      initial: "",
    });

    if (confirm !== "yes") {
      this.warn("已取消清空操作");
      return;
    }

    config.items = [];
    this.success("已清空所有 memory");
  }
}
