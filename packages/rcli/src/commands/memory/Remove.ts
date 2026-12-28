import { BaseCommand } from "../../base/BaseCommand";
import { Args } from "@oclif/core";
import { prompt } from "enquirer";
import { cyan } from "picocolors";
import { TModuleConfig, useLocalConfig } from "../../utils/localConfig";

export default class MemoryRemove extends BaseCommand {
  static description = "从 memory 中模糊匹配并删除";
  static args = {
    keyword: Args.string({
      description: "模糊匹配关键词",
      required: false,
    }),
  };

  async run() {
    const { args } = await this.parse(MemoryRemove);
    const config = useLocalConfig("memory") as TModuleConfig<"memory">;

    if (config.items.length === 0) {
      this.warn("memory 为空");
      return;
    }

    const keyword = args.keyword || "";
    const matched = keyword
      ? config.items.filter((item) => item.key.includes(keyword))
      : config.items;

    if (matched.length === 0) {
      this.warn(`未找到匹配 "${keyword}" 的 memory`);
      return;
    }

    let toRemove: string[];

    if (matched.length === 1) {
      toRemove = [matched[0].key];
    } else {
      const result = await prompt<{ keys: string[] }>({
        type: "multiselect",
        name: "keys",
        message: "选择要删除的 memory（空格选择，回车确认）：",
        choices: matched.map((item) => item.key),
      });
      if (!result.keys || result.keys.length === 0) return;
      toRemove = result.keys;
    }

    config.items = config.items.filter((item) => !toRemove.includes(item.key));
    this.success(`已删除 ${toRemove.length} 条 memory：`);
    toRemove.forEach((key) => this.log(`  - ${cyan(key)}`));
  }
}
