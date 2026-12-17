import type { FileCommit, FileHistory } from "../../../../shared/git-file-history.ts";
import { AppError } from "../../error.ts";

type Git = (...args: string[]) => Promise<string>;
const limit = 40;
const hash = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;

function pathAllowed(path: string, allowed: (value: string) => boolean) {
  return (
    path.length <= 512 &&
    !Array.from(path).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) &&
    path.split("/").every((part) => part && part !== "." && part !== "..") &&
    allowed(path)
  );
}

export function parseFileLog(
  raw: string,
  initial: string,
  allowed: (value: string) => boolean,
  redact: (text: string) => string,
): FileCommit[] {
  const fields = raw.split("\0");
  const rows: FileCommit[] = [];
  let path = initial;
  let i = 0;
  while (i + 6 < fields.length && fields[i++] === "") {
    const id = fields[i++] ?? "";
    const parents = (fields[i++] ?? "").split(" ").filter((item) => hash.test(item));
    const date = fields[i++] ?? "";
    const title = fields[i++] ?? "";
    if (!hash.test(id) || fields[i++] !== "") break;
    let matched: { status: string; path: string; oldPath?: string } | undefined;
    while (i < fields.length && fields[i]) {
      const status = (fields[i++] ?? "").trim();
      const from = fields[i++] ?? "";
      if (!/^[ACDMRTUXB]\d*$/.test(status) || !from) return rows;
      const paired = /^[RC]/.test(status);
      const target = paired ? (fields[i++] ?? "") : from;
      if (target === path)
        matched = { status: status[0] ?? "M", path: target, oldPath: paired ? from : undefined };
    }
    if (!matched) continue;
    // Do not cross a rename into excluded paths, or join two incarnations after an add.
    if (
      !pathAllowed(matched.path, allowed) ||
      (matched.oldPath && !pathAllowed(matched.oldPath, allowed))
    )
      break;
    rows.push({ id, parents, date, title: redact(title), ...matched });
    if (matched.status === "A") break;
    path = matched.oldPath ?? matched.path;
  }
  return rows;
}

export async function readFileHistory(
  git: Git,
  rev: (ref: string) => Promise<string>,
  query: URLSearchParams,
  allowed: (path: string) => boolean,
  previewable: (path: string) => boolean,
  redact: (text: string) => string,
) {
  const file = query.get("path") ?? "";
  if (!pathAllowed(file, allowed)) throw new AppError(403, "此文件不支持读取历史");
  const requested = query.get("commit");
  if (requested !== null && !hash.test(requested)) throw new AppError(400, "提交格式错误");
  const head = await rev(query.get("ref") || "HEAD");
  const raw = await git(
    "--literal-pathspecs",
    "log",
    "--follow",
    "-M",
    `-${limit + 1}`,
    "--format=%x00%H%x00%P%x00%cI%x00%s%x00",
    "--name-status",
    "-z",
    head,
    "--",
    file,
  );
  const commits = parseFileLog(raw, file, allowed, redact);
  const history: FileHistory = {
    revision: head,
    commits: commits.slice(0, limit),
    truncated: commits.length > limit,
  };
  if (!requested) return history;
  const commit = history.commits.find((row) => row.id === requested);
  if (!commit) throw new AppError(404, "提交不在当前文件历史中");
  const paths = [...new Set([commit.path, commit.oldPath ?? commit.path])];
  if (!paths.every(previewable)) throw new AppError(403, "受保护或不支持预览的文件");
  const patch = await git(
    "--literal-pathspecs",
    "show",
    "--format=",
    "--root",
    "--diff-merges=first-parent",
    "--no-ext-diff",
    "--no-textconv",
    "--no-color",
    "-M",
    "--unified=3",
    requested,
    "--",
    ...paths,
  );
  const lines = patch.split("\n");
  return { lines: lines.slice(0, 1200).map(redact), truncated: lines.length > 1200 };
}
