import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { desktopProfile } from "../shared/desktop-profile.ts";
import { DESKTOP_PORT } from "../shared/ports.ts";
import { parseBuildStamp, sourceFingerprint } from "../shared/runtime-version.ts";

const samePath = (a, b) => {
  try {
    return realpathSync.native(a).toLowerCase() === realpathSync.native(b).toLowerCase();
  } catch {
    return false;
  }
};

// 端口由原生宿主提供并在启动前后复查；这里只检查该 PID 的真实进程及已选工作区。
// 只读检查，不接受服务返回的路径、命令或重定向。
export function knownCommand(command, bun, root, entry) {
  if (typeof command !== "string") return false;
  const match = command.match(/^\s*(?:"([^"]+)"|([^\s"]+))\s+(.+?)\s*$/);
  if (!match || !samePath(match[1] ?? match[2], bun)) return false;
  const arg = match[3].replaceAll("\\", "/");
  const normalize = (path) => path.replaceAll("\\", "/").toLowerCase();
  const a = arg.toLowerCase();
  const direct = normalize(entry);
  const desktop = normalize(join(root, "scripts/desktop.mjs"));
  return [
    "server/src/index.ts",
    direct,
    '"' + direct + '"',
    "--no-install --no-env-file scripts/desktop.mjs --desktop",
    "--no-install --no-env-file " + desktop + " --desktop",
    '--no-install --no-env-file "' + desktop + '" --desktop',
  ].includes(a);
}

export function matchesRuntime(report, backend, page, builtPage) {
  if (
    !backend ||
    report?.backendSource !== backend ||
    !report.backendRunning?.source ||
    !/^[a-f0-9]{64}$/.test(report.backendRunning.source)
  )
    return false;
  if (report.mode === "live") {
    return (
      report.frontendBuilt === null && page.includes('id="app"') && page.includes("/@vite/client")
    );
  }
  if (report.mode !== "desktop" || !builtPage || page !== builtPage) return false;
  const marker = builtPage.match(/<meta name="workbench-build" content="([^"]+)"\s*\/?>/);
  const expected = marker && parseBuildStamp(marker[1]);
  return (
    !!expected &&
    report.frontendBuilt?.source === expected.source &&
    report.frontendBuilt?.builtAt === expected.builtAt
  );
}

async function readText(url, maximum) {
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(5000) });
  if (!res.ok || !res.body) throw Error("本机工作台未就绪");
  const reader = res.body.getReader();
  const parts = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) throw Error("工作台身份响应超限");
      parts.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return Buffer.concat(parts).toString("utf8");
}

async function verify(pid, bun) {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const { directory, entry } = desktopProfile(root);
  // Windows CIM 进程标识来自系统，而不是占用端口的 HTTP 服务。
  const result = spawnSync(
    join(process.env.SystemRoot ?? "C:\\Windows", "System32/WindowsPowerShell/v1.0/powershell.exe"),
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "$p=Get-CimInstance Win32_Process -Filter 'ProcessId=" +
        pid +
        "'; if($p){$p | Select-Object ExecutablePath,CommandLine | ConvertTo-Json -Compress}",
    ],
    { timeout: 7000, windowsHide: true, encoding: "utf8" },
  );
  if (result.status !== 0 || !result.stdout) return false;
  const processInfo = JSON.parse(result.stdout.trim());
  if (
    !samePath(processInfo.ExecutablePath, bun) ||
    !knownCommand(processInfo.CommandLine, bun, root, entry)
  )
    return false;
  // 旧的独立 Bun 实例不会提供桌面启动管道；用实际工作区的运行时指纹和入口内容交叉核验。
  const backend = sourceFingerprint(directory, resolve(directory, ".."), "backend");
  const origin = "http://127.0.0.1:" + DESKTOP_PORT;
  const health = await readText(origin + "/api/health", 1024);
  if (health !== '{"ok":true}') return false;
  const report = JSON.parse(await readText(origin + "/api/runtime-version", 16384));
  const page = await readText(origin, 65536);
  const builtPage =
    report.mode === "desktop" ? readFileSync(join(directory, "web/dist/index.html"), "utf8") : null;
  return matchesRuntime(report, backend, page, builtPage);
}

if (import.meta.main) {
  const [pid, bun] = process.argv.slice(2);
  try {
    if (!/^[1-9]\d{0,9}$/.test(pid ?? "") || !bun || !(await verify(pid, bun))) process.exit(1);
    console.log("WORKBENCH_REUSE " + pid);
  } catch {
    process.exit(1);
  }
}
