import { BaseCommand } from "@/base/BaseCommand";
import { getCommandArgs } from "@/utils";
import { Args } from "@oclif/core";
import { spawnSync, execSync } from "child_process";
import fs from "fs";
import path from "path";

const params = getCommandArgs();

export default class Dynamic extends BaseCommand {
  static description = "调用package.json的script";

  static args = {
    arg0: Args.string(),
    arg1: Args.string(),
    arg2: Args.string(),
    arg3: Args.string(),
    arg4: Args.string(),
    arg5: Args.string(),
    arg6: Args.string(),
    arg7: Args.string(),
    arg8: Args.string(),
    arg9: Args.string(),
  };

  private scriptMap = new Map<string, any>();

  initGetScriptMap() {
    // 1. 优先尝试直接从 package.json 读取，速度最快
    try {
      let currentDir = process.cwd();
      let found = false;
      while (currentDir) {
        const pkgPath = path.join(currentDir, 'package.json');
        if (fs.existsSync(pkgPath)) {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
          if (typeof pkg?.scripts === "object") {
            Object.entries(pkg.scripts).forEach(([key, value]) => {
              this.scriptMap.set(key, value);
            });
            found = true;
          }
          break;
        }
        const parentDir = path.dirname(currentDir);
        if (parentDir === currentDir) break;
        currentDir = parentDir;
      }
      if (found) return;
    } catch (e) {
      // 忽略，降级到 npm pkg get
    }

    // 2. 降级方案
    try {
      const execRes = execSync(`npm pkg get`, { stdio: "pipe" });
      const packageJson = JSON.parse(execRes.toString());

      if (typeof packageJson?.scripts === "object") {
        Object.entries(packageJson?.scripts || {}).forEach(([key, value]) => {
          this.scriptMap.set(key, value);
        });
      } else {
        Object.entries(packageJson).forEach(([_, packageJsonConfig]: any) => {
          if (typeof packageJsonConfig?.scripts === "object") {
            Object.entries(packageJsonConfig?.scripts || {}).forEach(
              ([key, value]) => {
                this.scriptMap.set(key, value);
              }
            );
          }
        });
      }
    } catch (e) {
      // 获取失败
    }
  }

  async run() {
    let runName = params[0];

    this.initGetScriptMap();
    const runCmds = ["start", "dev", "serve"];

    // 如果没有找到当前命令，但却是 runCmds 的命令之一，则尝试 fallback
    if (!this.scriptMap.has(runName) && runCmds.includes(runName)) {
      runCmds.every((cmdName) => {
        const isExist = this.scriptMap.has(cmdName);
        if (isExist) runName = params[0] = cmdName;
        return !isExist;
      });
    }

    if (this.scriptMap.has(runName)) {
      const flagIndex = params.findIndex((v) => v.startsWith("-"));
      if (flagIndex !== -1) {
        // 添加一个 -- 以分隔 npm run 命令和其他参数，防止参数被 npm 拦截
        params.splice(flagIndex, 0, "--");
      }

      const result = spawnSync("npm", ["run", ...params], {
        stdio: "inherit",
        shell: true
      });

      if (result.status !== null) {
        process.exit(result.status);
      } else {
        process.exit(1);
      }
    } else {
      this.fail(`未找到命令: ${runName}`);
    }
  }
}
