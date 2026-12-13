import { Command } from "@oclif/core";
import pc from "picocolors";

export default abstract class BaseCommand extends Command {
  // 统一 UI 样式
  protected success(message: string) {
    this.log(`${pc.green("✓")} ${message}`);
  }

  protected info(message: string) {
    this.log(`${pc.blue("ℹ")} ${message}`);
  }

  protected warn(message: string) {
    this.log(`${pc.yellow("⚠")} ${message}`);
  }

  protected fail(message: string) {
    this.error(`${pc.red("✖")} ${message}`, { exit: 1 });
  }

  // 捕获全局未处理的命令异常
  async catch(err: Error & { exitCode?: number }): Promise<any> {
    if (err.exitCode === 0) return;
    this.log(`${pc.red("✖")} 发生错误: ${err.message}`);
    if (process.env.DEBUG) {
      console.error(err.stack);
    }
    this.exit(1);
  }

  run() {
    this.warn("命令执行未定义");
    return Promise.resolve();
  }
}

export { BaseCommand };
