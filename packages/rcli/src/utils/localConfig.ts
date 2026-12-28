import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import defaults from "../../rcli.config";
import { deepWatch } from "./watch";

type Config = typeof defaults.defaultCache;
export type TModuleConfig<K extends keyof Config> = Config[K];

export function getConfigPath() {
  return process.env.RCLI_CONFIG_PATH
    ? resolve(process.env.RCLI_CONFIG_PATH)
    : join(homedir(), defaults.cacheConfigFile);
}

function record(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError();
  return value as Record<string, unknown>;
}

export function mergeConfig(raw: unknown): Config {
  const saved = record(raw);
  const git = record(saved.git);
  const log = record(git.log);
  const memory = record(saved.memory);
  const repos = log.repos === undefined ? [] : log.repos;
  const items = memory.items === undefined ? [] : memory.items;
  if (
    !Array.isArray(repos) ||
    !repos.every((p) => typeof p === "string" && p.trim()) ||
    !Array.isArray(items) ||
    !items.every((i) => typeof i?.key === "string" && typeof i.value === "string")
  ) {
    throw new TypeError();
  }
  const base = structuredClone(defaults.defaultCache.git.log.lastOptions);
  const old = record(log.lastOptions);
  const options = { ...base, ...old, authorArr: base.authorArr, timeRangeArr: base.timeRangeArr };
  for (const key of ["timeRange", "author", "authorCustom", "messagePrefix"] as const) {
    if (typeof options[key] !== "string") throw new TypeError();
  }
  if (!base.timeRangeArr.includes(options.timeRange)) options.timeRange = base.timeRange;
  // Older versions saved a literal username in place of a menu choice.
  if (!base.authorArr.includes(options.author)) {
    options.authorCustom = options.author;
    options.author = options.authorCustom ? "其他用户" : base.author;
  }
  return {
    ...saved,
    git: { ...git, log: { ...log, repos: [...repos], lastOptions: options } },
    memory: { ...memory, items: structuredClone(items) },
  };
}

export function loadConfig(file = getConfigPath()) {
  let raw: string;
  try {
    raw = readFileSync(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return mergeConfig({});
    throw e;
  }
  try {
    return mergeConfig(JSON.parse(raw));
  } catch {
    const backup = file + ".broken-" + randomUUID();
    writeFileSync(backup, raw, { flag: "wx", mode: 0o600 });
    throw new Error("配置损坏，原文件未改动。请修复 " + file + "，备份位于 " + backup);
  }
}

// Windows may briefly deny replacement while another process holds the old file.
// Keep the previous file intact even if every rename attempt fails.
export function replaceConfig(temp: string, file: string, move = renameSync) {
  for (let attempt = 0; ; attempt++) {
    try {
      move(temp, file);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= 5 || (code !== "EPERM" && code !== "EBUSY")) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5 * 2 ** attempt);
    }
  }
}

export function saveConfig(config: Config, file = getConfigPath()) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temp, JSON.stringify(config, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    replaceConfig(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function useLocalConfig<K extends keyof Config>(key: K): Config[K] {
  const file = getConfigPath();
  const config = loadConfig(file);
  return deepWatch(config[key], () => saveConfig(config, file));
}
