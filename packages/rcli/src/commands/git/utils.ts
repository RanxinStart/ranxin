import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import dayjs from "dayjs";
import type { TModuleConfig } from "../../utils/localConfig";

export type LogOptions = TModuleConfig<"git">["log"]["lastOptions"];

export function git(cwd: string, args: string[]) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 32 * 1024 * 1024,
  });
}

export function isRepo(dir: string) {
  if (!existsSync(join(dir, ".git"))) return false;
  try {
    return git(dir, ["rev-parse", "--is-inside-work-tree"]).trim() === "true";
  } catch {
    return false;
  }
}

function literal(text: string) {
  return text.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&");
}

export function buildGitLogArgs(opts: LogOptions, user: string, now = new Date()) {
  const today = dayjs(now);
  const monday = today.startOf("day").subtract((today.day() || 7) - 1, "day");
  const start =
    opts.timeRange === "上周"
      ? monday.subtract(7, "day")
      : opts.timeRange === "今天~周一"
        ? monday
        : today.subtract(opts.timeRange === "近一月" ? 30 : 7, "day");
  const format = "YYYY-MM-DD HH:mm:ss Z";
  const args = ["log", "--oneline", "--extended-regexp", "--since=" + start.format(format)];
  if (opts.timeRange === "上周")
    args.push("--until=" + monday.subtract(1, "second").format(format));
  if (opts.author !== "所有用户") {
    const author = (opts.author === "当前用户" ? user : opts.authorCustom).trim();
    if (!author) throw new Error("缺少作者名，请检查仓库 user.name 或重新选择作者");
    args.push("--author=^" + literal(author) + " <");
  }
  if (opts.messagePrefix) args.push("--grep=^" + literal(opts.messagePrefix) + ":");
  return args;
}

export function parseGitLogOutput(output: string) {
  return output.split(/\r?\n/).filter((line) => line.trim());
}

export function readLog(repo: string, opts: LogOptions, now: Date) {
  if (!isRepo(repo)) throw new Error("目录不存在或不是 Git 仓库");
  let user = "";
  if (opts.author === "当前用户") {
    try {
      user = git(repo, ["config", "--get", "user.name"]).trim();
    } catch {
      throw new Error("无法读取当前仓库的 user.name");
    }
  }
  const args = buildGitLogArgs(opts, user, now);
  try {
    return {
      branch: git(repo, ["rev-parse", "--abbrev-ref", "HEAD"]).trim(),
      lines: parseGitLogOutput(git(repo, args)),
    };
  } catch {
    throw new Error("读取提交失败，请检查仓库权限、分支和提交记录");
  }
}
