import { execSync } from "child_process";
import dayjs from "dayjs";

/**
 * 生成 git log 命令
 */
export function generateGitLogCommand(
  repoPath: string,
  timeRange: string,
  author: string,
  messagePrefix?: string
): string {
  // 构建时间范围参数
  let sinceParam = "";
  let untilParam = "";
  const now = dayjs();
  const today = now.startOf("day");
  const oneWeekAgo = now.subtract(7, "day");
  const oneMonthAgo = now.subtract(30, "day");
  const monday = today.subtract((today.day() || 7) - 1, "day"); // 获取本周一
  const lastMonday = monday.subtract(7, "day"); // 获取上周一
  const lastSunday = monday.subtract(1, "day"); // 获取上周日

  switch (timeRange) {
    case "近一周":
      sinceParam = `--since="${oneWeekAgo.toISOString()}"`;
      break;
    case "近一月":
      sinceParam = `--since="${oneMonthAgo.toISOString()}"`;
      break;
    case "今天~周一":
      sinceParam = `--since="${monday.toISOString()}"`;
      break;
    case "上周":
      sinceParam = `--since="${lastMonday.toISOString()}"`;
      untilParam = `--until="${lastSunday.toISOString()}"`;
      break;
    default:
      sinceParam = `--since="${oneWeekAgo.toISOString()}"`;
  }

  // 构建作者参数
  let authorParam = "";
  if (author === "当前用户") {
    // 使用当前 git 配置的用户名
    try {
      authorParam = `--author="${execSync("git config user.name", {
        cwd: repoPath,
      })
        .toString()
        .trim()}"`;
    } catch (error) {
      // 如果获取失败，不添加作者参数
    }
  } else if (author !== "所有用户") {
    authorParam = `--author="${author}"`;
  }

  // 构建提交信息前缀过滤
  let grepParam = "";
  if (messagePrefix) {
    grepParam = `--grep="^${messagePrefix}:"`;
  }

  // 组合完整的 git log 命令
  return `git -C "${repoPath}" log ${sinceParam} ${untilParam} ${authorParam} ${grepParam} --oneline`;
}

/**
 * 执行 git log 命令
 */
export function executeGitLogCommand(command: string): string {
  try {
    return execSync(command).toString();
  } catch (error) {
    return "";
  }
}

/**
 * 解析 git log 输出，提取有效信息
 */
export function parseGitLogOutput(output: string): string[] {
  if (!output) return [];
  return output.split("\n").filter((line) => line.trim());
}

/**
 * 获取仓库分支信息
 */
export function getRepoBranch(repoPath: string): string {
  try {
    return execSync('git -C "' + repoPath + '" rev-parse --abbrev-ref HEAD')
      .toString()
      .trim();
  } catch (error) {
    return "unknown";
  }
}

/**
 * 获取仓库当前用户
 */
export function getRepoCurrentUser(repoPath?: string): string {
  try {
    if (repoPath) {
      return execSync('git -C "' + repoPath + '" config user.name')
        .toString()
        .trim();
    } else {
      return execSync("git config user.name").toString().trim();
    }
  } catch (error) {
    throw new Error("获取仓库当前用户失败");
  }
}
