import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { type HostActivity, hostActivityRefreshMs } from "../../../../shared/resource-monitor.ts";

type Counter = { id: string; name: string; values: number[] };
type CounterSample = { at: number; counters: Counter[] };

export function counterRates(current: CounterSample, previous?: CounterSample) {
  const before = new Map(previous?.counters.map((item) => [item.id, item.values]));
  const seconds = previous ? (current.at - previous.at) / 1000 : 0;
  if (seconds <= 0 || seconds > (2 * hostActivityRefreshMs) / 1000) return null;
  const rates = current.counters.flatMap(({ id, name, values }) => {
    const baseline = before.get(id);
    if (!baseline) return [];
    const delta = values.map((value, index) => (value - baseline[index]!) / seconds);
    return delta.every((value) => Number.isFinite(value) && value >= 0) ? [{ name, delta }] : [];
  });
  return current.counters.length && !rates.length ? null : rates;
}

export function parseLinuxDiskCounters(raw: string, devices: Set<string>): Counter[] {
  return raw
    .trim()
    .split("\n")
    .flatMap((line) => {
      const fields = line.trim().split(/\s+/);
      const name = fields[2];
      if (!name || !devices.has(name) || /^(loop|ram|zram|dm-|md\d)/.test(name)) return [];
      // Linux diskstats counts 512-byte sectors regardless of device block size.
      const values = [
        Number(fields[5]) * 512,
        Number(fields[9]) * 512,
        Number(fields[3]),
        Number(fields[7]),
      ];
      return values.every(Number.isFinite) ? [{ id: name, name, values }] : [];
    });
}

export function parseLinuxNetworkCounters(raw: string): Counter[] {
  return raw
    .split("\n")
    .slice(2)
    .flatMap((line) => {
      const separator = line.lastIndexOf(":");
      if (separator < 0) return [];
      const name = line.slice(0, separator).trim();
      if (!name || name === "lo") return [];
      const fields = line
        .slice(separator + 1)
        .trim()
        .split(/\s+/);
      const values = [Number(fields[0]), Number(fields[8])];
      return values.every(Number.isFinite) ? [{ id: name, name, values }] : [];
    });
}

let previousNetwork: CounterSample | undefined;
function networkRates(counters: Counter[], at: number) {
  const current = { at, counters };
  const rates = counterRates(current, previousNetwork);
  previousNetwork = current;
  return (
    rates?.map(({ name, delta }) => ({
      name,
      receiveBytesPerSecond: delta[0]!,
      sendBytesPerSecond: delta[1]!,
    })) ?? null
  );
}

let previousDisks: CounterSample | undefined;

async function readLinux(): Promise<HostActivity> {
  const [diskStats, devices, netDev, memInfo, procEntries] = await Promise.all([
    readFile("/proc/diskstats", "utf8").catch(() => null),
    readdir("/sys/block").catch(() => null),
    readFile("/proc/net/dev", "utf8").catch(() => null),
    readFile("/proc/meminfo", "utf8").catch(() => null),
    readdir("/proc").catch(() => null),
  ]);
  const at = Date.now();
  let disks: HostActivity["disks"] = null;
  if (diskStats && devices) {
    const current = { at, counters: parseLinuxDiskCounters(diskStats, new Set(devices)) };
    const rates = counterRates(current, previousDisks);
    previousDisks = current;
    disks =
      rates?.map(({ name, delta }) => ({
        name,
        readBytesPerSecond: delta[0]!,
        writeBytesPerSecond: delta[1]!,
        readOperationsPerSecond: delta[2]!,
        writeOperationsPerSecond: delta[3]!,
      })) ?? null;
  }
  const memory = new Map(
    Array.from(
      (memInfo ?? "").matchAll(/^(MemAvailable|SwapTotal|SwapFree):\s+(\d+) kB$/gm),
      ([, key, value]) => [key, Number(value) * 1024],
    ),
  );
  const totalBytes = memory.get("SwapTotal");
  const freeBytes = memory.get("SwapFree");
  return {
    at,
    disks,
    network: netDev ? networkRates(parseLinuxNetworkCounters(netDev), at) : null,
    availableMemoryBytes: memory.get("MemAvailable") ?? null,
    paging:
      totalBytes == null || freeBytes == null
        ? null
        : { totalBytes, usedBytes: Math.max(0, totalBytes - freeBytes) },
    processes: procEntries?.filter((entry) => /^\d+$/.test(entry)).length ?? null,
  };
}

const windowsProbe = String.raw`
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$result = @{}
try {
  $result.disks = @(Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -ErrorAction Stop |
    Where-Object Name -ne '_Total' | ForEach-Object {
      @{ name = $_.Name; readBytesPerSecond = [double]$_.DiskReadBytesPersec;
         writeBytesPerSecond = [double]$_.DiskWriteBytesPersec;
         readOperationsPerSecond = [double]$_.DiskReadsPersec;
         writeOperationsPerSecond = [double]$_.DiskWritesPersec }
    })
} catch {}
try {
  $total = $used = 0.0
  Get-CimInstance Win32_PageFileUsage -ErrorAction Stop | ForEach-Object {
    $total += [double]$_.AllocatedBaseSize * 1MB
    $used += [double]$_.CurrentUsage * 1MB
  }
  $result.paging = @{ totalBytes = $total; usedBytes = $used }
} catch {}
try { $result.processes = [Diagnostics.Process]::GetProcesses().Length } catch {}
try {
  $result.network = @([Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | ForEach-Object {
    if ($_.OperationalStatus -eq 'Up' -and $_.NetworkInterfaceType -ne 'Loopback') {
      try {
        $stats = $_.GetIPStatistics()
        @{ id = $_.Id; name = $_.Name; values = @($stats.BytesReceived, $stats.BytesSent) }
      } catch {}
    }
  })
} catch {}
$result | ConvertTo-Json -Depth 6 -Compress
`;

const execute = promisify(execFile);
async function readWindows(): Promise<HostActivity> {
  const { stdout } = await execute(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", windowsProbe],
    { windowsHide: true, timeout: 6000, maxBuffer: 256 * 1024 },
  );
  const value: Partial<Pick<HostActivity, "disks" | "paging" | "processes">> & {
    network?: Counter[];
  } = JSON.parse(stdout);
  const at = Date.now();
  return {
    at,
    disks: value.disks ?? null,
    paging: value.paging ?? null,
    processes: value.processes ?? null,
    availableMemoryBytes: null,
    network: value.network ? networkRates(value.network, at) : null,
  };
}

let last: HostActivity | null = null;
let nextRead = 0;
let reading = false;

export function hostActivity(): HostActivity | null {
  const read =
    process.platform === "win32" ? readWindows : process.platform === "linux" ? readLinux : null;
  const now = Date.now();
  if (read && !reading && now >= nextRead) {
    nextRead = now + hostActivityRefreshMs;
    reading = true;
    void read()
      .then(
        (value) => {
          last = value;
        },
        () => {
          last = null;
        },
      )
      .finally(() => {
        reading = false;
      });
  }
  return last && now - last.at <= 2 * hostActivityRefreshMs ? last : null;
}
