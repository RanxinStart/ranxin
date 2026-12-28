import { mkdtempSync, rmSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { afterEach, beforeEach } from "vitest";
import execa from "execa";

export function sandbox() {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "rcli test "));
    writeFileSync(join(root, "package.json"), '{"name":"fixture","private":true}');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));

  const path = (...parts: string[]) => join(root, ...parts);
  function env() {
    return {
      HOME: root,
      USERPROFILE: root,
      XDG_CONFIG_HOME: root,
      XDG_CACHE_HOME: root,
      LOCALAPPDATA: root,
      APPDATA: root,
      RCLI_CONFIG_PATH: path("config.json"),
      TEST_CLIPBOARD: path("clipboard"),
      NO_COLOR: "1",
      FORCE_COLOR: "0",
      GIT_CONFIG_GLOBAL: path("empty.gitconfig"),
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: undefined,
      GIT_COMMITTER_NAME: undefined,
      GIT_AUTHOR_EMAIL: undefined,
      GIT_COMMITTER_EMAIL: undefined,
      npm_config_update_notifier: "false",
      npm_config_audit: "false",
    };
  }
  function cli(args: string[], cwd = root, input?: string) {
    return execa(
      process.execPath,
      ["--require", join(__dirname, "clipboard.cjs"), join(__dirname, "../dist/rcli.js"), ...args],
      {
        cwd,
        env: env(),
        reject: false,
        timeout: 15000,
        input,
        stdin: input ? "pipe" : "ignore",
      },
    );
  }
  function git(cwd: string, ...args: string[]) {
    return execFileSync("git", args, {
      cwd,
      env: { ...process.env, ...env() },
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  }
  function repo(name: string, author = "Tester") {
    const dir = path(name);
    mkdirSync(dir);
    git(dir, "init", "-q");
    git(dir, "config", "user.name", author);
    git(dir, "config", "user.email", "fixture@example.invalid");
    git(dir, "config", "core.autocrlf", "false");
    return dir;
  }
  const read = (file: string) => readFileSync(path(file), "utf8");
  return { path, cli, git, repo, read };
}
