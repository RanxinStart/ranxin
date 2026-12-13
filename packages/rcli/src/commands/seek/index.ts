import BaseCommand from "@/base/BaseCommand";
import { Args } from "@oclif/core";
import { statSync, readdirSync } from "fs";
import { resolve } from "path";
import { prompt } from "enquirer";
import clipboard from "@/utils/clipboard";
import { green, bold } from "picocolors";

const EXCLUDE_DIRS = ["node_modules", ".git", "dist", "build"];

async function findPkg(root = process.cwd()): Promise<string[]> {
  // TODO root的分段路径目录存在package.json, 以root分段路径为目录开始寻找
  const pkgPaths: string[] = [];
  function seekDirPkg(dirPath: string) {
    const files = readdirSync(dirPath);
    if (files.findIndex((name) => name === "package.json") !== -1) {
      pkgPaths.push(dirPath);
    }
    files
      .filter((name) => !EXCLUDE_DIRS.includes(name))
      .map((name) => resolve(dirPath, name))
      .filter((path) => statSync(path).isDirectory())
      .forEach((path) => seekDirPkg(path));
  }
  // 开始寻找
  await seekDirPkg(root);
  return pkgPaths;
}

enum ETarget {
  pkg = "pkg",
}

export default class Seek extends BaseCommand {
  static description = "寻找文件/路径, 如package.json";
  static examples = ["rcli seek pkg"];
  static args = {
    target: Args.string({
      default: ETarget.pkg,
      options: Object.values(ETarget),
      defaultHelp: "目标类型",
    }),
  };

  async run() {
    const { args } = await this.parse(Seek);
    const target = args.target as ETarget;

    const copyAndLog = (cmd: string) => {
      clipboard.writeSync(cmd);
      this.log(green("√ ") + bold("已复制命令到剪切板: ") + green(cmd));
    };
    const targetStrategy = {
      [ETarget.pkg]: async () => {
        const pkgPaths = await findPkg();
        if (pkgPaths.length === 0) {
          return this.log("未找到 package.json");
        } else if (pkgPaths.length === 1) {
          return copyAndLog(`cd ${pkgPaths[0]}`);
        }
        const selected = await prompt<{ path: string }>({
          type: "select",
          name: "path",
          message: "切换到路径",
          choices: pkgPaths,
        });
        if (selected.path) {
          copyAndLog(`cd ${selected.path}`);
        }
      },
      run(strategyName: ETarget) {
        const target = this[strategyName];
        if (!target) throw new Error(`不支持的目标类型: ${strategyName}`);
        return target();
      },
    };

    await targetStrategy.run(target);
  }
}
