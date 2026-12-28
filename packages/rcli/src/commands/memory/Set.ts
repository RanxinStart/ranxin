import { BaseCommand } from "../../base/BaseCommand";
import { Args } from "@oclif/core";
import { cyan } from "picocolors";
import { TModuleConfig, useLocalConfig } from "../../utils/localConfig";
import clipboard from "../../utils/clipboard";

export default class MemorySet extends BaseCommand {
  static description = "存储一条 memory（从剪切板读取内容）";
  static args = {
    name: Args.string({
      required: true,
      description: "memory 名称",
    }),
  };

  async run() {
    const { args } = await this.parse(MemorySet);
    const config = useLocalConfig("memory") as TModuleConfig<"memory">;

    let value: string;
    try {
      value = clipboard.readSync();
    } catch {
      this.fail("读取剪切板失败，当前剪切板可能包含非文本内容（如图片）");
      return;
    }

    if (!value) {
      this.warn("剪切板为空，请先复制文本内容后再执行");
      return;
    }

    this.info(`从剪切板读取到 ${value.length} 个字符`);

    const existing = config.items.find((item) => item.key === args.name);
    if (existing) {
      existing.value = value;
      this.success(`已更新 memory：${cyan(args.name)}`);
    } else {
      config.items.push({ key: args.name, value });
      this.success(`已存储 memory：${cyan(args.name)}`);
    }
  }
}
