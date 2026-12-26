import { randomUUID } from "node:crypto";
import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isEnvironmentLabel, isRecord, SCRIPT_ID_RE } from "../../../../shared/automation.ts";
import { AppError } from "../../error.ts";

const CACHE_LIMIT = 128 * 1024;
const cacheFile = "env-cache.json";

export function automationEnvCachePath(baseDir: string) {
  return join(resolve(baseDir), cacheFile);
}

function readCache(baseDir: string): Record<string, string> {
  const path = automationEnvCachePath(baseDir);
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info) return {};
  try {
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > CACHE_LIMIT) {
      return {};
    }
    const data: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (
      !isRecord(data) ||
      data.version !== 1 ||
      !isRecord(data.values) ||
      Object.keys(data).some((key) => key !== "version" && key !== "values")
    ) {
      return {};
    }
    const values: Record<string, string> = {};
    for (const [scriptId, value] of Object.entries(data.values)) {
      if (SCRIPT_ID_RE.test(scriptId) && typeof value === "string" && isEnvironmentLabel(value)) {
        values[scriptId] = value;
      }
    }
    return values;
  } catch {
    return {};
  }
}

function assertBase(baseDir: string) {
  const base = resolve(baseDir);
  const info = lstatSync(base, { throwIfNoEntry: false });
  if (!info?.isDirectory() || info.isSymbolicLink()) {
    throw new AppError(409, "自动化缓存目录异常，未做任何写入");
  }
  return base;
}

function writeCache(baseDir: string, values: Record<string, string>) {
  const base = assertBase(baseDir);
  const path = automationEnvCachePath(base);
  const existing = lstatSync(path, { throwIfNoEntry: false });
  if (existing && (!existing.isFile() || existing.isSymbolicLink() || existing.nlink !== 1)) {
    throw new AppError(409, "自动化环境值缓存文件异常，未覆盖原文件");
  }
  const content = JSON.stringify({ version: 1, values });
  if (Buffer.byteLength(content) > CACHE_LIMIT) {
    throw new AppError(400, "自动化环境值缓存超出大小上限");
  }
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, content, { encoding: "utf8", flag: "wx", mode: 0o600, flush: true });
    renameSync(temp, path);
  } catch {
    throw new AppError(500, "无法写入自动化环境值缓存，请检查磁盘与目录权限");
  } finally {
    try {
      unlinkSync(temp);
    } catch {
      // 临时文件已重命名或不存在
    }
  }
}

export function readAutomationEnvCache(baseDir: string): Record<string, string> {
  return readCache(resolve(baseDir));
}

export function writeAutomationEnvValue(
  baseDir: string,
  scriptId: string,
  value: string,
): Record<string, string> {
  if (!SCRIPT_ID_RE.test(scriptId)) throw new AppError(400, "脚本 ID 无效");
  if (typeof value !== "string" || (value && !isEnvironmentLabel(value))) {
    throw new AppError(400, "仅允许缓存非敏感环境标签");
  }
  const base = assertBase(baseDir);
  const values = readCache(base);
  if (value) {
    if (values[scriptId] === value) return values;
    values[scriptId] = value;
  } else {
    if (!Object.hasOwn(values, scriptId)) return values;
    delete values[scriptId];
  }
  if (!Object.keys(values).length) {
    try {
      unlinkSync(automationEnvCachePath(base));
    } catch {
      // 缓存文件可能不存在
    }
    return {};
  }
  writeCache(base, values);
  return values;
}

export function clearAutomationEnvCache(baseDir: string) {
  const path = automationEnvCachePath(baseDir);
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info) return;
  if (!info.isFile() || info.isSymbolicLink()) {
    throw new AppError(409, "自动化环境值缓存文件异常，未删除");
  }
  try {
    unlinkSync(path);
  } catch {
    throw new AppError(500, "无法清理自动化环境值缓存");
  }
}
