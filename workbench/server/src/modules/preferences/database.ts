import { lstatSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { AppError } from "../../error.ts";

type Value = string | number | null;
type Database = {
  exec: (sql: string) => void;
  query: <Row = unknown, Params extends Value[] = Value[]>(
    sql: string,
  ) => {
    get: (...args: Params) => Row | null;
    all: (...args: Params) => Row[];
    run: (...args: Params) => unknown;
  };
  transaction: <T>(fn: () => T) => { immediate: () => T };
  close: () => void;
};
const require = createRequire(import.meta.url);
export const settingsFilename = "settings-v1.sqlite3";

function directory(base: string, create: boolean) {
  let current = base;
  for (const part of ["Ranxin", "Workbench"]) {
    current = join(current, part);
    const info = lstatSync(current, { throwIfNoEntry: false });
    if (!info) {
      if (!create) return;
      try {
        mkdirSync(current, { mode: 0o700 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
      const created = lstatSync(current);
      if (!created.isDirectory() || created.isSymbolicLink())
        throw new AppError(409, "工作台个人设置目录异常");
    } else if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new AppError(409, "工作台个人设置目录异常");
    }
  }
  return current;
}

function checkedFile(file: string, limit = Infinity) {
  const info = lstatSync(file, { throwIfNoEntry: false });
  if (!info) return false;
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > limit)
    throw new AppError(409, "工作台设置文件异常，未覆盖原文件");
  return true;
}

export function legacyJson(file: string, limit: number): unknown {
  if (!checkedFile(file, limit)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new AppError(409, "旧设置文件损坏，保留原文件，未迁移");
  }
}

export function withSettings<T>(
  base: string,
  create: boolean,
  use: (db: Database, directory: string) => T,
): T | undefined {
  let db: Database | undefined;
  try {
    const path = directory(base, create);
    if (!path) return;
    const file = join(path, settingsFilename);
    for (const suffix of ["", "-journal", "-wal", "-shm"]) checkedFile(file + suffix);
    const { Database } = require("bun:sqlite") as {
      Database: new (path: string, options: { create: boolean; strict: boolean }) => Database;
    };
    db = new Database(file, { create: true, strict: true });
    db.exec("PRAGMA busy_timeout=1500; PRAGMA synchronous=FULL;");
    const opened = db;
    return db
      .transaction(() => {
        const version = opened
          .query<{ user_version: number }, []>("PRAGMA user_version")
          .get()?.user_version;
        if (version !== 0 && version !== 1) throw new AppError(409, "工作台设置数据库版本不兼容");
        if (version === 0) {
          opened.exec(`
          CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT,
            writer TEXT,
            ordinal INTEGER NOT NULL DEFAULT 0
          );
          CREATE TABLE IF NOT EXISTS setting_migrations (name TEXT PRIMARY KEY);
          CREATE TABLE IF NOT EXISTS prompt_store (
            id INTEGER PRIMARY KEY CHECK (id=1),
            body TEXT NOT NULL,
            revision INTEGER NOT NULL
          );
          PRAGMA user_version=1;
        `);
        }
        return use(opened, path);
      })
      .immediate();
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(500, "无法读写工作台设置数据库，请稍后重试");
  } finally {
    db?.close();
  }
}

export function migrate(db: Database, name: string, importer: () => void) {
  if (db.query("SELECT name FROM setting_migrations WHERE name=?").get(name)) return;
  importer();
  db.query("INSERT INTO setting_migrations (name) VALUES (?)").run(name);
}
