import { join } from "node:path";
import {
  isPreferenceKey,
  isPreferenceValue,
  type PreferencePatch,
  type Preferences,
} from "../../../../shared/preferences.ts";
import { AppError } from "../../error.ts";
import { legacyJson, migrate, withSettings } from "./database.ts";

export const preferenceLimit = 32 * 1024;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

type SettingPatch = {
  preferences: PreferencePatch;
  importMissing?: true;
  writer?: string;
  ordinal?: number;
};

function validEnvelope(input: unknown, patch: boolean): input is SettingPatch {
  if (!record(input) || !record(input.preferences)) return false;
  if (
    Object.keys(input).some(
      (key) =>
        !["preferences", ...(patch ? ["importMissing", "writer", "ordinal"] : [])].includes(key),
    )
  )
    return false;
  if (
    input.importMissing !== undefined &&
    (input.importMissing !== true || input.writer !== undefined || input.ordinal !== undefined)
  )
    return false;
  if (input.writer !== undefined || input.ordinal !== undefined) {
    if (
      typeof input.writer !== "string" ||
      !/^[0-9a-f-]{36}$/.test(input.writer) ||
      typeof input.ordinal !== "number" ||
      !Number.isSafeInteger(input.ordinal) ||
      input.ordinal <= 0
    )
      return false;
  }
  return Object.entries(input.preferences).every(
    ([key, value]) =>
      isPreferenceKey(key) &&
      ((patch && !input.importMissing && value === null) || isPreferenceValue(key, value)),
  );
}

export function desktopPreferences(base: string, patch?: unknown): Preferences {
  if (patch !== undefined && !validEnvelope(patch, true))
    throw new AppError(400, "只接受已登记的界面偏好及其合法取值");
  return (
    withSettings(base, patch !== undefined, (db, directory) => {
      const insertMissing = db.query("INSERT OR IGNORE INTO settings(key,value) VALUES (?,?)");
      migrate(db, "preferences-v1", () => {
        const old = legacyJson(join(directory, "preferences-v1.json"), 8 * 1024);
        if (old === undefined) return;
        if (!validEnvelope(old, false)) throw new AppError(409, "旧工作台偏好内容异常，未迁移");
        for (const [key, value] of Object.entries(old.preferences)) insertMissing.run(key, value);
      });
      if (patch?.importMissing) {
        for (const [key, value] of Object.entries(patch.preferences)) insertMissing.run(key, value);
      } else if (patch) {
        const replace = db.query(`
        INSERT INTO settings(key,value,writer,ordinal) VALUES (?,?,?,?)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,writer=excluded.writer,ordinal=excluded.ordinal
        WHERE excluded.writer IS NULL OR settings.writer IS NOT excluded.writer OR settings.ordinal < excluded.ordinal
      `);
        for (const [key, value] of Object.entries(patch.preferences))
          replace.run(key, value, patch.writer ?? null, patch.ordinal ?? 0);
      }
      const preferences: Preferences = {};
      for (const { key, value } of db
        .query<{ key: string; value: string | null }, []>("SELECT key,value FROM settings")
        .all()) {
        if (value === null && isPreferenceKey(key)) continue;
        if (!isPreferenceKey(key) || !isPreferenceValue(key, value))
          throw new AppError(409, "设置数据库含无效偏好，未覆盖");
        preferences[key] = value;
      }
      return preferences;
    }) ?? {}
  );
}
