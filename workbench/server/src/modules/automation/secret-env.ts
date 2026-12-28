import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import type { AutomationScript, AutomationTarget } from "../../../../shared/automation.ts";
import { AppError } from "../../error.ts";

type Db = {
  exec(sql: string): void;
  query<T = unknown>(sql: string): { all(...args: string[]): T[]; run(...args: string[]): unknown };
  transaction<T>(body: () => T): () => T;
  close(): void;
};
const require = createRequire(import.meta.url);
const failure = () => new AppError(500, "自动化加密环境不可用，请检查本机存储或清除后重新保存");

function safeFile(path: string) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)) throw failure();
  return stat;
}

function secretContract(script: AutomationScript) {
  return JSON.stringify(
    script.params
      .filter((param) => param.secret)
      .map((param) => JSON.stringify([param.name, param.required, param.pattern]))
      .sort(),
  );
}

function checkedValues(script: AutomationScript, values: unknown): Record<string, string> {
  if (typeof values !== "object" || values === null || Array.isArray(values)) throw failure();
  const record = values as Record<string, unknown>;
  return Object.fromEntries(
    script.params.flatMap((p) => {
      const value = record[p.name];
      return p.secret && typeof value === "string" && value ? [[p.name, value]] : [];
    }),
  );
}

export class AutomationSecretEnv {
  constructor(private readonly base: string) {}

  private withDb<T>(create: boolean, fn: (db: Db) => T): T | undefined {
    const path = join(this.base, "secret-env.sqlite");
    try {
      for (const suffix of ["", "-journal", "-wal", "-shm"]) safeFile(path + suffix);
      if (!create && !safeFile(path)) return;
      const { Database } = require("bun:sqlite") as {
        Database: new (path: string, options: { create: boolean; strict: boolean }) => Db;
      };
      const db = new Database(path, { create, strict: true });
      try {
        db.exec("PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON");
        if (create) this.ensureNamesColumn(db);
        return fn(db);
      } finally {
        db.close();
      }
    } catch {
      throw failure();
    }
  }

  private ensureNamesColumn(db: Db) {
    db.transaction(() => {
      db.exec(
        "CREATE TABLE IF NOT EXISTS secret_env (script_id TEXT PRIMARY KEY, scope TEXT NOT NULL, sealed TEXT NOT NULL, names TEXT)",
      );
      if (
        !db
          .query<{ name: string }>("PRAGMA table_info(secret_env)")
          .all()
          .some((c) => c.name === "names")
      )
        db.exec("ALTER TABLE secret_env ADD COLUMN names TEXT");
    })();
  }

  private key(create: boolean) {
    const path = join(this.base, "secret-env.key");
    if (!safeFile(path) && create) {
      try {
        writeFileSync(path, randomBytes(32), { flag: "wx", mode: 0o600 });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      }
    }
    if (!safeFile(path)) throw failure();
    const key = readFileSync(path);
    if (key.length !== 32) throw failure();
    return key;
  }

  private scope(script: AutomationScript, target?: AutomationTarget) {
    return JSON.stringify([script.id, script.revision, target?.id ?? "", target?.revision ?? 0]);
  }

  private select(db: Db, id: string, scope: string) {
    return db
      .query<{ sealed: string }>("SELECT sealed FROM secret_env WHERE script_id=? AND scope=?")
      .all(id, scope)[0];
  }

  private open(sealed: string, scope: string, key: Buffer): unknown {
    const [iv, tag, ciphertext] = sealed.split(".");
    if (!iv || !tag || !ciphertext) throw failure();
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
    decipher.setAAD(Buffer.from(scope));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return JSON.parse(
      Buffer.concat([
        decipher.update(Buffer.from(ciphertext, "base64")),
        decipher.final(),
      ]).toString("utf8"),
    );
  }

  private seal(values: Record<string, string>, scope: string, key: Buffer) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(Buffer.from(scope));
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(values), "utf8"),
      cipher.final(),
    ]);
    return [iv, cipher.getAuthTag(), ciphertext].map((v) => v.toString("base64")).join(".");
  }

  /** Add status metadata once for legacy sealed rows, without exposing credential values. */
  restoreNames(scripts: readonly AutomationScript[], targets: readonly AutomationTarget[]) {
    this.withDb(false, (db) => {
      this.ensureNamesColumn(db);
      const targetById = new Map(targets.map((target) => [target.id, target]));
      db.transaction(() => {
        for (const script of scripts) {
          const scope = this.scope(script, targetById.get(script.targetId));
          const row = db
            .query<{ sealed: string }>(
              "SELECT sealed FROM secret_env WHERE script_id=? AND scope=? AND names IS NULL",
            )
            .all(script.id, scope)[0];
          if (!row) continue;
          try {
            const values = checkedValues(script, this.open(row.sealed, scope, this.key(false)));
            db.query("UPDATE secret_env SET names=? WHERE script_id=? AND scope=?").run(
              JSON.stringify(Object.keys(values)),
              script.id,
              scope,
            );
          } catch {
            // Failed authentication leaves the row untouched and unavailable.
          }
        }
      })();
    });
  }

  savedNames(script: AutomationScript, target?: AutomationTarget): string[] {
    if (safeFile(join(this.base, "secret-env.key"))?.size !== 32) return [];
    return (
      this.withDb(false, (db) => {
        const row = db
          .query<{ names: string | null }>(
            "SELECT names FROM secret_env WHERE script_id=? AND scope=?",
          )
          .all(script.id, this.scope(script, target))[0];
        const decoded: unknown = row?.names ? JSON.parse(row.names) : null;
        if (!Array.isArray(decoded)) return [];
        const names = new Set(decoded);
        return script.params.filter((p) => p.secret && names.has(p.name)).map((p) => p.name);
      }) ?? []
    );
  }

  read(script: AutomationScript, target?: AutomationTarget): Record<string, string> {
    const scope = this.scope(script, target);
    return (
      this.withDb(false, (db) => {
        const row = this.select(db, script.id, scope);
        return row ? checkedValues(script, this.open(row.sealed, scope, this.key(false))) : {};
      }) ?? {}
    );
  }

  save(
    script: AutomationScript,
    target: AutomationTarget | undefined,
    values: Record<string, string>,
  ) {
    const stored = checkedValues(script, values);
    if (!Object.keys(stored).length) {
      this.clear(script.id);
      return;
    }
    const scope = this.scope(script, target);
    this.withDb(true, (db) => {
      const sealed = this.seal(stored, scope, this.key(true));
      db.query(
        "INSERT INTO secret_env(script_id,scope,sealed,names) VALUES(?,?,?,?) ON CONFLICT(script_id) DO UPDATE SET scope=excluded.scope,sealed=excluded.sealed,names=excluded.names",
      ).run(script.id, scope, sealed, JSON.stringify(Object.keys(stored)));
    });
  }

  /** Called only for an explicitly approved, credential-compatible update. */
  preserveScriptUpdate(
    previous: AutomationScript,
    next: AutomationScript,
    target: AutomationTarget | undefined,
  ): "preserved" | "not-saved" | "incompatible" {
    if (
      previous.id !== next.id ||
      next.revision !== previous.revision + 1 ||
      previous.kind !== next.kind ||
      previous.shell !== next.shell ||
      previous.targetId !== next.targetId ||
      Boolean(previous.steps?.length) !== Boolean(next.steps?.length) ||
      (next.kind === "ssh" ? target?.id !== next.targetId : target !== undefined) ||
      secretContract(previous) !== secretContract(next)
    ) {
      return "incompatible";
    }

    const oldScope = this.scope(previous, target);
    const newScope = this.scope(next, target);
    return (
      this.withDb(false, (db) => {
        this.ensureNamesColumn(db);
        return db.transaction(() => {
          const row = this.select(db, previous.id, oldScope);
          if (!row) {
            const existing = db
              .query("SELECT 1 FROM secret_env WHERE script_id=?")
              .all(previous.id);
            return existing.length ? "incompatible" : "not-saved";
          }
          const key = this.key(false);
          const values = checkedValues(previous, this.open(row.sealed, oldScope, key));
          const sealed = this.seal(values, newScope, key);
          db.query(
            "UPDATE secret_env SET scope=?, sealed=?, names=? WHERE script_id=? AND scope=?",
          ).run(newScope, sealed, JSON.stringify(Object.keys(values)), previous.id, oldScope);
          return "preserved";
        })();
      }) ?? "not-saved"
    );
  }

  clear(id: string) {
    this.withDb(false, (db) => db.query("DELETE FROM secret_env WHERE script_id=?").run(id));
  }
}
