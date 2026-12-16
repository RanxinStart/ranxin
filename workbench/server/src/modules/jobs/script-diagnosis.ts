import { closeSync, fstatSync, openSync, readSync, realpathSync } from "node:fs";
import { join } from "node:path";

// Only inspect fresh, fixed-name logs on a failed launch. Never return raw output.
export function scriptDiagnosis(project: string, since: number, batch: boolean) {
  const evidence: string[] = [];
  for (const role of batch ? ["backend", "batch"] : ["backend"]) {
    const file = join(project, ".local", "sczq-" + role + ".err.log");
    let fd: number | undefined;
    try {
      if (realpathSync.native(file) !== file) continue;
      fd = openSync(file, "r");
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.nlink !== 1 || stat.mtimeMs < since) continue;
      const tail = Buffer.alloc(Math.min(16384, stat.size));
      const count = readSync(fd, tail, 0, tail.length, stat.size - tail.length);
      const text = tail.toString("utf8", 0, count);
      const source = role === "batch" ? "跑批" : "后端";
      if (/\bPoolTimeout\b/.test(text)) evidence.push(source + "获取数据库连接超时");
      else if (/connection timeout expired/i.test(text)) evidence.push(source + "连接超时");
    } catch {
      // Logs may be unavailable when PowerShell fails before starting the child.
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }
  return evidence.length
    ? "脚本执行失败。本次日志提示" + evidence.join("、") + "，请检查数据库连通性和连接池。"
    : "生命周期脚本执行失败，请检查状态和日志。";
}
