import { BaseCommand } from "@/base/BaseCommand";
import { Args, Flags } from "@oclif/core";
import fs from "fs-extra";
import path from "path";
import { prompt } from "enquirer";
import { green, yellow, blue, cyan, magenta } from "picocolors";
import { TModuleConfig, useLocalConfig } from "@/utils/localConfig";
import {
  generateGitLogCommand,
  executeGitLogCommand,
  parseGitLogOutput,
  getRepoBranch,
  getRepoCurrentUser,
} from "./utils";
import { strategy } from "@/utils";

// 获取当前目录
function getCurrentDir(): string {
  return process.cwd();
}

// 判断是否是 git 仓库
function isGitRepo(dir: string): boolean {
  return fs.existsSync(path.join(dir, ".git"));
}

export default class Log extends BaseCommand {
  static localConfig: TModuleConfig<"git">;
  static description = "提取多个 git 中指定条件的 log，合并输出";
  static args = {
    subcommand: Args.string({
      options: ["add", "remove", "list", "clear", "log"],
      default: "log",
      description: "子命令",
    }),
    repo: Args.string({
      description: "仓库路径",
      required: false,
    }),
  };

  static flags = {
    skip: Flags.boolean({
      char: "s",
      description: "跳过确认步骤，直接用记忆选项提取日志",
    }),
  };

  async run() {
    const { args, flags } = await this.parse(Log);
    Log.localConfig = useLocalConfig("git");

    switch (args.subcommand) {
      case "add":
        await this.handleAdd(args.repo);
        break;
      case "remove":
        await this.handleRemove(args.repo);
        break;
      case "list":
        await this.handleList();
        break;
      case "clear":
        await this.handleClear();
        break;
      case "log":
      default:
        await this.handleLog(flags.skip);
        break;
    }
  }

  private async handleAdd(repo?: string): Promise<void> {
    const repoPath = repo || getCurrentDir();

    // 检查是否是 git 仓库
    if (!isGitRepo(repoPath)) {
      this.error(`${yellow(repoPath)} 不是一个有效的 git 仓库`);
    }

    // 检查是否已存在
    if (Log.localConfig.log.repos.includes(repoPath)) {
      this.log(`${yellow(repoPath)} 已在仓库列表中`);
      return;
    }

    // 添加到配置，直接修改会自动保存
    Log.localConfig.log.repos.push(repoPath);
    this.log(`${green("✓")} 已成功添加仓库：${cyan(repoPath)}`);
  }

  private async handleRemove(repo?: string): Promise<void> {
    if (!repo) {
      this.error("请指定要移除的仓库路径");
    }

    // 检查是否存在
    const index = Log.localConfig.log.repos.indexOf(repo);
    if (index === -1) {
      this.log(`${yellow(repo)} 不在仓库列表中`);
      return;
    }

    // 从配置中移除，直接修改会自动保存
    Log.localConfig.log.repos.splice(index, 1);
    this.log(`${green("✓")} 已成功移除仓库：${cyan(repo)}`);
  }

  private async handleList(): Promise<void> {
    if (Log.localConfig.log.repos.length === 0) {
      this.log(yellow("仓库列表为空"));
      return;
    }

    this.log(`${blue("已添加的仓库列表：")}`);
    Log.localConfig.log.repos.forEach((repo, index) => {
      this.log(`${index + 1}. ${cyan(repo)}`);
    });
  }

  private async handleClear(): Promise<void> {
    // 清空仓库列表，直接修改会自动保存
    Log.localConfig.log.repos = [];
    this.log(`${green("✓")} 已成功清空仓库列表`);
  }

  private async handleLog(skip: boolean): Promise<void> {
    if (Log.localConfig.log.repos.length === 0) {
      this.error("仓库列表为空，请先添加仓库");
    }

    if (!skip) {
      await this.runConfig();
    }

    this.log(`${green("开始提取日志...")}`);

    // 提取每个仓库的日志
    for (const repo of Log.localConfig.log.repos) {
      this.log(`\n=== ${magenta("仓库")}：${cyan(repo)} ===`);
      try {
        // 生成 git log 命令
        const command = generateGitLogCommand(
          repo,
          Log.localConfig.log.lastOptions.timeRange,
          Log.localConfig.log.lastOptions.author,
          Log.localConfig.log.lastOptions.messagePrefix
        );
        this.log(`执行命令: ${command}`);

        // 执行 git log 命令
        const logOutput = executeGitLogCommand(command);

        // 解析并显示结果
        const logLines = parseGitLogOutput(logOutput);
        if (logLines.length > 0) {
          // 获取分支信息
          const branch = getRepoBranch(repo);
          this.log(`${blue(repo)} (${branch}):`);
          this.log(logLines.join("\n"));
        } else {
          this.log(yellow("没有符合条件的提交日志"));
        }
      } catch (error) {
        this.error(`提取 ${cyan(repo)} 的日志失败：${error}`);
      }
    }

    this.log(`\n${green("✓")} 日志提取完成！`);
  }

  // 运行配置，修改选项
  private async runConfig() {
    const timeRangeChoices = Log.localConfig.log.lastOptions.timeRangeArr;
    const timeRangeInitial = Log.localConfig.log.lastOptions.timeRange;
    const { timeRange } = await prompt<{
      timeRange: (typeof timeRangeChoices)[number];
    }>({
      type: "select",
      name: "timeRange",
      message: "提取日志时间：",
      choices: timeRangeChoices,
      initial: timeRangeInitial,
    });
    Log.localConfig.log.lastOptions.timeRange = timeRange || timeRangeInitial;

    const authorChoices = Log.localConfig.log.lastOptions.authorArr;
    const authorInitial = Log.localConfig.log.lastOptions.author;
    const { author } = await prompt<{ author: (typeof authorChoices)[number] }>(
      {
        type: "select",
        name: "author",
        message: "提取日志作者：",
        choices: authorChoices,
        initial: authorInitial,
      }
    );
    Log.localConfig.log.lastOptions.author = author || authorInitial;

    strategy(
      {
        当前用户() {
          Log.localConfig.log.lastOptions.author = getRepoCurrentUser();
        },
        async 其他用户() {
          const { customAuthor } = await prompt<{ customAuthor: string }>({
            type: "input",
            name: "customAuthor",
            message: "请输入作者名称：",
            initial: "",
          });
          Log.localConfig.log.lastOptions.author =
            customAuthor || getRepoCurrentUser();
        },
      },
      author
    );
  }
}
