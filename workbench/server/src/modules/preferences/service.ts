import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  isPreferenceKey,
  isPreferenceValue,
  type PreferencePatch,
  type Preferences,
  preferenceKeys,
} from "../../../../shared/preferences.ts";
import { AppError } from "../../error.ts";

export const preferenceLimit = 8 * 1024;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validEnvelope(input: unknown, patch: boolean): input is { preferences: PreferencePatch } {
  return (
    record(input) &&
    Object.keys(input).length === 1 &&
    Object.hasOwn(input, "preferences") &&
    record(input.preferences) &&
    Object.entries(input.preferences).every(
      ([key, value]) =>
        isPreferenceKey(key) && ((patch && value === null) || isPreferenceValue(key, value)),
    )
  );
}

function read(path: string): Preferences {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info) return {};
  const invalid = new AppError(409, "工作台偏好文件异常，未覆盖原文件");
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > preferenceLimit)
    throw invalid;
  const data: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!validEnvelope(data, false)) throw invalid;
  return data.preferences as Preferences;
}

function replace(path: string, preferences: Preferences) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify({ preferences }, null, 2), {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    renameSync(temporary, path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      try {
        unlinkSync(temporary);
      } catch {
        // 临时文件可能未创建，不改写原件。
      }
    }
    throw error;
  }
}

// 单实例桌面只写一个小文件；读取、逐键合并、同目录替换之间不让出事件循环。
export function desktopPreferences(base: string, patch?: unknown): Preferences {
  if (patch !== undefined && !validEnvelope(patch, true)) {
    throw new AppError(400, "只接受已登记的界面偏好及其合法取值");
  }
  try {
    let directory = base;
    for (const part of ["Ranxin", "Workbench"]) {
      directory = join(directory, part);
      const info = lstatSync(directory, { throwIfNoEntry: false });
      if (!info) {
        if (!patch) return {};
        mkdirSync(directory, { mode: 0o700 });
      } else if (!info.isDirectory() || info.isSymbolicLink()) {
        throw new AppError(409, "工作台偏好目录异常");
      }
    }
    const path = join(directory, "preferences-v1.json");
    const preferences = read(path);
    if (!patch) return preferences;
    let changed = false;
    for (const key of preferenceKeys) {
      const value = patch.preferences[key];
      if (value === undefined || (value ?? undefined) === preferences[key]) continue;
      if (value === null) delete preferences[key];
      else preferences[key] = value;
      changed = true;
    }
    if (changed) replace(path, preferences);
    return preferences;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof SyntaxError) throw new AppError(409, "工作台偏好文件损坏，未覆盖原文件");
    throw new AppError(500, "无法读写本机工作台偏好");
  }
}
