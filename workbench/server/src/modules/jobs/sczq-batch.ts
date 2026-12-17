import { execFile } from "node:child_process";
import { join } from "node:path";
import type { BatchCheck } from "../../../../shared/external-service-panel.ts";

export interface OwnedProcess {
  id: number;
  created: number;
}
interface ProcessRow {
  ProcessId: number;
  CommandLine?: string | null;
  ExecutablePath?: string | null;
  ticks?: string;
}

export function classifySczqBatch(
  project: string,
  owned: readonly OwnedProcess[],
  rows: readonly ProcessRow[],
): BatchCheck {
  const executable = join(project, "backend", ".venv", "Scripts", "python.exe").toLowerCase();
  let unknown = false;
  for (const row of rows) {
    const created = Number(row.ticks);
    const matching = owned.filter((item) => item.id === row.ProcessId);
    if (!matching.length) continue;
    if (!created || !row.ExecutablePath || !row.CommandLine) {
      unknown = true;
      continue;
    }
    if (!matching.some((item) => item.created === created)) continue;
    if (
      row.ExecutablePath.toLowerCase() === executable &&
      /(?:^|\s)-u\s+(?:"sczq_batch\.py"|sczq_batch\.py)\s*$/i.test(row.CommandLine)
    )
      return "running";
  }
  return unknown ? "unknown" : "stopped";
}

// 只查询已登记实例的 PID；不使用声明文件中的命令，不读取日志或数据库。
export async function inspectSczqBatch(
  project: string,
  owned: readonly OwnedProcess[],
): Promise<BatchCheck> {
  const system = process.env.SystemRoot;
  if (!owned.length) return "stopped";
  if (
    process.platform !== "win32" ||
    !system ||
    owned.length > 64 ||
    owned.some((item) => !Number.isInteger(item.id) || item.id <= 0 || item.id > 0xffffffff)
  )
    return "unknown";
  const where = owned.map((item) => `ProcessId=${item.id}`).join(" OR ");
  const command =
    "$ErrorActionPreference='Stop'; " +
    `$rows = @(Get-CimInstance Win32_Process -Filter '${where}' | ForEach-Object {` +
    "[pscustomobject]@{ProcessId=$_.ProcessId;ExecutablePath=$_.ExecutablePath;" +
    "CommandLine=$_.CommandLine;ticks=[string]$_.CreationDate.ToUniversalTime().Ticks}}); " +
    "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); " +
    "ConvertTo-Json -InputObject $rows -Compress";
  const exe = join(system, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return new Promise((resolve) => {
    execFile(
      exe,
      ["-NoProfile", "-NonInteractive", "-Command", command],
      {
        windowsHide: true,
        timeout: 3000,
        maxBuffer: 131072,
      },
      (error, stdout) => {
        if (error) return resolve("unknown");
        try {
          const rows: ProcessRow[] = JSON.parse(stdout);
          resolve(Array.isArray(rows) ? classifySczqBatch(project, owned, rows) : "unknown");
        } catch {
          resolve("unknown");
        }
      },
    );
  });
}
