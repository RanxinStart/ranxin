import { type BigIntStats, closeSync, lstatSync, openSync, readdirSync, readSync } from "node:fs";
import { dirname, posix } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { AppError } from "../../error.ts";
import type { Artifact } from "../../lib/manifest.ts";
import { artifactPath, safePath } from "../../lib/paths.ts";

export function statEntry(path: string): BigIntStats | undefined {
  try {
    return lstatSync(path, { bigint: true });
  } catch (error) {
    // A directory replacing a filename, access failure or malformed path is
    // not evidence that a file was removed in Explorer.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export function sameFile(a: BigIntStats | undefined, b: BigIntStats | undefined): boolean {
  return a === undefined || b === undefined
    ? a === b
    : a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs;
}

const sourceExtension = /\.(?:html?|[cm]?jsx?|tsx?|css|scss|svg|json|jsonc|ya?ml)$/i;
const metadata = new Set([
  "manifest.json",
  "version-groups.json",
  "creative-view.json",
  "workflow.json",
]);
const ignoredDirs = new Set(["node_modules", "dist", "build", "target", "__pycache__", "vendor"]);

export function verifiedArtifactPath(dir: string, relative: string) {
  const file = artifactPath(dir, relative);
  for (let parent = dirname(file); parent !== dir; parent = dirname(parent)) {
    const stat = statEntry(parent);
    if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) {
      throw new AppError(409, "资源父路径不是安全的本机目录");
    }
  }
  return file;
}

function runtimeSources(dir: string): string[] {
  const found: string[] = [];
  let visited = 0;
  function walk(relative: string, depth: number) {
    if (depth > 16) throw new AppError(409, "配套目录层级过深，未删除资源");
    for (const entry of readdirSync(relative ? safePath(dir, relative) : dir, {
      withFileTypes: true,
    })) {
      if (++visited > 8000) throw new AppError(409, "配套目录超过引用检查上限，未删除资源");
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      const path = relative ? relative + "/" + entry.name : entry.name;
      if (entry.isDirectory()) {
        if (!ignoredDirs.has(entry.name.toLowerCase())) walk(path, depth + 1);
      } else if (
        entry.isFile() &&
        sourceExtension.test(entry.name) &&
        (relative || !metadata.has(entry.name))
      ) {
        found.push(path);
      }
    }
  }
  walk("", 0);
  return found;
}
const maxScanBytes = 256 * 1024 * 1024;

function pathPattern(projectId: string, from: string, target: string): RegExp {
  const relative = posix.relative(posix.dirname(from), target);
  const serverPath = "/files/projects/" + projectId + "/" + target;
  const encode = (path: string) => path.split("/").map(encodeURIComponent).join("/");
  const minimallyEncoded = (value: string) => value.replace(/[ "'#%&<>?]/g, encodeURIComponent);
  const xml = (path: string) => path.replaceAll("&", "&amp;").replaceAll("'", "&apos;");
  const escaped = new Set<string>();
  for (const value of [relative, "./" + relative, serverPath]) {
    for (const form of [
      value,
      encode(value),
      minimallyEncoded(value),
      xml(value),
      value.replaceAll("/", "\\\\"),
    ]) {
      escaped.add(form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    }
  }
  // A bounded, literal search for static path references. Keep query strings,
  // anchors, srcsets and CSS unquoted URLs, but not unrelated names containing
  // the same filename as a substring.
  return new RegExp(
    "(^|[\\s\"'\x60(=,<>])(?:" + [...escaped].join("|") + ")(?=$|[\\s\"'\x60)>,?#;])",
    "iu",
  );
}

function scan(file: string, stat: BigIntStats, pattern: RegExp) {
  const decoder = new StringDecoder("utf8");
  const buffer = Buffer.allocUnsafe(128 * 1024);
  const overlap = pattern.source.length + 2;
  let previous = "";
  const fd = openSync(file, "r");
  try {
    for (;;) {
      const bytes = readSync(fd, buffer, 0, buffer.length, null);
      if (bytes === 0) break;
      const text = previous + decoder.write(buffer.subarray(0, bytes));
      // Exclude false boundaries introduced by splitting the stream.
      const matched = pattern.exec(text);
      if (matched && matched.index + matched[0].length < text.length) return true;
      previous = text.slice(-overlap);
    }
    if (!sameFile(stat, statEntry(file))) {
      throw new AppError(409, "配套资料在检查期间变化，请刷新后重试");
    }
    return pattern.test(previous + decoder.end());
  } finally {
    closeSync(fd);
  }
}

// 已登记为归档/废稿的静态资料可保留为历史记录；不能仅凭目录名猜测。
// 仍有当前资料或可执行入口引用它们时，沿反向引用链保留硬拦截。
export function referencesTo(
  dir: string,
  projectId: string,
  retained: Artifact[],
  target: Artifact,
  removedPaths: Set<string>,
  sources = runtimeSources(dir),
  historicalIds: ReadonlySet<string> = new Set(),
): { blocking: string[]; historical: string[] } {
  const candidates = new Set([
    ...sources,
    ...retained
      .filter((entry) => entry.storage === "saved" && sourceExtension.test(entry.path))
      .map(({ path }) => path),
  ]);
  const isHistorical = (entry: Artifact) =>
    historicalIds.has(entry.id) || entry.status === "archived" || entry.status === "discarded";
  const archived = new Set(
    retained
      .filter(
        (entry) =>
          entry.storage === "saved" &&
          isHistorical(entry) &&
          /\.(?:jsonc?|ya?ml)$/i.test(entry.path) &&
          !retained.some((other) => other.path === entry.path && !isHistorical(other)),
      )
      .map(({ path }) => path),
  );
  const blocking = new Set<string>();
  const historical = new Set<string>();
  const checked = new Set<string>();
  const queue = [target.path];
  let scanned = 0n;
  for (const next of queue) {
    if (checked.has(next)) continue;
    checked.add(next);
    for (const source of candidates) {
      if (source === next || removedPaths.has(source.toLowerCase())) continue;
      const file = safePath(dir, source);
      const stat = statEntry(file);
      if (!stat) continue;
      if (!stat.isFile() || stat.isSymbolicLink()) {
        throw new AppError(409, "无法安全检查项目的配套资料");
      }
      scanned += stat.size;
      if (scanned > BigInt(maxScanBytes)) {
        throw new AppError(409, "配套资料超过本机引用检查上限，未删除资源");
      }
      if (!scan(file, stat, pathPattern(projectId, source, next))) continue;
      if (archived.has(source)) {
        if (!historical.has(source)) {
          historical.add(source);
          queue.push(source);
        }
      } else {
        blocking.add(source);
        if (blocking.size >= 3) break;
      }
    }
    // 当前依赖已足以拒绝，历史链不再扩大扫描。
    if (blocking.size) break;
  }
  return { blocking: [...blocking], historical: [...historical].sort() };
}
