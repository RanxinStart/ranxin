import { BaseCommand } from "../../base/BaseCommand";
import { Args } from "@oclif/core";
import { prompt } from "enquirer";
import { cyan } from "picocolors";
import { TModuleConfig, useLocalConfig } from "../../utils/localConfig";
import clipboard from "../../utils/clipboard";

export default class MemoryGet extends BaseCommand {
  static description = "从 memory 中模糊匹配并获取值";
  static args = {
    keyword: Args.string({
      description: "模糊匹配关键词",
      required: false,
    }),
  };

  async run() {
    const { args } = await this.parse(MemoryGet);
    const config = useLocalConfig("memory") as TModuleConfig<"memory">;

    if (config.items.length === 0) {
      this.warn("memory 为空，请先使用 memory set 存储内容");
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

    let selectedKey: string;

    if (matched.length === 1) {
      selectedKey = matched[0].key;
    } else {
      const result = await prompt<{ key: string }>({
        type: "select",
        name: "key",
        message: "选择要获取的 memory：",
        choices: matched.map((item) => item.key),
      });
      if (!result.key) return;
      selectedKey = result.key;
    }

    const selectedItem = config.items.find((item) => item.key === selectedKey);
    if (!selectedItem) return;

    clipboard.writeSync(selectedItem.value);
    this.log(`${cyan(selectedItem.value)}`);
    this.success(`已复制到剪切板`);
  }
}
