import { randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { type DesktopMode, isDesktopMode } from "./desktop-mode-types.ts";

const invalid = () =>
  new Error("请检查 .local/desktop.json：仅允许 mode (built/live) 和 root (可信的工作台目录)。");

type Profile = { root?: string; mode?: DesktopMode };
const profilePath = (base: string) => join(base, ".local", "desktop.json");

function profileDirectory(base: string, create = false) {
  const directory = join(base, ".local");
  const info = lstatSync(directory, { throwIfNoEntry: false });
  if (!info) {
    if (create) mkdirSync(directory);
  } else if (!info.isDirectory() || info.isSymbolicLink()) {
    throw invalid();
  }
}

function readProfile(base: string): Profile {
  profileDirectory(base);
  const file = profilePath(base);
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return {};
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 8192)
    throw invalid();
  let config: unknown;
  try {
    config = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    throw invalid();
  }
  if (!config || typeof config !== "object" || Array.isArray(config)) throw invalid();
  const data = config as Record<string, unknown>;
  if (
    Object.keys(data).some((key) => !["root", "mode"].includes(key)) ||
    (data.root !== undefined && typeof data.root !== "string") ||
    (data.mode !== undefined && !isDesktopMode(data.mode))
  ) throw invalid();
  return data as Profile;
}

function resolveProfile(base: string, config: Profile) {
  const { root: source = ".", mode = "built" } = config;
  if (
    !source.trim() ||
    /^(?:[\\/]|[a-z]:[^\\/]|[a-z]:$)/i.test(source) ||
    source.replace(/^[a-z]:[\\/]/i, "").includes(":")
  ) throw invalid();
  const candidate = resolve(base, source);
  if (!existsSync(candidate)) throw new Error("所选工作台目录不存在，请检查 .local/desktop.json。");
  const directory = realpathSync.native(candidate);
  if (directory.startsWith("\\\\")) throw invalid();
  const entry = join(directory, "server/src/index.ts");
  if (!existsSync(entry) || !lstatSync(entry).isFile() || realpathSync.native(entry) !== entry) {
    throw new Error("请选择具有 server/src/index.ts 的可信本机工作台目录。");
  }
  return { directory, entry, mode };
}

function requirePage(directory: string, mode: DesktopMode) {
  const page = mode === "live" ? "web/index.html" : "web/dist/index.html";
  if (!existsSync(join(directory, page))) {
    throw new Error(`缺少 ${page}，请检查所选目录或只构建网页 (bun run build)。`);
  }
}

// 启动链与设置使用同一配置解析，浏览器永远不能指定 root。
export function desktopProfile(base: string) {
  const profile = resolveProfile(base, readProfile(base));
  requirePage(profile.directory, profile.mode);
  return profile;
}

export function desktopMode(base: string, runningRoot: string, mode?: DesktopMode): DesktopMode {
  const original = readProfile(base);
  const profile = resolveProfile(base, original);
  if (profile.directory !== realpathSync.native(runningRoot)) {
    throw new Error("启动目录已经变化，请重开工作台后再修改运行模式。");
  }
  if (mode === undefined) return profile.mode;
  requirePage(profile.directory, mode);
  if (mode === profile.mode) return mode;
  profileDirectory(base, true);
  const file = profilePath(base);
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify({ ...original, mode }, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    renameSync(temporary, file);
  } finally {
    try {
      unlinkSync(temporary);
    } catch {
      // 可能已原子替换，不修改原配置。
    }
  }
  return mode;
}
