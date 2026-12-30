import { execFile } from "node:child_process";
import { readFile, statfs } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  type StorageUsage,
  storageRefreshMs,
  type VolumeCapacity,
} from "../../../../shared/storage-usage.ts";

type ScanResult = { volumes: VolumeCapacity[]; partial: boolean };
const execute = promisify(execFile);
const probeTimeoutMs = 3500;
// 仅枚举就绪的固定盘符，不返回卷名、文件目录或网络映射。
const windowsScript = String.raw`
$ErrorActionPreference = 'Stop'
$partial = $false
$volumes = @(
  foreach ($drive in [System.IO.DriveInfo]::GetDrives()) {
    try {
      if ($drive.DriveType -ne [System.IO.DriveType]::Fixed -or !$drive.IsReady) { continue }
      [pscustomobject]@{ id = $drive.Name.Substring(0, 2); totalBytes = $drive.TotalSize; freeBytes = $drive.TotalFreeSpace }
    } catch { $partial = $true }
  }
)
ConvertTo-Json -Compress -InputObject @{ volumes = $volumes; partial = $partial }
`;

function volume(id: string, label: string, total: unknown, free: unknown): VolumeCapacity | null {
  if (
    typeof total !== "number" ||
    typeof free !== "number" ||
    !Number.isSafeInteger(total) ||
    !Number.isSafeInteger(free) ||
    total <= 0 ||
    free < 0 ||
    free > total
  ) {
    return null;
  }
  return { id, label, totalBytes: total, freeBytes: free };
}

export function parseWindowsVolumes(raw: string): ScanResult {
  const result = JSON.parse(raw) as { volumes?: unknown[]; partial?: boolean } | null;
  if (!Array.isArray(result?.volumes)) throw Error("Invalid fixed volume response");
  const volumes = new Map<string, VolumeCapacity>();
  let partial = result.partial === true;
  for (const record of result.volumes) {
    const data = record as Partial<VolumeCapacity> | null;
    if (typeof data?.id !== "string" || !/^[a-z]:$/i.test(data.id)) {
      partial = true;
      continue;
    }
    const id = data.id.toUpperCase();
    const parsed = volume(id, id, data.totalBytes, data.freeBytes);
    if (parsed) volumes.set(id, parsed);
    else partial = true;
  }
  return { volumes: [...volumes.values()].sort((a, b) => a.id.localeCompare(b.id)), partial };
}

type LinuxMount = { id: string; path: string; root: string };

export function parseLinuxVolumes(raw: string): LinuxMount[] {
  const mounts = new Map<string, LinuxMount>();
  const decode = (value: string) =>
    value.replace(/\\(040|011|012|134)/g, (_, octal: string) =>
      String.fromCharCode(Number.parseInt(octal, 8)),
    );
  for (const line of raw.split("\n")) {
    const [fields, fs] = line.split(" - ");
    const [, , id, root, mounted] = fields?.split(" ") ?? [];
    const [fsType, source] = fs?.split(" ") ?? [];
    if (
      !id ||
      !/^\d+:\d+$/.test(id) ||
      !root ||
      !mounted ||
      !source?.startsWith("/dev/") ||
      /^(?:squashfs|iso9660|udf)$/.test(fsType ?? "") ||
      /^\/dev\/(?:loop|ram|zram|fd|sr)\d+(?:p\d+)?$/.test(source)
    ) {
      continue;
    }
    const path = decode(mounted);
    if (/^\/(?:proc|sys|dev|run|tmp|snap|var\/tmp)(?:\/|$)/.test(path)) continue;
    const hasControl = [...path].some((char) => {
      const code = char.charCodeAt(0);
      return code < 32 || code === 127;
    });
    if (!path.startsWith("/") || hasControl) continue;
    const realRoot = decode(root);
    const old = mounts.get(id);
    // 同一块设备被重复挂载，优先整卷根，再选较短的展示位置。
    if (
      !old ||
      (old.root !== "/" && realRoot === "/") ||
      ((old.root === "/") === (realRoot === "/") &&
        (path.length < old.path.length || (path.length === old.path.length && path < old.path)))
    ) {
      mounts.set(id, { id, path, root: realRoot });
    }
  }
  return [...mounts.values()].sort((a, b) => a.path.localeCompare(b.path));
}

async function windowsVolumes(): Promise<ScanResult> {
  const exe = join(
    process.env.SystemRoot || "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const { stdout } = await execute(
    exe,
    ["-NoProfile", "-NonInteractive", "-Command", windowsScript],
    {
      timeout: probeTimeoutMs,
      windowsHide: true,
      maxBuffer: 64 * 1024,
    },
  );
  return parseWindowsVolumes(stdout);
}

async function linuxVolumes(): Promise<ScanResult> {
  const targets = parseLinuxVolumes(await readFile("/proc/self/mountinfo", "utf8"));
  const volumes: VolumeCapacity[] = [];
  let partial = false;
  for (let i = 0; i < targets.length; i += 12) {
    const batch = targets.slice(i, i + 12);
    const samples = await Promise.all(
      batch.map(async ({ id, path }) => {
        try {
          const info = await statfs(path, { bigint: true });
          return volume(
            id,
            path,
            Number(info.blocks * info.bsize),
            Number(info.bfree * info.bsize),
          );
        } catch {
          return null;
        }
      }),
    );
    for (const sample of samples) {
      if (sample) volumes.push(sample);
      else partial = true;
    }
  }
  return { volumes, partial };
}

export function createStorageSampler(
  scan: () => Promise<ScanResult>,
  clock: () => number = Date.now,
  interval = storageRefreshMs,
): () => StorageUsage {
  let state: StorageUsage = { state: "loading" };
  let next = Number.NEGATIVE_INFINITY;
  let started: number | undefined;
  const markUnavailable = () => {
    state =
      state.state === "ready" || state.state === "stale"
        ? { ...state, state: "stale" }
        : { state: "unavailable" };
  };
  return () => {
    const now = clock();
    // 文件系统读数堵塞时仍转换为可解释状态，底层未返回前不重复发起探测。
    if (started !== undefined && now - started >= probeTimeoutMs) markUnavailable();
    if (started === undefined && now >= next) {
      started = now;
      next = now + interval;
      // HTTP 立即返回缓存；磁盘探测失败或变慢不拖住高频硬件指标。
      void Promise.resolve()
        .then(scan)
        .then(({ volumes, partial }) => {
          if (partial && !volumes.length) throw Error("No available local volume sample");
          state = { state: "ready", at: clock(), volumes, partial };
        })
        .catch(markUnavailable)
        .finally(() => {
          started = undefined;
        });
    }
    return state;
  };
}

const readVolumes =
  process.platform === "win32"
    ? windowsVolumes
    : process.platform === "linux"
      ? linuxVolumes
      : null;
export const storageUsage: () => StorageUsage = readVolumes
  ? createStorageSampler(readVolumes)
  : () => ({ state: "unsupported" });
