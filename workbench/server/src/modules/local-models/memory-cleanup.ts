import { execFile } from "node:child_process";
import { freemem } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { assertLocalOrigin, type Route, readJsonBody } from "../../router.ts";

type TrimCounts = { attempted: number; trimmed: number };
const action = "resource-memory-cleanup";
const cooldownMs = 10_000;

// 只使用固定的 Windows 工作集 API，不执行用户快捷方式或外部脚本。
export const memoryCleanupCSharp = String.raw`
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Principal;

public static class RanxinWorkingSets {
    const uint QueryLimitedInformation = 0x1000;
    const uint SetQuota = 0x0100;
    const uint TokenQuery = 0x0008;

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr OpenProcess(uint access, bool inherit, int pid);

    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr handle);

    [DllImport("advapi32.dll")]
    static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);

    [DllImport("psapi.dll", SetLastError = true)]
    static extern bool EmptyWorkingSet(IntPtr process);

    static readonly HashSet<string> Excluded = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "workbench", "ranxin-workbench", "bun", "msedgewebview2", "explorer", "dwm", "sihost",
        "winlogon", "csrss", "SearchHost", "SearchApp", "ShellExperienceHost",
        "StartMenuExperienceHost", "RuntimeBroker", "ApplicationFrameHost",
        "TextInputHost", "ctfmon", "powershell", "pwsh", "conhost", "OpenConsole",
        "WindowsTerminal", "Taskmgr",
        "python", "pythonw", "llama-server"
    };

    static bool SameUser(IntPtr process, SecurityIdentifier owner) {
        IntPtr token;
        if (!OpenProcessToken(process, TokenQuery, out token)) return false;
        try {
            using (var identity = new WindowsIdentity(token)) {
                return owner.Equals(identity.User);
            }
        } finally {
            CloseHandle(token);
        }
    }

    public static int[] Trim(int workbenchPid) {
        int attempted = 0, trimmed = 0;
        using (var caller = Process.GetCurrentProcess())
        using (var identity = WindowsIdentity.GetCurrent()) {
            var owner = identity.User;
            var session = caller.SessionId;
            if (session == 0 || owner == null) return new[] { attempted, trimmed };

            foreach (var candidate in Process.GetProcesses()) using (candidate) {
                try {
                    if (candidate.Id == workbenchPid || candidate.Id == caller.Id ||
                        candidate.SessionId != session || candidate.MainWindowHandle == IntPtr.Zero ||
                        Excluded.Contains(candidate.ProcessName)) continue;

                    var query = OpenProcess(QueryLimitedInformation, false, candidate.Id);
                    if (query == IntPtr.Zero) continue;
                    try {
                        if (!SameUser(query, owner)) continue;
                        attempted++;
                        var writable = OpenProcess(QueryLimitedInformation | SetQuota, false, candidate.Id);
                        if (writable == IntPtr.Zero) continue;
                        try {
                            if (EmptyWorkingSet(writable)) trimmed++;
                        } finally {
                            CloseHandle(writable);
                        }
                    } finally {
                        CloseHandle(query);
                    }
                } catch (InvalidOperationException) {
                    // 进程已退出，跳过。
                } catch (System.ComponentModel.Win32Exception) {
                    // 权限不足的应用不会提权。
                } catch (System.Security.SecurityException) {
                    // 不尝试访问不属于当前操作边界的进程。
                }
            }
        }
        return new[] { attempted, trimmed };
    }
}
`;

async function trimWindowsWorkingSets(): Promise<TrimCounts> {
  const exe = join(
    process.env.SystemRoot || "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const code = [
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -TypeDefinition @'",
    memoryCleanupCSharp,
    "'@",
    "[int[]]$count = [RanxinWorkingSets]::Trim(" + process.pid + ")",
    "ConvertTo-Json -Compress -InputObject @{ attempted = $count[0]; trimmed = $count[1] }",
  ].join("\n");
  const { stdout } = await promisify(execFile)(
    exe,
    ["-NoProfile", "-NonInteractive", "-Command", code],
    { timeout: 10_000, windowsHide: true, maxBuffer: 8192 },
  );
  return JSON.parse(stdout) as TrimCounts;
}

export function createMemoryCleanup({
  platform = process.platform,
  trim = trimWindowsWorkingSets,
  readFree = freemem,
  clock = Date.now,
  audit = (details: object) => console.info(JSON.stringify({ action, ...details })),
}: {
  platform?: NodeJS.Platform;
  trim?: () => Promise<TrimCounts>;
  readFree?: () => number;
  clock?: () => number;
  audit?: (details: object) => void;
} = {}) {
  const supported = platform === "win32";
  let busy = false;
  let after = Number.NEGATIVE_INFINITY;
  return {
    supported,
    busy: () => busy,
    async clean() {
      if (!supported) throw new AppError(501, "当前系统不支持清理工作集。");
      if (busy) throw new AppError(409, "请等待当前清理结束。");
      if (clock() < after) throw new AppError(409, "清理后需要短暂等待，请稍后再试。");
      busy = true;
      try {
        const beforeBytes = readFree();
        const { attempted, trimmed } = await trim();
        if (
          !Number.isSafeInteger(attempted) ||
          !Number.isSafeInteger(trimmed) ||
          trimmed < 0 ||
          attempted < trimmed
        )
          throw Error("Invalid memory trim result");
        const result = { attempted, trimmed, beforeBytes, afterBytes: readFree() };
        audit({ status: "completed", attempted, trimmed });
        return result;
      } catch {
        audit({ status: "failed" });
        throw new AppError(503, "未能完成清理。系统策略、进程权限或超时可能阻止了操作。");
      } finally {
        busy = false;
        after = clock() + cooldownMs;
      }
    },
  };
}

export function memoryCleanupRoute(
  cleanup: ReturnType<typeof createMemoryCleanup>,
  blocked: () => boolean,
): Route {
  return {
    method: "POST",
    segments: ["api", "local-models", "resources", "memory-cleanup"],
    async handler({ req }) {
      assertLocalOrigin(req);
      const host = req.headers.host ?? "";
      const site = req.headers["sec-fetch-site"];
      if (
        !/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host) ||
        req.headers.origin !== "http://" + host ||
        (site && site !== "same-origin") ||
        req.headers["x-ranxin-action"] !== action
      ) {
        throw new AppError(403, "请从资源监控确认该操作。");
      }
      const body = (await readJsonBody(req, 128)) as Record<string, unknown> | null;
      if (!body || Object.keys(body).length !== 1 || body.confirmed !== true) {
        throw new AppError(400, "必须确认清理，且不能传入命令、路径或进程。");
      }
      if (blocked())
        throw new AppError(409, "已有托管模型或模型文件任务，请结束当前工作后再清理。");
      return jsonResult(await cleanup.clean());
    },
  };
}
