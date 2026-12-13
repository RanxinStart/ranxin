import BaseCommand from "@/base/BaseCommand";
import { prompt } from "enquirer";
import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import pc from "picocolors";

export default class Run extends BaseCommand {
  static description = "交互式选择并运行 package.json 中的 script";
  static examples = ["rcli run"];

  async run() {
    // 1. 寻找 package.json
    let currentDir = process.cwd();
    let pkgPath = "";
    let scripts: Record<string, string> = {};

    while (currentDir) {
      const p = path.join(currentDir, "package.json");
      if (fs.existsSync(p)) {
        pkgPath = p;
        try {
          const pkg = JSON.parse(fs.readFileSync(p, "utf-8"));
          if (pkg.scripts && typeof pkg.scripts === "object") {
            scripts = pkg.scripts;
          }
        } catch (e) {}
        break;
      }
      const parentDir = path.dirname(currentDir);
      if (parentDir === currentDir) break;
      currentDir = parentDir;
    }

    if (!pkgPath) {
      return this.fail("未找到 package.json 文件");
    }

    const scriptKeys = Object.keys(scripts);
    if (scriptKeys.length === 0) {
      return this.warn("package.json 中没有找到任何 scripts");
    }

    // 2. 格式化选项 (每一个script在单行展示)
    const choices = scriptKeys.map((key) => {
      // 截断过长的命令以保证单行显示（控制台通常有宽度限制，这里为了美观可以做适当处理，但直接显示也可以）
      const cmd = scripts[key];
      return {
        name: key, // 选中的结果值
        message: `${key.padEnd(15)} ${pc.gray(cmd)}`, // 显示的 UI
      };
    });

    try {
      // 3. 弹出交互式选择框
      const { selectedScript } = await prompt<{ selectedScript: string }>({
        type: "select",
        name: "selectedScript",
        message: "请选择要运行的脚本 (上下键切换，回车运行)",
        choices: choices,
      });

      if (!selectedScript) return;

      this.success(`执行命令: npm run ${selectedScript}\n`);

      // 4. 执行对应的 script
      const result = spawnSync("npm", ["run", selectedScript], {
        stdio: "inherit",
        shell: true,
      });

      if (result.status !== null) {
        process.exit(result.status);
      } else {
        process.exit(1);
      }
    } catch (error) {
      // 处理 Ctrl+C 取消等操作
      this.exit(0);
    }
  }
}
