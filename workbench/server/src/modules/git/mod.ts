import { execFile } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { canonicalPath, legacyPath } from "../../../../../scripts/layout.mjs";
import type { WorkbenchConfig } from "../../config.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import type { Route } from "../../router.ts";
import { readFileHistory } from "./file-history.ts";
import { gitPushRoutes } from "./push.ts";

const exec = promisify(execFile);
const blocked =
  /(^|\/)\.|(?:^|[./_-])(?:credentials?|secrets?|id_rsa|auth-policy|passwords?|tokens?|env|keys?|private|certificates?)(?:$|[./_-])|[\x5c:]/i;
const sensitive =
  /(?:password|passwd|secret|token|api[_-]?key|private[ _-]?key|authorization|cookie|bearer|dsn|connection[_-]?string|:\/\/[^/\s]+@|[A-Za-z0-9_+/=-]{55,})/i;
const redact = (line: string) =>
  sensitive.test(line) ? line.slice(0, 1) + " [敏感行已隐藏]" : line.slice(0, 2000);
export function stats(text: string) {
  const parts = text.split("\0");
  const out = new Map<string, { added: number; removed: number; binary: boolean }>();
  for (let i = 0; i < parts.length - 1; i++) {
    const [a, d, ...rest] = parts[i]!.split("\t");
    let file = rest.join("\t");
    if (!file) {
      i += 2;
      file = parts[i] ?? "";
    }
    if (file) out.set(file, { added: Number(a) || 0, removed: Number(d) || 0, binary: a === "-" });
  }
  return out;
}
export function parseFiles(text: string, local: boolean) {
  const fields = text.split("\0");
  const result: { path: string; status: string; oldPath?: string }[] = [];
  for (let i = 0; i < fields.length - 1; i++) {
    const item = fields[i]!;
    const status = local ? item.slice(0, 2) : item.charAt(0);
    let path = local ? item.slice(3) : fields[++i]!;
    let oldPath: string | undefined;
    if (/[RC]/.test(status)) {
      oldPath = fields[++i]!;
      if (!local) [path, oldPath] = [oldPath, path];
    }
    result.push({ status, path, oldPath });
  }
  return result;
}
function previewable(file: string) {
  return (
    !blocked.test(file) &&
    !Array.from(file).some((c) => c.charCodeAt(0) < 32) &&
    /\.(?:[cm]?[jt]sx?|vue|rs|css|html|md|toml|yaml|yml|json|py|java|gradle|sql|conf|sh|txt)$/i.test(
      file,
    )
  );
}
function untracked(root: string, path: string) {
  let cursor = root;
  for (const part of path.split("/")) {
    cursor = join(cursor, part);
    if (lstatSync(cursor).isSymbolicLink()) throw new AppError(403, "不读取链接");
  }
  const stat = lstatSync(cursor);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 256000)
    throw new AppError(413, "链接或文件过大");
  const text = readFileSync(cursor, "utf8");
  if (text.includes("\0")) throw new AppError(403, "不读取二进制文件");
  return text ? text.replace(/\n$/, "").split("\n") : [];
}
function repositoryGit(root: string) {
  const git = async (...args: string[]) =>
    (
      await exec("git", ["--no-optional-locks", ...args], {
        cwd: root,
        windowsHide: true,
        timeout: 15000,
        maxBuffer: 16 * 1024 * 1024,
      })
    ).stdout;
  const rev = async (s: string) => {
    if (!/^[a-zA-Z0-9][\w./-]{0,150}$/.test(s) || s.includes(".."))
      throw new AppError(400, "版本格式错误");
    try {
      return (await git("rev-parse", "--verify", "--end-of-options", s + "^{commit}")).trim();
    } catch {
      throw new AppError(400, "版本不存在");
    }
  };
  return { git, rev };
}

export function fileHistory(root: string, query: URLSearchParams) {
  const { git, rev } = repositoryGit(root);
  return readFileHistory(git, rev, query, (path) => !blocked.test(path), previewable, redact);
}

export async function history(root: string, query: URLSearchParams) {
  const { git, rev } = repositoryGit(root);
  const project = query.get("project") || ".";
  if (project !== "." && !/^[\w-]+(?:\/[\w-]+)?$/.test(project))
    throw new AppError(400, "目录格式错误");
  const local = !query.get("base");
  const area = query.get("area") || "all";
  if (!["all", "index", "worktree"].includes(area) || (!local && area !== "all"))
    throw new AppError(400, "无效的变更范围");
  const revisions = local
    ? ["HEAD"]
    : [await rev(query.get("base")!), await rev(query.get("head") || "HEAD")];
  const diff = [
    "diff",
    "--no-ext-diff",
    "--no-textconv",
    "-M",
    ...(area === "index" ? ["--cached"] : []),
    ...(area === "worktree" ? [] : revisions),
  ];
  // Commits on either side of the move belong to the same project. Give Git
  // both pathspecs so its rename detection still sees both endpoints.
  const paths =
    query.get("project") === "."
      ? ["--", ":(top,glob)*"]
      : ["--", ...new Set([canonicalPath(project), legacyPath(project)])];
  const [raw, nums] = await Promise.all([
    local && area === "all"
      ? git("status", "--porcelain=v1", "--untracked-files=all", "--renames", "-z", ...paths)
      : git(...diff, "--name-status", "-z", ...paths),
    git(...diff, "--numstat", "-z", ...paths),
  ]);
  const sizes = stats(nums);
  const target = query.get("file");
  let budget = 64;
  const files = parseFiles(raw, local && area === "all").map((f) => {
    if (area === "index") f.status += " ";
    if (area === "worktree") f.status = " " + f.status;
    if (
      !target &&
      f.status === "??" &&
      !f.path.startsWith("workbench/projects/") &&
      previewable(f.path) &&
      budget-- > 0
    ) {
      try {
        sizes.set(f.path, { added: untracked(root, f.path).length, removed: 0, binary: false });
      } catch {
        // Protected, large or concurrently removed files have unknown counts.
      }
    }
    return { ...f, ...sizes.get(f.path) };
  });
  if (target) {
    const file = files.find((f) => f.path === target);
    if (!file) throw new AppError(404, "文件不在当前变更中");
    if (![target, file.oldPath ?? target].every(previewable) || file.binary)
      throw new AppError(403, "受保护或不支持预览的文件");
    let patch = "";
    if (file.status === "??") {
      patch = untracked(root, target)
        .map((l) => "+" + l)
        .join("\n");
    } else {
      patch = await git(
        ...diff,
        "--unified=3",
        "--",
        ...Array.from(new Set([file.oldPath ?? target, target]), (p) => ":(top,literal)" + p),
      );
    }
    const lines = patch.split("\n");
    return { lines: lines.slice(0, 1200).map(redact), truncated: lines.length > 1200 };
  }
  const [log, refs, graph, dag] = await Promise.all([
    git(
      "log",
      "--max-count=60",
      "--date=short",
      "--format=%H%x09%ad%x09%s",
      ...revisions.slice(-1),
      ...paths,
    ),
    git("for-each-ref", "--format=%(refname:short)", "refs/heads"),
    git(
      "log",
      "--branches",
      "--graph",
      "--decorate=short",
      "--oneline",
      "--simplify-by-decoration",
      "--format=%h %d",
      "-40",
    ),
    git(
      "log",
      "--branches",
      "--topo-order",
      "--parents",
      "--decorate=short",
      "--simplify-by-decoration",
      "--format=%H%x09%P%x09%D",
      "-40",
    ),
  ]);
  const commits = log
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [id, date, ...title] = line.split("\t");
      return { id, date, title: redact(title.join(" ")) };
    });
  const tips = dag
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [id, parents, label] = line.split("\t");
      return { id, parents: parents?.split(" ").filter(Boolean) ?? [], label };
    });
  return { files, commits, branches: refs.trim().split("\n"), graph, tips, local, revisions };
}
export function gitRoutes(config: WorkbenchConfig): Route[] {
  return [
    ...gitPushRoutes(config.repositoryRoot),
    {
      method: "GET",
      segments: ["api", "git", "file-history"],
      handler: async ({ url }) => {
        try {
          return jsonResult(await fileHistory(config.repositoryRoot, url.searchParams));
        } catch (err) {
          if (err instanceof AppError) throw err;
          throw new AppError(503, "文件历史暂不可用，请稍后重试");
        }
      },
    },
    {
      method: "GET",
      segments: ["api", "git"],
      handler: async ({ url }) => {
        try {
          return jsonResult(await history(config.repositoryRoot, url.searchParams));
        } catch (err) {
          if (err instanceof AppError) throw err;
          throw new AppError(503, "Git 读取失败或范围过大，请缩小范围");
        }
      },
    },
  ];
}
