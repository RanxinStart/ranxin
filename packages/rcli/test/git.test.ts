import { expect, it, vi } from "vitest";
import { mkdirSync, renameSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { sandbox } from "./fixture";
import { buildGitLogArgs, parseGitLogOutput, readLog } from "../src/commands/git/utils";
import { mergeConfig } from "../src/utils/localConfig";
import { chooseOptions } from "../src/commands/git/Log";
import { prompt } from "enquirer";

vi.mock("enquirer", () => ({ prompt: vi.fn() }));
const { repo, git, cli, path, read } = sandbox();
const defaults = () => mergeConfig({}).git.log.lastOptions;

it.each([2, 8])("covers all of last Sunday on local August %i, 2027", (day) => {
  const args = buildGitLogArgs(
    { ...defaults(), timeRange: "上周" },
    "A",
    new Date(2027, 7, day, 18),
  );
  expect(args).toContainEqual(expect.stringContaining("--since=2027-07-26 00:00:00"));
  expect(args).toContainEqual(expect.stringContaining("--until=2027-08-01 23:59:59"));
});
it("handles this week and rolling ranges", () => {
  for (const [timeRange, expected] of [
    ["近一周", "2027-07-27 11:00"],
    ["近一月", "2027-07-04 11:00"],
    ["今天~周一", "2027-08-02 00:00"],
  ]) {
    const args = buildGitLogArgs({ ...defaults(), timeRange }, "Tester", new Date(2027, 7, 3, 11));
    expect(args).toContainEqual(expect.stringContaining("--since=" + expected));
    expect(args.some((s) => s.startsWith("--until"))).toBe(false);
  }
  expect(parseGitLogOutput("abc\r\n \nxyz\n")).toEqual(["abc", "xyz"]);
  expect(() => buildGitLogArgs(defaults(), "")).toThrow("作者名");
});

it("awaits the custom author prompt and preserves the menu choice", async () => {
  vi.mocked(prompt)
    .mockResolvedValueOnce({ timeRange: "近一周" })
    .mockResolvedValueOnce({ author: "其他用户" })
    .mockResolvedValueOnce({ customAuthor: " A. Smith " })
    .mockResolvedValueOnce({ messagePrefix: " fix " });
  const prev = defaults();
  expect(await chooseOptions(prev)).toMatchObject({
    author: "其他用户",
    authorCustom: "A. Smith",
    messagePrefix: "fix",
  });
  expect(prev.author).toBe("当前用户");
});

it("filters literal author names and message prefixes in a real repo", () => {
  const dir = repo("repo with spaces", "O'Neil [1]");
  git(dir, "commit", "--allow-empty", "-m", "a.b: intended");
  git(dir, "commit", "--allow-empty", "-m", "axb: other prefix");
  git(
    dir,
    "commit",
    "--allow-empty",
    "--author=Other <other@example.invalid>",
    "-m",
    "a.b: other author",
  );
  const opts = { ...defaults(), messagePrefix: "a.b" };
  expect(readLog(dir, opts, new Date()).lines).toEqual([expect.stringContaining("intended")]);
  expect(readLog(dir, { ...opts, author: "所有用户" }, new Date()).lines).toHaveLength(2);
  expect(
    readLog(dir, { ...opts, author: "其他用户", authorCustom: "Other" }, new Date()).lines,
  ).toEqual([expect.stringContaining("other author")]);
});

it("uses repo-local names with --skip, continues past failures, and manages the list", async () => {
  const a = repo("first", "Alice");
  const b = repo("second", "Bob");
  for (const dir of [a, b]) {
    git(dir, "commit", "--allow-empty", "-m", dir === a ? "from Alice" : "from Bob");
    git(dir, "commit", "--allow-empty", "--author=Other <x@example.invalid>", "-m", "unrelated");
    expect((await cli(["git", "log", "add", "."], dir)).exitCode).toBe(0);
  }
  expect((await cli(["git", "log", "add", a])).stdout).toContain("已在");
  const list = await cli(["git", "log", "list"]);
  expect(list.stdout).toContain(b);
  const first = await cli(["git", "log", "--skip"]);
  expect(first.exitCode).toBe(0);
  expect(first.stdout).toContain("from Alice");
  expect(first.stdout).toContain("from Bob");
  expect(first.stdout).not.toContain("unrelated");
  renameSync(a, path("moved"));
  const partial = await cli(["git:log", "-s"]);
  expect(partial.exitCode).toBe(1);
  expect(partial.stderr).toContain(a);
  expect(partial.stdout).toContain("from Bob");
  expect((await cli(["git", "log", "remove", a])).exitCode).toBe(0);
  expect(JSON.parse(read("config.json")).git.log.repos).toEqual([b]);
  expect((await cli(["git", "log", "clear"])).exitCode).toBe(0);
  expect(JSON.parse(read("config.json")).git.log.repos).toEqual([]);
}, 60000);

it("backs up current working files from single commits or ranges, ignoring deleted paths", async () => {
  const dir = repo("work");
  const file = (name: string) => join(dir, name);
  writeFileSync(file("old.txt"), "old");
  writeFileSync(file("gone.txt"), "gone");
  git(dir, "add", ".");
  git(dir, "commit", "-qm", "initial");
  git(dir, "mv", "old.txt", "中文 name.txt");
  rmSync(file("gone.txt"));
  git(dir, "commit", "-qam", "rename");
  writeFileSync(file("中文 name.txt"), "working copy");
  mkdirSync(file("sub"));
  for (const rev of [["HEAD"], ["HEAD~1", "HEAD"]]) {
    const dest = "backup " + rev.length;
    const result = await cli(["git", "diff-get", ...rev, "-o", path(dest)], file("sub"));
    expect(result.exitCode).toBe(0);
    expect(read(join(dest, "中文 name.txt"))).toBe("working copy");
    expect(existsSync(path(dest, "gone.txt"))).toBe(false);
    expect(existsSync(path(dest, "old.txt"))).toBe(false);
  }
  expect((await cli(["git", "diff-get", "not-a-revision"], dir)).exitCode).toBe(1);
});
