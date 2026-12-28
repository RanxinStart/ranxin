import { it, expect, vi } from "vitest";
import { mkdirSync, readdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveScript, findScripts } from "../src/core/scripts";
import { cdCommand, findPackages } from "../src/core/seek";
import {
  getConfigPath,
  loadConfig,
  mergeConfig,
  replaceConfig,
  saveConfig,
} from "../src/utils/localConfig";
import { deepWatch } from "../src/utils/watch";
import { sandbox } from "./fixture";

const { path, read, cli } = sandbox();

it("preserves unrelated settings, migrates old authors and creates fresh defaults", () => {
  const before = { extra: 1, git: { log: { lastOptions: { author: "Jane" } } } };
  const config = mergeConfig(before);
  expect(config).toMatchObject({
    extra: 1,
    git: {
      log: {
        repos: [],
        lastOptions: {
          author: "其他用户",
          authorCustom: "Jane",
          timeRange: "近一周",
        },
      },
    },
  });
  config.git.log.lastOptions.authorArr.pop();
  expect(mergeConfig({}).git.log.lastOptions.authorArr).toHaveLength(3);
  expect(before.git.log.lastOptions.author).toBe("Jane");
});

it("uses a private isolated location and replaces complete files", () => {
  vi.stubEnv("RCLI_CONFIG_PATH", path("sub", "config.json"));
  try {
    expect(getConfigPath()).toBe(path("sub", "config.json"));
    const config = loadConfig();
    saveConfig(config);
    config.memory.items.push({ key: "note", value: "message" });
    saveConfig(config);
    expect(loadConfig()).toEqual(config);
    expect(readdirSync(path("sub"))).toEqual(["config.json"]);
    if (process.platform !== "win32") expect(statSync(getConfigPath()).mode & 0o777).toBe(0o600);
  } finally {
    vi.unstubAllEnvs();
  }
});

it.each(["{ invalid", "null", '{"memory":{"items":[{}]}}'])(
  "backs up and refuses malformed config %s",
  (raw) => {
    writeFileSync(path("config.json"), raw);
    expect(() => loadConfig(path("config.json"))).toThrow("配置损坏");
    expect(read("config.json")).toBe(raw);
    const backup = readdirSync(path()).find((file) => file.includes(".broken-"));
    expect(read(backup!)).toBe(raw);
  },
);

it("retries a temporary sharing violation and immediately reports other errors", () => {
  const locked = Object.assign(new Error("busy"), { code: "EPERM" });
  const move = vi
    .fn()
    .mockImplementationOnce(() => {
      throw locked;
    })
    .mockReturnValue(undefined);
  replaceConfig("temp", "dest", move);
  expect(move).toHaveBeenCalledTimes(2);
  const fail = vi.fn(() => {
    throw Object.assign(new Error("full"), { code: "ENOSPC" });
  });
  expect(() => replaceConfig("temp", "dest", fail)).toThrow("full");
  expect(fail).toHaveBeenCalledTimes(1);
});

it("concurrent saves never leave a partial file", async () => {
  const results = await Promise.all(Array.from({ length: 4 }, () => cli(["git", "log", "clear"])));
  expect(
    results.map((r) => r.exitCode),
    results.map((r) => r.stderr).join("\n"),
  ).toEqual([0, 0, 0, 0]);
  expect(JSON.parse(read("config.json"))).toEqual(mergeConfig({}));
  expect(readdirSync(path()).filter((name) => name.endsWith(".tmp"))).toEqual([]);
});

it("tracks nested sets, deletes and arrays without wrapping built-in objects", () => {
  const changed = vi.fn();
  const original = {
    nested: { key: 1 } as { key?: number },
    list: [] as string[],
    date: new Date(),
    map: new Map(),
  };
  const proxy = deepWatch(original, changed);
  proxy.nested.key = 1;
  proxy.nested.key = 2;
  delete proxy.nested.key;
  delete proxy.nested.key;
  proxy.list.push("a");
  expect(changed).toHaveBeenCalledTimes(3);
  expect(proxy.nested).toBe(proxy.nested);
  expect(proxy.date).toBe(original.date);
  expect(proxy.map).toBe(original.map);
});

it("skips generated dirs, junction cycles and dangling links", () => {
  for (const dir of [
    ".next",
    "coverage",
    "target",
    "node_modules",
    "dist",
    "build",
    ".git",
    "my project",
  ]) {
    mkdirSync(path(dir));
    writeFileSync(path(dir, "package.json"), "{}");
  }
  symlinkSync(path(), path("my project", "loop"), "junction");
  symlinkSync(path("missing"), path("dangling"), "junction");
  expect(findPackages(path())).toEqual([path(), path("my project")]);
  expect(cdCommand(path("my project"))).toContain("'" + path("my project") + "'");
});

it.each(["EACCES", "EPERM", "ENOENT"])("continues scanning after %s", (code) => {
  mkdirSync(path("blocked"));
  mkdirSync(path("valid"));
  writeFileSync(path("valid", "package.json"), "{}");
  const found = findPackages(path(), (dir) => {
    if (dir === path("blocked")) throw Object.assign(new Error(), { code });
    return readdirSync(dir, { withFileTypes: true });
  });
  expect(found).toContain(path("valid"));
});

it("resolves only own script names, with fallback limited to start/dev/serve", () => {
  const scripts = { start: "a", dev: "b" };
  expect(resolveScript(scripts, "dev")).toBe("dev");
  expect(resolveScript(scripts, "serve")).toBe("start");
  expect(resolveScript(scripts, "toString")).toBeUndefined();
  expect(resolveScript(scripts, "missing")).toBeUndefined();
  writeFileSync(path("package.json"), "{broken");
  expect(() => findScripts(join(path(), "sub"))).toThrow("package.json");
});
