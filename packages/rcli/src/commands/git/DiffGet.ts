import BaseCommand from "../../base/BaseCommand";
import { Args, Flags } from "@oclif/core";
import { copyFileSync, lstatSync, mkdirSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve, sep, isAbsolute } from "node:path";
import { git } from "./utils";

function inside(parent: string, path: string) {
  const rel = relative(parent, path);
  return rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}

export default class DiffGet extends BaseCommand {
  static description = "按提交差异备份当前工作区的文件，忽略已删除文件";
  static args = {
    commitA: Args.string({ required: true, description: "起始提交或单次提交" }),
    commitB: Args.string({ description: "可选的结束提交" }),
  };
  static flags = {
    output: Flags.string({ char: "o", default: "backup", description: "备份目录" }),
  };

  async run() {
    const {
      args: { commitA, commitB },
      flags,
    } = await this.parse(DiffGet);
    let root: string, output: string;
    try {
      root = realpathSync(git(process.cwd(), ["rev-parse", "--show-toplevel"]).trimEnd());
      const rev = (ref: string) =>
        git(root, ["rev-parse", "--verify", "--end-of-options", ref + "^{commit}"]).trim();
      const range = commitB
        ? ["diff", rev(commitA), rev(commitB)]
        : ["show", "--format=", rev(commitA)];
      output = git(root, [...range, "-z", "--name-only", "--diff-filter=ACMR", "--"]);
    } catch {
      this.fail("获取 Git 文件列表失败，请检查仓库和提交");
    }
    const files = new Set(output.split("\0").filter(Boolean));
    if (!files.size) return this.info("未找到变动的文件。");
    mkdirSync(resolve(flags.output), { recursive: true });
    const dest = realpathSync(flags.output);
    let copied = 0;
    for (const file of files) {
      const src = join(root, file);
      const target = join(dest, file);
      try {
        const stat = lstatSync(src, { throwIfNoEntry: false });
        if (!stat?.isFile() || !inside(root, realpathSync(src))) {
          this.warn("当前工作区缺少普通文件，跳过：" + file);
          continue;
        }
        mkdirSync(dirname(target), { recursive: true });
        const existing = lstatSync(target, { throwIfNoEntry: false });
        if (
          !inside(dest, realpathSync(dirname(target))) ||
          (existing &&
            (!existing.isFile() ||
              existing.nlink > 1 ||
              realpathSync(target) === realpathSync(src)))
        ) {
          this.fail("备份目标无效：" + file);
        }
        copyFileSync(src, target);
        copied++;
      } catch {
        this.fail("备份文件失败：" + file);
      }
    }
    this.success("已备份 " + copied + " 个文件到 " + dest);
  }
}
