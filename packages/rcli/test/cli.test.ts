import { describe, expect, it } from "vitest";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { sandbox } from "./fixture";
import { cdCommand } from "../src/core/seek";

const { cli, path, read } = sandbox();

describe("CLI routing", () => {
  it.each([
    [[], "使用方式"],
    [["non-existent-command-123"], "未找到命令"],
    [["git:diff-get"], "commitA"],
    [["git", "diff-get"], "commitA"],
    [["run"], "未找到可运行"],
    [["memory", "set"], "name"],
  ] as [string[], string][])("rejects %j on stderr", async (args, message) => {
    const result = await cli(args);
    expect(result.exitCode).toBeGreaterThan(0);
    expect(result.stderr).toContain(message);
    expect(result.stdout).toBe("");
  });

  it.each([
    ["-v", "版本号:"],
    ["--version", "@stardev/rcli/"],
    ["--help", "COMMANDS"],
    ["memory", "memory"],
    ["git", "git"],
  ])("supports %s", async (arg, message) => {
    const result = await cli([arg]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(message);
    expect(existsSync(path("config.json"))).toBe(false);
  });

  it("passes flags, spaces and an explicit separator through a parent package script", async () => {
    mkdirSync(path("child"));
    writeFileSync(
      path("package.json"),
      JSON.stringify({ name: "fixture", scripts: { dev: "node echo.cjs" } }),
    );
    writeFileSync(path("echo.cjs"), "console.log(JSON.stringify(process.argv.slice(2)))");
    const result = await cli(["serve", "--", "--port", "3000", "a b"], path("child"));
    expect(result.stderr).not.toContain("Error");
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(JSON.stringify(["--port", "3000", "a b"]));
  });

  it("runs scripts without flags and uses one separator for flags", async () => {
    writeFileSync(
      path("package.json"),
      JSON.stringify({ scripts: { "dummy-test": "node echo.cjs" } }),
    );
    writeFileSync(
      path("echo.cjs"),
      "console.log('dummy-success',JSON.stringify(process.argv.slice(2)))",
    );
    for (const args of [[], ["--port", "3000"]]) {
      const result = await cli(["dummy-test", ...args]);
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain("dummy-success " + JSON.stringify(args));
    }
  });

  it("propagates script exit status", async () => {
    writeFileSync(path("package.json"), JSON.stringify({ scripts: { broken: "node exit.cjs" } }));
    writeFileSync(path("exit.cjs"), "process.exit(7)");
    expect((await cli(["broken"])).exitCode).toBe(7);
  });

  it("quotes the directory and only writes to the clipboard stub", async () => {
    const result = await cli(["seek", "pkg"]);
    expect(result.exitCode).toBe(0);
    expect(read("clipboard")).toBe(cdCommand(path()));
  });
});

describe("memory", () => {
  it("round trips, updates and removes isolated memory without losing whitespace", async () => {
    for (const value of ["first", "  中文\nsecond  "]) {
      writeFileSync(path("clipboard"), value);
      expect((await cli(["memory", "set", "key"])).exitCode).toBe(0);
      expect(JSON.parse(read("config.json")).memory.items).toEqual([{ key: "key", value }]);
    }
    writeFileSync(path("clipboard"), "");
    expect((await cli(["memory:get", "ke"])).exitCode).toBe(0);
    expect(read("clipboard")).toBe("  中文\nsecond  ");
    expect((await cli(["memory", "remove", "key"])).exitCode).toBe(0);
    expect(JSON.parse(read("config.json")).memory.items).toEqual([]);
  });

  it("reports a missing clipboard without modifying config", async () => {
    const result = await cli(["memory", "set", "missing"]);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("剪切板");
    expect(existsSync(path("config.json"))).toBe(false);
  });

  it("requires explicit consent to clear memory", async () => {
    writeFileSync(
      path("config.json"),
      JSON.stringify({ memory: { items: [{ key: "a", value: "text" }] } }),
    );
    for (const [answer, left] of [
      ["no", 1],
      ["yes", 0],
    ] as const) {
      const result = await cli(["memory", "clear"], path(), answer + "\r");
      expect(result.exitCode).toBe(0);
      expect(JSON.parse(read("config.json")).memory.items).toHaveLength(left);
    }
  });
});
