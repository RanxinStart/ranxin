import { EventEmitter } from "node:events";
import { lstatSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

type Statement = { all: (...args: unknown[]) => unknown[]; run: (...args: unknown[]) => { changes: number } };
type Sqlite = { exec: (sql: string) => void; query: (sql: string) => Statement; close: () => void };
const require = createRequire(import.meta.url);
const signals = new EventEmitter();
signals.setMaxListeners(0);
const key = (root: string) => process.platform === "win32" ? resolve(root).toLowerCase() : resolve(root);
export function subscribeTaskEvents(root: string, onCommit: () => void) {
  const id = key(root);
  signals.on(id, onCommit);
  return () => { signals.off(id, onCommit); };
}
export function taskStorePath(root: string) {
  return join(root, "workbench", ".local", "task-queue.sqlite");
}
function stat(path: string) {
  try { return lstatSync(path); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return undefined;
  }
}
function verifyPath(root: string, create: boolean) {
  const path = taskStorePath(root);
  let dir = root;
  for (const part of ["workbench", ".local"]) {
    dir = join(dir, part);
    const s = stat(dir);
    if (!s && !create) return false;
    if (!s?.isDirectory() || s.isSymbolicLink()) throw new Error("任务数据库目录异常");
  }
  const main = stat(path);
  for (const file of [path, path + "-journal", path + "-wal", path + "-shm"]) {
    const s = stat(file);
    if (s && (!s.isFile() || s.isSymbolicLink() || s.nlink !== 1)) throw new Error("任务数据库文件异常");
  }
  return !!main;
}
export function hasTaskSqlite(root: string) {
  return verifyPath(root, false);
}
function useStore<T>(root: string, create: boolean, body: (db: Sqlite) => T): T {
  const exists = verifyPath(root, create);
  if (!exists && !create) throw new Error("任务数据库还未启用");
  const { Database } = require("bun:sqlite") as { Database: new(path: string, options: { create: boolean }) => Sqlite };
  const db = new Database(taskStorePath(root), { create });
  try {
    db.exec("PRAGMA busy_timeout=2500");
    return body(db);
  } finally {
    db.close();
  }
}
function checkVersion(db: Sqlite) {
  const [version] = db.query("SELECT version FROM task_store WHERE id=1").all() as { version: number }[];
  if (version?.version !== 1) throw new Error("任务数据库尚未完成迁移或版本不兼容");
}
export function readTaskStore(root: string): string[] {
  return useStore(root, false, (db) => {
    checkVersion(db);
    const rows = db.query("SELECT seq,event FROM task_events ORDER BY seq").all() as { seq: number; event: string }[];
    return rows.map(({ seq, event }, i) => {
      if (seq !== i + 1) throw new Error("任务数据库序号不连续");
      return event;
    });
  });
}
export function appendTaskStore(root: string, expected: number, event: string) {
  const committed = useStore(root, false, (db) => {
    checkVersion(db);
    return db.query("INSERT INTO task_events(seq,event) SELECT ?,? WHERE (SELECT COALESCE(MAX(seq),0) FROM task_events)=?").run(expected+1,event,expected).changes === 1;
  });
  if (committed) signals.emit(key(root));
  return committed;
}
export function initTaskStore(root: string, data: string[]) {
  return useStore(root, true, (db) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec("CREATE TABLE IF NOT EXISTS task_store(id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS task_events(seq INTEGER PRIMARY KEY CHECK(seq>0), event TEXT NOT NULL)");
      const rows = db.query("SELECT version FROM task_store WHERE id=1").all();
      if (rows.length) {
        checkVersion(db);
        db.exec("COMMIT");
        return false;
      }
      if (db.query("SELECT seq FROM task_events LIMIT 1").all().length) throw new Error("迁移中的数据库存在未确认记录");
      const insert = db.query("INSERT INTO task_events(seq,event) VALUES (?,?)");
      for (const [i,event] of data.entries()) insert.run(i+1,event);
      db.exec("INSERT INTO task_store(id,version) VALUES (1,1); COMMIT");
      return true;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  });
}
