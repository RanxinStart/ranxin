import { lstatSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
type Value = string | number | null;
type Sqlite = {
  exec: (sql: string) => void;
  query: <Row = unknown, Params extends Value[] = Value[]>(
    sql: string,
  ) => {
    get: (...args: Params) => Row | null;
    all: (...args: Params) => Row[];
    run: (...args: Params) => { changes: number };
  };
  transaction: <T>(body: () => T) => { immediate: () => T };
  close: () => void;
};

type Kind = "baseline" | "check" | "coordination";
export type LocalRecord = { id: string; revision: number; at: number; scope: string; body: string };
const require = createRequire(import.meta.url);
const fileName = "records-v1.sqlite";
function databasePath(root: string, create = false) {
  let dir = root;
  for (const part of ["workbench", ".local"]) {
    dir = join(dir, part);
    if (create) {
      try {
        mkdirSync(dir, { mode: 0o700 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    const stat = lstatSync(dir, { throwIfNoEntry: false });
    if (!stat) return;
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("工作台记录目录不能为链接");
  }
  const path = join(dir, fileName);
  for (const file of [path, path + "-journal", path + "-wal", path + "-shm"]) {
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (stat && (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1))
      throw new Error("工作台记录数据库文件不安全");
  }
  if (create || lstatSync(path, { throwIfNoEntry: false })) return path;
}
function open<T>(path: string, create: boolean, body: (db: Sqlite) => T) {
  const { Database } = require("bun:sqlite") as {
    Database: new (path: string, options: { create: boolean; strict: boolean }) => Sqlite;
  };
  const db = new Database(path, { create, strict: true });
  try {
    db.exec("PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL");
    return body(db);
  } finally {
    db.close();
  }
}
function assertVersion(db: Sqlite) {
  if (
    db.query<{ v: number }, []>("SELECT version AS v FROM record_store WHERE id=1").get()?.v !== 1
  )
    throw new Error("工作台记录数据库未完成迁移或版本不兼容");
}
export function withLocalRecords<T>(root: string, body: (db: Sqlite) => T) {
  const path = databasePath(root);
  if (!path) return;
  return open(path, false, (db) => {
    assertVersion(db);
    return body(db);
  });
}
export function insertLocalRecord(db: Sqlite, kind: Kind, row: LocalRecord) {
  return (
    db
      .query(
        "INSERT INTO records(kind,id,revision,at,scope,body) VALUES (?,?,?,?,?,?) ON CONFLICT(kind,id,revision) DO NOTHING",
      )
      .run(kind, row.id, row.revision, row.at, row.scope, row.body).changes === 1
  );
}
export function initLocalRecords(
  root: string,
  input: Partial<Record<Kind, Iterable<LocalRecord>>>,
) {
  const path = databasePath(root, true);
  if (!path) throw new Error("无法打开工作台记录数据库");
  return open(path, true, (db) =>
    db
      .transaction(() => {
        db.exec(`
      CREATE TABLE IF NOT EXISTS record_store(id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS records(
        kind TEXT NOT NULL CHECK(kind IN ('baseline','check','coordination')),
        id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), at INTEGER NOT NULL,
        scope TEXT NOT NULL, body TEXT NOT NULL CHECK(json_valid(body)), PRIMARY KEY(kind,id,revision)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS records_recent ON records(kind,at DESC,id);
      CREATE INDEX IF NOT EXISTS records_scope_recent ON records(kind,scope,at DESC,id);
    `);
        const counts = { baseline: 0, check: 0, coordination: 0 };
        if (db.query("SELECT id FROM record_store").get()) {
          assertVersion(db);
          for (const row of db
            .query<{ kind: Kind; count: number }, []>(
              "SELECT kind, COUNT(*) AS count FROM records GROUP BY kind",
            )
            .all())
            counts[row.kind] = row.count;
          return { migrated: false, counts };
        }
        if (db.query("SELECT id FROM records LIMIT 1").get())
          throw new Error("发现未确认的本机记录");
        for (const kind of ["baseline", "check", "coordination"] as const)
          for (const row of input[kind] ?? []) {
            if (!insertLocalRecord(db, kind, row)) throw new Error("旧记录 ID 或版本重复");
            counts[kind]++;
          }
        const integrity = db.query<{ quick_check: string }, []>("PRAGMA quick_check").all();
        if (integrity.length !== 1 || integrity[0]?.quick_check !== "ok")
          throw new Error("工作台记录库完整性校验失败");
        db.exec("INSERT INTO record_store(id,version) VALUES (1,1)");
        return { migrated: true, counts };
      })
      .immediate(),
  );
}
