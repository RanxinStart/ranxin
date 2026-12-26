import { lstatSync, realpathSync } from "node:fs";
import { join, relative } from "node:path";

function regularFileUnder(file: string, base?: string): string | null {
  try {
    const info = lstatSync(file);
    if (!info.isFile() || info.isSymbolicLink()) return null;
    const realFile = realpathSync.native(file);
    if (base) {
      const realBase = realpathSync.native(base);
      const rel = relative(realBase.toLowerCase(), realFile.toLowerCase());
      if (!rel || rel.startsWith("..") || rel.includes(":")) return null;
    }
    return realFile;
  } catch {
    return null;
  }
}

export interface Executables {
  powershell: string | null;
  bash: string | null;
  ssh: string | null;
  taskkill: string | null;
}

export function resolveExecutables(): Executables {
  const windows = process.platform === "win32";
  const systemRoot = process.env.SystemRoot || "C:\\Windows";
  const programFiles = process.env.ProgramFiles || "C:\\Program Files";
  const programFilesX86 = process.env["ProgramFiles(x86)"] || "";
  const localAppData = process.env.LOCALAPPDATA || "";

  const powershell = windows
    ? regularFileUnder(
        join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
        systemRoot,
      )
    : null;

  const bashCandidates = windows
    ? [
        join(programFiles, "Git", "bin", "bash.exe"),
        ...(programFilesX86 ? [join(programFilesX86, "Git", "bin", "bash.exe")] : []),
        ...(localAppData ? [join(localAppData, "Programs", "Git", "bin", "bash.exe")] : []),
      ]
    : ["/bin/bash", "/usr/bin/bash"];
  let bash: string | null = null;
  for (const candidate of bashCandidates) {
    bash = regularFileUnder(candidate);
    if (bash) break;
  }

  const ssh = windows
    ? regularFileUnder(join(systemRoot, "System32", "OpenSSH", "ssh.exe"), systemRoot)
    : regularFileUnder("/usr/bin/ssh") || regularFileUnder("/bin/ssh");

  const taskkill = windows
    ? regularFileUnder(join(systemRoot, "System32", "taskkill.exe"), systemRoot)
    : null;

  return { powershell, bash, ssh, taskkill };
}

// 仅传递运行脚本与 SSH 所需的基础环境变量，避免把工作台其他环境变量或潜在密钥带入子进程。
export function childEnvironment(): NodeJS.ProcessEnv {
  const keys = [
    "PATH",
    "PATHEXT",
    "SystemRoot",
    "WINDIR",
    "COMSPEC",
    "TEMP",
    "TMP",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "HOMEDRIVE",
    "HOMEPATH",
    "HOME",
    "SSH_AUTH_SOCK",
    "ProgramFiles",
    "ProgramFiles(x86)",
    "ProgramData",
    "CommonProgramFiles",
    "LANG",
  ];
  const env: NodeJS.ProcessEnv = {};
  for (const key of keys) {
    const value = process.env[key];
    if (typeof value === "string") env[key] = value;
  }
  return env;
}
