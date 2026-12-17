import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileHistory } from "../src/modules/git/mod.ts";

test("file history follows renames, reports actual commit time, and reads a diff only on request", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-file-history-"));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
  function commit(title: string) {
    git("add", "-A");
    git(
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-m",
      title,
    );
    return git("rev-parse", "HEAD").trim();
  }
  const read = (path: string, rev?: string) =>
    fileHistory(root, new URLSearchParams({ path, ...(rev ? { commit: rev } : {}) }));
  try {
    git("init", "-q");
    writeFileSync(join(root, "old name.md"), "hello\n");
    const first = commit("create file");
    writeFileSync(join(root, "unrelated.md"), "not part of file history\n");
    const other = commit("other file");
    renameSync(join(root, "old name.md"), join(root, "new name.md"));
    const rename = commit("rename file");
    writeFileSync(join(root, "new name.md"), "hello again\n");
    const edit = commit("edit file");
    unlinkSync(join(root, "new name.md"));
    const removed = commit("remove file");
    const result = await read("new name.md");
    if (!("commits" in result)) throw Error("Expected history only");
    expect(result.commits.map((entry) => [entry.id, entry.path, entry.status])).toEqual([
      [removed, "new name.md", "D"],
      [edit, "new name.md", "M"],
      [rename, "new name.md", "R"],
      [first, "old name.md", "A"],
    ]);
    expect(result.commits[2]?.oldPath).toBe("old name.md");
    expect(result.commits[1]?.date).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect(result.commits[2]?.parents).toEqual([other]);
    const patch = await read("new name.md", first);
    if (!("lines" in patch)) throw Error("Expected patch only");
    expect(patch.lines).toContain("+hello");
    await expect(read("new name.md", other)).rejects.toThrow("提交不在");
    await expect(read("../new name.md")).rejects.toThrow("不支持");
    await expect(read(".env")).rejects.toThrow("不支持");
    await expect(read("new name.md", "--help")).rejects.toThrow("格式");
  } finally {
    if (dirname(root) === tmpdir() && basename(root).startsWith("rx-file-history-"))
      rmSync(root, { force: true, recursive: true });
  }
});
