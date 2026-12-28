import BaseCommand from "../../base/BaseCommand";
import { Args, Flags } from "@oclif/core";
import { resolve, relative } from "node:path";
import { prompt } from "enquirer";
import { useLocalConfig } from "../../utils/localConfig";
import { isRepo, readLog, type LogOptions } from "./utils";

async function select(name: string, message: string, choices: string[], current: string) {
  const result = await prompt<Record<string, string>>({
    type: "select",
    name,
    message,
    choices,
    initial: Math.max(0, choices.indexOf(current)),
  });
  return result[name];
}

export async function chooseOptions(previous: LogOptions): Promise<LogOptions> {
  const timeRange = await select(
    "timeRange",
    "提取日志时间",
    previous.timeRangeArr,
    previous.timeRange,
  );
  const author = await select("author", "提取日志作者", previous.authorArr, previous.author);
  let authorCustom = previous.authorCustom;
  if (author === "其他用户") {
    const result = await prompt<{ customAuthor: string }>({
      type: "input",
      name: "customAuthor",
      message: "请输入作者名称",
      initial: authorCustom,
      validate: (text: string) => Boolean(text.trim()) || "请输入作者名称",
    });
    authorCustom = result.customAuthor.trim();
  }
  const { messagePrefix } = await prompt<{ messagePrefix: string }>({
    type: "input",
    name: "messagePrefix",
    message: "提交信息前缀（不含冒号，留空不限）",
    initial: previous.messagePrefix,
  });
  return { ...previous, timeRange, author, authorCustom, messagePrefix: messagePrefix.trim() };
}

export default class Log extends BaseCommand {
  static description = "提取多个仓库的 Git 日志";
  static args = {
    subcommand: Args.string({ options: ["add", "remove", "list", "clear", "log"], default: "log" }),
    repo: Args.string({ description: "仓库路径" }),
  };
  static flags = { skip: Flags.boolean({ char: "s", description: "沿用上次选项" }) };

  async run() {
    const { args, flags } = await this.parse(Log);
    const { log } = useLocalConfig("git");
    const path = resolve(args.repo || ".");
    const matches = (repo: string) => relative(repo, path) === "";
    switch (args.subcommand) {
      case "add":
        if (!isRepo(path)) this.fail(path + " 不是一个有效的 git 仓库");
        if (log.repos.some(matches)) return this.info(path + " 已在仓库列表中");
        log.repos.push(path);
        return this.success("已成功添加仓库：" + path);
      case "remove":
        if (!args.repo) this.fail("请指定要移除的仓库路径");
        if (!log.repos.some(matches)) return this.info(path + " 不在仓库列表中");
        log.repos = log.repos.filter((repo) => !matches(repo));
        return this.success("已成功移除仓库：" + path);
      case "list":
        if (!log.repos.length) return this.info("仓库列表为空");
        log.repos.forEach((repo, i) => this.log(i + 1 + ". " + repo));
        return;
      case "clear":
        log.repos = [];
        return this.success("已成功清空仓库列表");
    }

    if (!log.repos.length) this.fail("仓库列表为空，请先添加仓库");
    if (!flags.skip) log.lastOptions = await chooseOptions(log.lastOptions);
    const failures: string[] = [];
    const now = new Date();
    for (const repo of log.repos) {
      try {
        const { branch, lines } = readLog(repo, log.lastOptions, now);
        this.log(repo + " (" + branch + "):");
        this.log(lines.length ? lines.join("\n") : "没有符合条件的提交日志");
      } catch (e) {
        failures.push(repo + "：" + (e instanceof Error ? e.message : "读取失败"));
      }
    }
    if (failures.length) this.fail("以下仓库提取失败：\n" + failures.join("\n"));
    this.success("日志提取完成");
  }
}
