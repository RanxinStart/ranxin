import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { automation } from "../../scripts/automation.ts";
import type { AutomationScript, AutomationState } from "../../shared/automation.ts";
import { defaultAutomationParam } from "../../shared/automation.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { AutomationSecretEnv } from "../src/modules/automation/secret-env.ts";
import { AutomationStore } from "../src/modules/automation/store.ts";

function fixture() {
  const base = mkdtempSync(join(tmpdir(), "rx-env-migration-"));
  const registry = new AutomationStore(base);
  const target = registry.createTarget({
    name: "Isolated target",
    host: "example.invalid",
    note: "",
    port: 22,
  });
  const script = registry.createScript({
    name: "Isolated script",
    description: "",
    kind: "ssh",
    targetId: target.id,
    shell: "bash",
    body: "",
    steps: [{ name: "Build", body: 'test -n "{{test_password}}"' }],
    params: [
      { ...defaultAutomationParam("test_password"), secret: true, required: true },
      { ...defaultAutomationParam("test_token"), secret: true, required: false },
    ],
    timeoutSec: 30,
  });
  return { base, target, script };
}

test("approved logging update preserves saved environment under new revision across reopen", () => {
  const { base, target, script } = fixture();
  const mock = { test_password: "unit-only-not-a-real-password" };
  try {
    new AutomationSecretEnv(base).save(script, target, mock);
    const env = new AutomationSecretEnv(base);
    expect(env.read(script, target)).toEqual(mock);
    const next = {
      ...script,
      revision: script.revision + 1,
      steps: [
        { name: "Build", body: 'printf "RX_PROGRESS: building\\n"\ntest -n "{{test_password}}"' },
      ],
      params: [...script.params].reverse(),
    };
    expect(env.read(next, target)).toEqual({});
    expect(env.preserveScriptUpdate(script, next, target)).toBe("preserved");
    expect(env.preserveScriptUpdate(script, next, target)).toBe("incompatible");
    const reopened = new AutomationSecretEnv(base);
    expect(reopened.read(next, target)).toEqual(mock);
    expect(reopened.read(script, target)).toEqual({});
    expect(
      readFileSync(join(base, "secret-env.sqlite")).includes(Buffer.from(mock.test_password)),
    ).toBe(false);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("preserving saved environment rejects changed destination, runtime, or secret contract", () => {
  const { base, target, script } = fixture();
  const mock = { test_password: "unit-only-second-mock" };
  try {
    const env = new AutomationSecretEnv(base);
    env.save(script, target, mock);
    const next: AutomationScript = { ...script, revision: script.revision + 1 };
    expect(env.preserveScriptUpdate(script, next, undefined)).toBe("incompatible");
    expect(
      env.preserveScriptUpdate(script, next, { ...target, revision: target.revision + 1 }),
    ).toBe("incompatible");
    expect(env.preserveScriptUpdate(script, { ...next, targetId: "t-ffff0000ffff" }, target)).toBe(
      "incompatible",
    );
    expect(env.preserveScriptUpdate(script, { ...next, shell: "sh" }, target)).toBe("incompatible");
    expect(env.preserveScriptUpdate(script, { ...next, steps: undefined }, target)).toBe(
      "incompatible",
    );
    expect(
      env.preserveScriptUpdate(
        script,
        {
          ...next,
          params: script.params.map((p) => ({ ...p, pattern: "changed" })),
        },
        target,
      ),
    ).toBe("incompatible");
    expect(
      env.preserveScriptUpdate(script, { ...next, params: script.params.slice(1) }, target),
    ).toBe("incompatible");
    expect(env.read(next, target)).toEqual({});
    expect(env.read(script, target)).toEqual(mock);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("old saved field names are migrated once and status never decrypts the row", () => {
  const { base, target, script } = fixture();
  const value = "unit-only-legacy-mock";
  try {
    new AutomationSecretEnv(base).save(script, target, { test_password: value });
    const db = new Database(join(base, "secret-env.sqlite"));
    db.exec("ALTER TABLE secret_env DROP COLUMN names");
    db.close();
    const reopened = new AutomationSecretEnv(base);
    reopened.restoreNames([script], [target]);
    expect(reopened.savedNames(script, target)).toEqual(["test_password"]);

    // Status has already stored only the names. Subsequent lookups do not open the encrypted blob.
    const verify = new Database(join(base, "secret-env.sqlite"));
    verify.exec("UPDATE secret_env SET sealed='invalid-test-data'");
    verify.close();
    expect(reopened.savedNames(script, target)).toEqual(["test_password"]);
    expect(() => reopened.read(script, target)).toThrow();
    expect(readFileSync(join(base, "secret-env.sqlite")).includes(Buffer.from(value))).toBe(false);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("CLI and loopback API preserve only an explicit compatible edit and report incompatible edits", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-env-update-api-"));
  const base = join(root, "automation");
  const server = createWorkbenchServer({ ...loadConfig(), root, automationBase: base });
  try {
    for (let port = 23930; port < 23945; port++) {
      const bound = await new Promise<boolean>((resolve, reject) => {
        const handle = (error: NodeJS.ErrnoException) =>
          error.code === "EADDRINUSE" ? resolve(false) : reject(error);
        server.once("error", handle);
        server.listen(port, "127.0.0.1", () => {
          server.removeListener("error", handle);
          resolve(true);
        });
      });
      if (bound) break;
    }
    const address = server.address();
    if (!address || typeof address === "string") throw Error("缺少隔离测试端口");
    const origin = "http://127.0.0.1:" + address.port;
    const prefix = origin + "/api/automation/";
    const call = (op: string, body: unknown) => automation(op, body, address.port);
    const route = async (path: string, body?: unknown) => {
      const response = await fetch(prefix + path, {
        method: body === undefined ? "GET" : "PUT",
        headers: {
          origin,
          "x-ranxin-action": "automation-write",
          "content-type": "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      expect(response.ok).toBe(true);
      return response.json();
    };
    const target = (await call("target-register", {
      name: "Isolated host",
      host: "example.invalid",
      port: 22,
      note: "",
    })) as { id: string };
    const draft = {
      name: "Offline credential fixture",
      description: "",
      kind: "ssh",
      targetId: target.id,
      shell: "bash",
      body: "",
      steps: [{ name: "Build", body: 'test -n "{{test_password}}"' }],
      params: [{ ...defaultAutomationParam("test_password"), secret: true, required: true }],
      timeoutSec: 30,
    };
    const { id } = (await call("register", draft)) as { id: string };
    const value = "fixture-not-a-real-password";
    const put = (revision: number) =>
      route("scripts/" + id + "/environment", { revision, values: { test_password: value } });
    const state = () => route("state") as Promise<AutomationState>;
    await put(1);
    const kept = await call("update", { ...draft, id, revision: 1, keepSavedEnvironment: true });
    expect(kept).toMatchObject({ id, revision: 2, savedEnvironment: "preserved" });
    const s = await state();
    expect(s.savedSecrets?.[id]).toEqual(["test_password"]);
    expect(s.runs).toEqual([]);
    expect(JSON.stringify(s)).not.toContain(value);

    const skipped = await call("update", { ...draft, id, revision: 2 });
    expect(skipped).not.toHaveProperty("savedEnvironment");
    expect((await state()).savedSecrets?.[id]).toEqual([]);

    await put(3);
    const changed = { ...draft, params: draft.params.map((p) => ({ ...p, pattern: ".{8,}" })) };
    const incompatible = await call("update", {
      ...changed,
      id,
      revision: 3,
      keepSavedEnvironment: true,
    });
    expect(incompatible).toMatchObject({ id, revision: 4, savedEnvironment: "incompatible" });
    expect((await state()).savedSecrets?.[id]).toEqual([]);

    await put(4);
    const damaged = new Database(join(base, "secret-env.sqlite"));
    damaged.exec("UPDATE secret_env SET sealed='invalid-test-data'");
    damaged.close();
    const failed = await call("update", {
      ...changed,
      id,
      revision: 4,
      keepSavedEnvironment: true,
    });
    expect(failed).toMatchObject({ id, revision: 5, savedEnvironment: "failed" });
    const final = await state();
    expect(final.savedSecrets?.[id]).toEqual([]);
    expect(final.runs).toEqual([]);
    expect(final.scripts.find((script) => script.id === id)?.revision).toBe(5);
  } finally {
    server.closeAllConnections();
    if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  }
}, 15000);
