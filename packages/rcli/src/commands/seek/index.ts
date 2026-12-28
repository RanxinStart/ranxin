import BaseCommand from "../../base/BaseCommand";
import { Args } from "@oclif/core";
import { prompt } from "enquirer";
import clipboard from "../../utils/clipboard";
import { cdCommand, findPackages } from "../../core/seek";

export default class Seek extends BaseCommand {
  static description = "寻找含有 package.json 的目录";
  static args = { target: Args.string({ default: "pkg", options: ["pkg"] }) };

  async run() {
    await this.parse(Seek);
    const paths = findPackages(process.cwd());
    if (!paths.length) return this.log("未找到 package.json");
    const dir =
      paths.length === 1
        ? paths[0]
        : (
            await prompt<{ path: string }>({
              type: "select",
              name: "path",
              message: "切换到路径",
              choices: paths,
            })
          ).path;
    if (dir) {
      const cmd = cdCommand(dir);
      clipboard.writeSync(cmd);
      this.success("已复制命令到剪切板: " + cmd);
    }
  }
}
