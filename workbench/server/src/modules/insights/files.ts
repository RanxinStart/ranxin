import { execFile } from "node:child_process";
import { lstat, open } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { InsightSource, Location } from "../../../../shared/insights.ts";
import { AppError } from "../../error.ts";

const git = promisify(execFile);
const maxSize = 512 * 1024;
const invalid = (part: string) =>
  /[\\:]/.test(part) || Array.from(part).some((c) => c.charCodeAt(0) < 32);
const ignored =
  /^(?:\.|dist$|target$|node_modules$|build$|out$|generated$|vendor$|coverage$|cache$|fixtures$|snapshots$|__snapshots__$|public$|assets$|static$|third_party$)/i;
const sensitive =
  /(?:^|[._-])(?:private|secrets?|credentials?|passwords?|id_rsa|tokens?|env|keys?|pem|pfx|keystore|certificates?)(?:$|[._-])/i;
const allowed =
  /^(?:package\.json|Cargo\.toml|Dockerfile|AGENTS\.md|README\.md|auth-policy\.toml|docker-compose\.ya?ml|[^/]+\.(?:[cm]?[jt]sx?|vue|rs|py|java|gradle|sql|conf|css|scss|html))$/i;
export function owner(path: string) {
  if (
    [
      "docker-compose.yml",
      "AGENTS.md",
      "README.md",
      "V4.md",
      "archive/v4/V4.md",
      "archive/v4/V4-CHECKLIST.md",
      "package.json",
      "projects.json",
    ].includes(path)
  )
    return ".";
  const parts = path.split("/");
  const name = parts.at(-1) ?? "";
  if (
    (!allowed.test(name) &&
      !/^docs\/(?:guides|preferences|standards|archive|archive\/v4)\/[^/]+\.md$/.test(path)) ||
    parts.some((x) => !x || x.length > 150 || ignored.test(x) || sensitive.test(x) || invalid(x))
  )
    return;
  const first = parts[0] ?? "";
  if (first === "docs") return path.endsWith(".md") ? "docs" : undefined;
  if (first === "scripts") return first;
  if (
    first === "workbench" &&
    !/^(web|server|shared|scripts|AGENTS.md|README.md|package.json)$/.test(parts[1] ?? "")
  )
    return;
  if (
    ["packages", "clients", "apps", "infra", "projects", "experiments"].includes(first) &&
    parts.length > 2 &&
    /^[a-z0-9_-]+$/.test(parts[1] ?? "")
  )
    return parts.slice(0, 2).join("/");
  if (/^(ranxin-[a-z0-9-]+|workbench|nginx-gateway)$/.test(first)) return first;
}

export class Source {
  readonly starts = [0];
  readonly lines: string[];
  readonly memo = new Map<string, unknown>();
  constructor(
    readonly path: string,
    readonly project: string,
    readonly text: string,
    readonly stamp: string,
    readonly modifiedAt = 0,
  ) {
    this.lines = text.split(/\r?\n/);
    for (const m of text.matchAll(/\n/g)) this.starts.push(m.index + 1);
  }
  at(index = 0): Location {
    let left = 0,
      right = this.starts.length;
    while (left < right) {
      const mid = (left + right) >>> 1;
      if ((this.starts[mid] ?? 0) <= index) left = mid + 1;
      else right = mid;
    }
    return { path: this.path, line: Math.max(1, left) };
  }
  find(term: string) {
    return this.at(this.text.indexOf(term));
  }
  remember<T>(key: string, calc: () => T): T {
    if (!this.memo.has(key)) this.memo.set(key, calc());
    return this.memo.get(key) as T;
  }
}

// Accept only catalogue paths. Reject links, junctions, hardlinks and changed handles.
export async function readBounded(
  root: string,
  relative: string,
  limit: number,
  previous?: Source,
) {
  const parts = relative.split("/");
  if (parts.some((p) => !p || p === ".." || p === "." || invalid(p))) return;
  let path = root;
  try {
    for (const segment of parts.slice(0, -1)) {
      path = join(path, segment);
      if (!(await lstat(path)).isDirectory()) return;
    }
    path = join(root, relative);
    const stat = await lstat(path);
    if (!stat.isFile() || stat.size > limit || stat.nlink !== 1) return;
    const stamp = [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(":");
    if (previous?.stamp === stamp) return previous;
    const fd = await open(path, "r");
    try {
      const opened = await fd.stat();
      if (
        opened.ino !== stat.ino ||
        opened.dev !== stat.dev ||
        opened.nlink !== 1 ||
        opened.size !== stat.size
      )
        return;
      const buffer = Buffer.alloc(stat.size);
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await fd.read(buffer, offset, buffer.length - offset, offset);
        if (!bytesRead) return;
        offset += bytesRead;
      }
      if (buffer.includes(0)) return;
      return new Source(
        relative,
        owner(relative) ?? "",
        buffer.toString("utf8"),
        stamp,
        stat.mtimeMs,
      );
    } finally {
      await fd.close();
    }
  } catch {
    return;
  }
}

export async function discover(root: string, previous: Map<string, Source>) {
  const { stdout } = await git(
    "git",
    ["--no-optional-locks", "ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: root, timeout: 15000, maxBuffer: 16 * 1024 * 1024, windowsHide: true },
  );
  const paths = [...new Set(stdout.split("\0").filter(owner))].sort();
  const files = new Map<string, Source>();
  let cached = 0,
    size = 0;
  for (let i = 0; i < Math.min(paths.length, 7000) && size < 64 * 1024 * 1024; i += 24) {
    const batch = await Promise.all(
      paths.slice(i, i + 24).map((path) => readBounded(root, path, maxSize, previous.get(path))),
    );
    for (const f of batch) {
      if (!f || files.size >= 7000 || size + f.text.length > 64 * 1024 * 1024) continue;
      if (previous.get(f.path) === f) cached++;
      files.set(f.path, f);
      size += f.text.length;
    }
  }
  return { files, cached, skipped: paths.length - files.size };
}

const confidential =
  /(?:secret|(?:api|access|private|signing|encryption)[_-]?key|password|passwd|authorization|credential|bearer|token|cookie|jwt|database_url|postgres(?:ql)?:\/\/|:\/\/[^\s/]+:[^\s/]+@|gh[pousr]_|AKIA[0-9A-Z]{16}|[A-Za-z0-9+/_-]{44,})/i;
export function preview(files: Map<string, Source>, path: string, line: number): InsightSource {
  if (!Number.isSafeInteger(line) || line < 1) throw new AppError(400, "无效行号");
  const file = files.get(path);
  if (!file || !owner(path) || /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(file.text))
    throw new AppError(404, "源码不可用");
  if (line > file.lines.length) throw new AppError(400, "行号超出文件范围");
  const start = Math.max(1, line - 40);
  const lines = file.lines
    .slice(start - 1, line + 40)
    .map((s) => (confidential.test(s) ? "••• 已隐藏敏感行" : s.slice(0, 2000)));
  return { path, start, lines, total: file.lines.length };
}
