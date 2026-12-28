import { afterEach, expect, test } from "bun:test";
import { type ChildProcess, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import {
  type AutomationLogEvent,
  type AutomationParam,
  type AutomationRun,
  type AutomationScript,
  type AutomationState,
  type AutomationTarget,
  defaultAutomationParam,
  extractParamNames,
  fillAutomationScript,
  isValidSshHost,
  redactText,
  safeStreamCut,
  secretVariants,
  sshCommandArgs,
  syncAutomationParams,
  validateAutomationValues,
  validateScriptDraft,
  validateTargetDraft,
} from "../../shared/automation.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { resolveExecutables } from "../src/modules/automation/executors.ts";
import { AutomationManager, type SpawnLike } from "../src/modules/automation/manager.ts";
import { extractOutputs } from "../src/modules/automation/steps.ts";
import { AutomationStore } from "../src/modules/automation/store.ts";

const cleanups: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  while (cleanups.length) {
    const cleanup = cleanups.pop();
    await cleanup?.();
  }
});

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  cleanups.push(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 });
  });
  return dir;
}

function closeServer(server: ReturnType<typeof createWorkbenchServer>) {
  return new Promise<void>((resolve) => {
    if (!server.listening) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, 3000);
    server.close(() => {
      clearTimeout(timer);
      resolve();
    });
    server.closeAllConnections?.();
  });
}

async function startServer(baseDir: string) {
  const config = {
    ...loadConfig(),
    automationBase: baseDir,
    servicesBase: join(baseDir, "services"),
  };
  const server = createWorkbenchServer(config);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${address.port}`;
  cleanups.push(() => closeServer(server));
  return { server, origin, port: address.port };
}

async function api(
  origin: string,
  path: string,
  options: {
    method?: string;
    body?: unknown;
    action?: string | null;
    headers?: Record<string, string>;
  } = {},
) {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { origin };
  if (method !== "GET") {
    headers["content-type"] = "application/json";
    if (options.action !== null) headers["x-ranxin-action"] = options.action ?? "automation-write";
  }
  Object.assign(headers, options.headers ?? {});
  const response = await fetch(`${origin}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let data: unknown = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: response.status, data, text };
}

function rawRequest(
  port: number,
  path: string,
  options: {
    method?: string;
    host?: string;
    origin?: string;
    headers?: Record<string, string>;
    body?: string;
  },
) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const body = options.body ?? "";
    const req = httpRequest(
      {
        hostname: "127.0.0.1",
        port,
        path,
        method: options.method ?? "GET",
        headers: {
          ...(options.host ? { host: options.host } : {}),
          ...(options.origin ? { origin: options.origin } : {}),
          "content-type": "application/json",
          "content-length": String(Buffer.byteLength(body)),
          ...(options.headers ?? {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }),
        );
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

function scriptPayload(body: string, extra: Record<string, unknown> = {}) {
  const overrides = (extra.params ?? {}) as Record<string, Partial<AutomationParam>>;
  const params: AutomationParam[] = extractParamNames(body).map((name) => ({
    ...defaultAutomationParam(name),
    ...(overrides[name] ?? {}),
  }));
  const { params: _omit, ...rest } = extra;
  return {
    name: "测试脚本",
    description: "",
    kind: "local-powershell",
    targetId: "",
    shell: "bash",
    body,
    params,
    timeoutSec: 60,
    ...rest,
  };
}

async function waitForRun(
  origin: string,
  runId: string,
  predicate?: (run: AutomationRun) => boolean,
) {
  for (let i = 0; i < 200; i += 1) {
    const response = await api(origin, `/api/automation/runs/${runId}`);
    expect(response.status).toBe(200);
    const snapshot = response.data as { run: AutomationRun; events: AutomationLogEvent[] };
    if (snapshot.run.state !== "running" && (!predicate || predicate(snapshot.run))) {
      return snapshot;
    }
    await Bun.sleep(50);
  }
  throw new Error(`等待执行记录超时: ${runId}`);
}

interface SseResult {
  logs: AutomationLogEvent[];
  done: { state: string; exitCode: number | null; lastSeq: number } | null;
  firstMarkerAt: number;
  lastMarkerAt: number;
}

async function readSseUntilDone(origin: string, runId: string, query = ""): Promise<SseResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(`${origin}/api/automation/runs/${runId}/events${query}`, {
      signal: controller.signal,
      headers: { origin },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const reader = response.body?.getReader();
    if (!reader) throw new Error("缺少 SSE 响应体");
    const decoder = new TextDecoder();
    let buffer = "";
    let firstMarkerAt = 0;
    let lastMarkerAt = 0;
    const result: SseResult = {
      logs: [],
      done: null,
      firstMarkerAt: 0,
      lastMarkerAt: 0,
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");
        let eventName = "message";
        const dataLines: string[] = [];
        for (const line of frame.split("\n")) {
          if (line.startsWith("event:")) eventName = line.slice(6).trim();
          else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
        }
        if (!dataLines.length) continue;
        const payload = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
        if (eventName === "logs" && Array.isArray(payload.events)) {
          for (const item of payload.events as AutomationLogEvent[]) {
            result.logs.push(item);
            if (item.text.includes("第一阶段输出完成")) {
              const at = Date.now();
              if (!firstMarkerAt) firstMarkerAt = at;
              lastMarkerAt = at;
            }
          }
        } else if (eventName === "done") {
          result.done = payload as unknown as SseResult["done"];
          await reader.cancel().catch(() => {});
          result.firstMarkerAt = firstMarkerAt;
          result.lastMarkerAt = lastMarkerAt;
          return result;
        }
      }
    }
    throw new Error("SSE 流在收到 done 前结束");
  } finally {
    clearTimeout(timeout);
  }
}

function sseText(logs: readonly AutomationLogEvent[]) {
  return logs
    .slice()
    .sort((a, b) => a.seq - b.seq)
    .map((item) => item.text)
    .join("");
}

test("占位符只替换一次且非递归，参数与目标校验拦截注入和越界", () => {
  const body = "echo {{ env }} {{token}} {{missing}}";
  expect(extractParamNames(body)).toEqual(["env", "token", "missing"]);
  const rendered = fillAutomationScript(body, { env: "{{token}}", token: "abc" });
  expect(rendered).toBe("echo {{token}} abc {{missing}}");

  const base = scriptPayload("deploy {{env}} {{token}}", {
    params: {
      env: { options: ["dev", "prod"], defaultValue: "dev" },
      token: { secret: true, required: true },
    },
  });
  expect(validateScriptDraft(base).ok).toBe(true);

  const badSecretDefault = scriptPayload("echo {{token}}", {
    params: { token: { secret: true, defaultValue: "abc123" } },
  });
  expect(validateScriptDraft(badSecretDefault).ok).toBe(false);

  const withNewline = validateAutomationValues(
    { params: base.params },
    { env: "prod\nreboot", token: "abc" },
  );
  expect(withNewline.ok).toBe(false);
  const badEnum = validateAutomationValues(
    { params: base.params },
    { env: "staging", token: "abc" },
  );
  expect(badEnum.ok).toBe(false);
  const extraKey = validateAutomationValues(
    { params: base.params },
    { env: "dev", token: "abc", extra: "1" },
  );
  expect(extraKey.ok).toBe(false);

  const good = validateAutomationValues({ params: base.params }, { token: "tok-secret-1" });
  expect(good.ok).toBe(true);
  if (good.ok) {
    expect(good.values.env).toBe("dev");
    expect(good.secrets).toEqual(["tok-secret-1"]);
  }

  const regexScript = scriptPayload("echo {{branch}}", {
    params: { branch: { pattern: "^[a-z0-9-]+$" } },
  });
  expect(validateAutomationValues({ params: regexScript.params }, { branch: "feature-1" }).ok).toBe(
    true,
  );
  expect(validateAutomationValues({ params: regexScript.params }, { branch: "x; id" }).ok).toBe(
    false,
  );

  for (const bad of [
    "-oProxyCommand=calc",
    "host -oProxyCommand=calc",
    "user@host;id",
    "user@host$(id)",
    "host/path",
    "@host",
    "user@",
    "host\nid",
    "host name",
  ]) {
    expect(isValidSshHost(bad)).toBe(false);
  }
  for (const ok of ["ranxin", "deploy@10.0.0.8", "my_alias.example.com", "root@[::1]"]) {
    expect(isValidSshHost(ok)).toBe(true);
  }

  const evilTarget = validateTargetDraft({
    name: "测试",
    host: "ranxin",
    port: 22,
    note: "",
    password: "should-not-accept",
  });
  expect(evilTarget.ok).toBe(false);
  expect(
    syncAutomationParams("a {{x}} {{y}}", [
      defaultAutomationParam("x"),
      defaultAutomationParam("z"),
    ]),
  ).toHaveLength(2);
});

test("safeStreamCut 在任意分块与重叠密钥下不泄漏任何完整密钥且输出无损", () => {
  let seed = 0x12345678;
  const rand = (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % max;
  };
  const alphabet = ["A", "B", "C"];
  const secretPool = ["AB", "ABAB", "BCA", "CABC", "ABCABC"];
  for (let trial = 0; trial < 400; trial += 1) {
    const secrets = Array.from(
      { length: 1 + rand(3) },
      () => secretPool[rand(secretPool.length)] ?? "AB",
    );
    const variants = secretVariants(secrets);
    const maxVariantLen = Math.max(...variants.map((v) => v.length));
    let full = "";
    for (let i = 0, len = 20 + rand(80); i < len; i += 1) {
      if (rand(5) === 0) full += secrets[rand(secrets.length)];
      else full += alphabet[rand(alphabet.length)];
    }

    let pending = "";
    const emittedRaw: string[] = [];
    const emittedRedacted: string[] = [];
    let offset = 0;
    while (offset < full.length) {
      const size = 1 + rand(17);
      pending += full.slice(offset, offset + size);
      offset += size;
      const cut = safeStreamCut(pending, variants, maxVariantLen);
      const ready = pending.slice(0, cut);
      pending = pending.slice(cut);
      if (ready) {
        emittedRaw.push(ready);
        emittedRedacted.push(redactText(ready, variants));
      }
    }
    const cut = safeStreamCut(pending, variants, maxVariantLen);
    emittedRaw.push(pending.slice(0, cut));
    emittedRedacted.push(redactText(pending.slice(0, cut), variants));
    emittedRaw.push(pending.slice(cut));
    emittedRedacted.push(redactText(pending.slice(cut), variants));

    expect(emittedRaw.join("")).toBe(full);
    const finalText = emittedRedacted.join("");
    for (const secret of new Set(secrets)) {
      expect(finalText.includes(secret)).toBe(false);
    }
  }

  // 多段重叠短密钥同时含密码字段正则，不泄露完整值
  const mixed = redactText(
    "password=TopSecret! Bearer abcdefghijkl",
    secretVariants(["TopSecret!"]),
  );
  expect(mixed).not.toContain("TopSecret!");
  expect(mixed).not.toContain("abcdefghijkl");
});

test("HTTP 安全边界：Host、Origin、动作头、额外命令字段与代理模式", async () => {
  const base = tempDir("rx-auto-sec-");
  const { origin, port } = await startServer(base);

  const state = await api(origin, "/api/automation/state");
  expect(state.status).toBe(200);
  expect((state.data as AutomationState).capabilities.ssh).toBe(true);

  const badHost = await rawRequest(port, "/api/automation/state", { host: "evil.example.com" });
  expect(badHost.status).toBe(403);

  const noHeader = await api(origin, "/api/automation/scripts", {
    method: "POST",
    body: scriptPayload("Write-Output 1"),
    action: null,
  });
  expect(noHeader.status).toBe(403);

  const noOrigin = await rawRequest(port, "/api/automation/scripts", {
    method: "POST",
    headers: { "x-ranxin-action": "automation-write" },
    body: JSON.stringify(scriptPayload("Write-Output 1")),
  });
  expect(noOrigin.status).toBe(403);

  const evilOrigin = await api(origin, "/api/automation/scripts", {
    method: "POST",
    body: scriptPayload("Write-Output 1"),
    headers: { origin: "https://evil.example.com" },
  });
  expect(evilOrigin.status).toBe(403);
  const crossSite = await rawRequest(port, "/api/automation/runs", {
    method: "POST",
    headers: { "x-ranxin-action": "automation-run", "sec-fetch-site": "cross-site" },
    body: JSON.stringify({ scriptId: "s-000000000000", values: {} }),
  });
  expect(crossSite.status).toBe(403);

  // Vite 开发代理：Host 与 Origin 都是前端端口（23601），监听端口不同，仍允许
  const viaProxy = await rawRequest(port, "/api/automation/scripts", {
    method: "POST",
    host: "127.0.0.1:23601",
    origin: "http://127.0.0.1:23601",
    headers: { "x-ranxin-action": "automation-write", "sec-fetch-site": "same-origin" },
    body: JSON.stringify(scriptPayload("Write-Output 'proxy-ok'")),
  });
  expect(viaProxy.status).toBe(201);

  const mismatch = await rawRequest(port, "/api/automation/scripts", {
    method: "POST",
    host: "127.0.0.1:23601",
    origin: "http://127.0.0.1:9999",
    headers: { "x-ranxin-action": "automation-write" },
    body: JSON.stringify(scriptPayload("Write-Output 'no'")),
  });
  expect(mismatch.status).toBe(403);

  const traversal = await api(origin, "/api/automation/scripts/..%2F..%2Fpackage", {
    method: "DELETE",
    headers: {},
  });
  expect([400, 404]).toContain(traversal.status);

  const evilRun = await api(origin, "/api/automation/runs", {
    method: "POST",
    action: "automation-run",
    body: {
      scriptId: "s-000000000000",
      values: {},
      command: "whoami",
      host: "attacker",
    },
  });
  expect(evilRun.status).toBe(400);
  expect(JSON.stringify(evilRun.data)).not.toContain("whoami");
});

test("脚本与 SSH 连接 CRUD、revision 乐观锁与引用保护", async () => {
  const base = tempDir("rx-auto-crud-");
  const { origin } = await startServer(base);

  const createdTarget = await api(origin, "/api/automation/targets", {
    method: "POST",
    body: { name: "部署机", host: "deploy@example.internal", port: 2222, note: "测试别名" },
  });
  expect(createdTarget.status).toBe(201);
  const target = (createdTarget.data as { target: AutomationTarget }).target;

  const draft = scriptPayload("echo {{env}} on remote", {
    kind: "ssh",
    targetId: target.id,
    shell: "bash",
    params: { env: { options: ["dev", "prod"], defaultValue: "dev" } },
  });
  const createdScript = await api(origin, "/api/automation/scripts", {
    method: "POST",
    body: draft,
  });
  expect(createdScript.status).toBe(201);
  const script = (createdScript.data as { script: AutomationScript }).script;
  expect(script.targetId).toBe(target.id);

  const conflict = await api(origin, `/api/automation/scripts/${script.id}`, {
    method: "PUT",
    body: { ...draft, revision: 99 },
  });
  expect(conflict.status).toBe(409);

  const updated = await api(origin, `/api/automation/scripts/${script.id}`, {
    method: "PUT",
    body: { ...draft, name: "改名后脚本", revision: 1 },
  });
  expect(updated.status).toBe(200);
  expect((updated.data as { script: AutomationScript }).script.revision).toBe(2);

  const lockedTarget = await api(
    origin,
    `/api/automation/targets/${target.id}?revision=${target.revision}`,
    { method: "DELETE" },
  );
  expect(lockedTarget.status).toBe(409);
  expect(lockedTarget.text).toContain("引用");

  const deletedScript = await api(origin, `/api/automation/scripts/${script.id}?revision=2`, {
    method: "DELETE",
  });
  expect(deletedScript.status).toBe(200);
  const deletedTarget = await api(
    origin,
    `/api/automation/targets/${target.id}?revision=${target.revision}`,
    { method: "DELETE" },
  );
  expect(deletedTarget.status).toBe(200);

  const missingTargetScript = await api(origin, "/api/automation/scripts", {
    method: "POST",
    body: scriptPayload("echo {{env}}", {
      kind: "ssh",
      targetId: "t-ffffffffffff",
      params: { env: { options: ["dev"], defaultValue: "dev" } },
    }),
  });
  expect(missingTargetScript.status).toBe(400);
});

test("自动化 env 缓存：手动值缓存到状态并支持清除，运行成功后自动记录环境值", async () => {
  const base = tempDir("rx-auto-env-cache-");
  const { origin } = await startServer(base);
  const created = await api(origin, "/api/automation/scripts", {
    method: "POST",
    body: scriptPayload("Write-Output '{{env}}'", {
      params: { env: { label: "运行环境", required: true, defaultValue: "", options: [] } },
    }),
  });
  expect(created.status).toBe(201);
  const script = (created.data as { script: AutomationScript }).script;

  const initial = await api(origin, "/api/automation/state");
  expect(initial.status).toBe(200);
  expect((initial.data as AutomationState).envCache).toEqual({});

  const cached = await api(origin, "/api/automation/env-cache", {
    method: "PUT",
    body: { scriptId: script.id, value: "staging" },
  });
  expect(cached.status).toBe(200);
  expect((cached.data as { envCache: Record<string, string> }).envCache).toEqual({
    [script.id]: "staging",
  });
  const state = await api(origin, "/api/automation/state");
  expect((state.data as AutomationState).envCache[script.id]).toBe("staging");

  const noHeader = await api(origin, "/api/automation/env-cache", {
    method: "PUT",
    body: { scriptId: script.id, value: "prod" },
    action: null,
  });
  expect(noHeader.status).toBe(403);
  const missing = await api(origin, "/api/automation/env-cache", {
    method: "PUT",
    body: { scriptId: "s-ffffffffffff", value: "prod" },
  });
  expect([400, 404]).toContain(missing.status);
  const control = await api(origin, "/api/automation/env-cache", {
    method: "PUT",
    body: { scriptId: script.id, value: "dev\nx" },
  });
  expect(control.status).toBe(400);

  const secretScript = await api(origin, "/api/automation/scripts", {
    method: "POST",
    body: scriptPayload("Write-Output '{{env}}'", {
      params: { env: { secret: true, required: true, defaultValue: "", options: [] } },
    }),
  });
  expect(secretScript.status).toBe(201);
  const secretId = (secretScript.data as { script: AutomationScript }).script.id;
  const rejected = await api(origin, "/api/automation/env-cache", {
    method: "PUT",
    body: { scriptId: secretId, value: "prod" },
  });
  expect(rejected.status).toBe(400);

  const cleared = await api(origin, "/api/automation/env-cache", {
    method: "PUT",
    body: { scriptId: script.id, value: "" },
  });
  expect(cleared.status).toBe(200);
  expect((cleared.data as { envCache: Record<string, string> }).envCache).toEqual({});

  const started = await api(origin, "/api/automation/runs", {
    method: "POST",
    action: "automation-run",
    body: { scriptId: script.id, values: { env: "prod" } },
  });
  expect(started.status).toBe(202);
  const runId = (started.data as { run: AutomationRun }).run.id;
  const done = await waitForRun(origin, runId);
  expect(done.run.state).toBe("succeeded");
  const afterRun = await api(origin, "/api/automation/state");
  expect((afterRun.data as AutomationState).envCache[script.id]).toBe("prod");
});

test("损坏存储不导致服务崩溃且不覆盖原文件", async () => {
  const base = tempDir("rx-auto-corrupt-");
  writeFileSync(join(base, "registry.json"), "{ broken json", "utf8");
  const { origin } = await startServer(base);

  const state = await api(origin, "/api/automation/state");
  expect(state.status).toBe(409);
  expect(existsSync(join(base, "registry.json"))).toBe(true);
  expect(readFileSync(join(base, "registry.json"), "utf8")).toBe("{ broken json");
});

test("真实 PowerShell 脚本：中文实时输出、占位符替换、敏感值全链路脱敏与临时文件清理", async () => {
  const base = tempDir("rx-auto-ps-");
  const { origin } = await startServer(base);
  const secret = "Tok_9f8e7d6c5b_Secret";

  const created = await api(origin, "/api/automation/scripts", {
    method: "POST",
    body: scriptPayload(
      [
        'Write-Output "部署环境：{{env}}"',
        'Write-Output "第一阶段输出完成"',
        "Start-Sleep -Milliseconds 700",
        '$t = "{{token}}"',
        'Write-Output ("凭据长度：" + $t.Length)',
        'Write-Output "回显测试 {{token}}"',
        '[Console]::Error.WriteLine("标准错误流提示")',
      ].join("\n"),
      {
        name: "PowerShell 占位符演示",
        timeoutSec: 30,
        params: {
          env: { options: ["dev", "prod"], defaultValue: "dev", label: "环境" },
          token: { secret: true, required: true, label: "令牌" },
        },
      },
    ),
  });
  expect(created.status).toBe(201);
  const script = (created.data as { script: AutomationScript }).script;

  // 先验证 preview 接口对敏感值打码
  const preview = await api(origin, "/api/automation/preview", {
    method: "POST",
    action: "automation-run",
    body: { scriptId: script.id, values: { env: "prod", token: secret } },
  });
  expect(preview.status).toBe(200);
  expect(preview.text).toContain("部署环境：prod");
  expect(preview.text).not.toContain(secret);

  // 无效参数直接拒绝，不产生执行记录
  const badRun = await api(origin, "/api/automation/runs", {
    method: "POST",
    action: "automation-run",
    body: { scriptId: script.id, values: { env: "unknown", token: secret } },
  });
  expect(badRun.status).toBe(400);

  const started = await api(origin, "/api/automation/runs", {
    method: "POST",
    action: "automation-run",
    body: { scriptId: script.id, values: { env: "prod", token: secret } },
  });
  expect(started.status).toBe(202);
  const run = (started.data as { run: AutomationRun }).run;

  const ssePromise = readSseUntilDone(origin, run.id);
  const sse = await ssePromise;
  expect(sse.done?.state).toBe("succeeded");
  expect(sse.done?.exitCode).toBe(0);
  expect(sse.firstMarkerAt).toBeGreaterThan(0);
  const output = sseText(sse.logs);
  expect(output).toContain("部署环境：prod");
  expect(output).toContain("第一阶段输出完成");
  expect(output).toContain("标准错误流提示");
  expect(output).toContain("凭据长度：");
  expect(output).toContain(secret.length.toString());
  expect(output).not.toContain(secret);
  expect(output).toContain("******");

  const snapshot = await api(origin, `/api/automation/runs/${run.id}`);
  const snap = snapshot.data as { run: AutomationRun; events: AutomationLogEvent[] };
  expect(snap.run.state).toBe("succeeded");
  expect(snap.run.params.find((p) => p.name === "token")?.value).toBe("******");
  expect(snap.run.params.find((p) => p.name === "env")?.value).toBe("prod");

  const runsJson = readFileSync(join(base, "runs.json"), "utf8");
  expect(runsJson).not.toContain(secret);
  expect(runsJson).toContain("******");
  const logFiles = readdirSync(join(base, "logs"));
  expect(logFiles).toHaveLength(1);
  const logContent = readFileSync(join(base, "logs", logFiles[0] ?? ""), "utf8");
  expect(logContent).not.toContain(secret);
  expect(logContent).toContain("标准错误流提示");
  expect(readdirSync(join(base, "tmp"))).toHaveLength(0);
}, 20000);

test("SSE 实时流式性：进程未结束已收到前半段输出，完成后重放幂等", async () => {
  const base = tempDir("rx-auto-live-");
  const { origin } = await startServer(base);
  const created = await api(origin, "/api/automation/scripts", {
    method: "POST",
    body: scriptPayload(
      'Write-Output "第一阶段输出完成"\nStart-Sleep -Milliseconds 900\nWrite-Output "第二阶段完成"',
      { timeoutSec: 30 },
    ),
  });
  const script = (created.data as { script: AutomationScript }).script;
  const started = await api(origin, "/api/automation/runs", {
    method: "POST",
    action: "automation-run",
    body: { scriptId: script.id, values: {} },
  });
  expect(started.status).toBe(202);
  const run = (started.data as { run: AutomationRun }).run;

  const t0 = Date.now();
  const sse = await readSseUntilDone(origin, run.id);
  expect(sse.done?.state).toBe("succeeded");
  expect(sse.firstMarkerAt).toBeGreaterThan(0);
  const doneAt = Date.now();
  expect(doneAt - sse.firstMarkerAt).toBeGreaterThanOrEqual(600);
  expect(sse.firstMarkerAt - t0).toBeLessThan(2000);
  const liveText = sseText(sse.logs);
  expect(liveText).toContain("第一阶段输出完成");
  expect(liveText).toContain("第二阶段完成");

  // 已完成内存记录：after=0 重放完整缓冲；after=lastSeq 不再重发日志只结束流
  const replay = await readSseUntilDone(origin, run.id, "?after=0");
  expect(replay.done?.state).toBe("succeeded");
  expect(sseText(replay.logs)).toContain("第二阶段完成");
  const tailOnly = await readSseUntilDone(origin, run.id, `?after=${replay.done?.lastSeq ?? 0}`);
  expect(tailOnly.logs).toHaveLength(0);
  expect(tailOnly.done?.state).toBe("succeeded");
}, 20000);

test("真实 Git Bash 执行与占位符、非零退出码；真实 ssh.exe 连接失败显示过程与退出码", async () => {
  const bins = resolveExecutables();
  const base = tempDir("rx-auto-bash-ssh-");
  const { origin } = await startServer(base);

  if (bins.bash) {
    const created = await api(origin, "/api/automation/scripts", {
      method: "POST",
      body: scriptPayload("printf 'env=%s\\n' \"{{env}}\"\nprintf partial-tail\nexit 7", {
        kind: "local-bash",
        params: { env: { pattern: "^[a-z]+$", defaultValue: "staging" } },
        timeoutSec: 30,
      }),
    });
    expect(created.status).toBe(201);
    const script = (created.data as { script: AutomationScript }).script;
    const started = await api(origin, "/api/automation/runs", {
      method: "POST",
      action: "automation-run",
      body: { scriptId: script.id, values: {} },
    });
    expect(started.status).toBe(202);
    const run = (started.data as { run: AutomationRun }).run;
    const snap = await waitForRun(origin, run.id);
    expect(snap.run.state).toBe("failed");
    expect(snap.run.exitCode).toBe(7);
    const text = sseText(snap.events);
    expect(text).toContain("env=staging");
    expect(text).toContain("partial-tail");

    // 历史记录脱离内存缓冲后从磁盘日志读取（重启后场景也覆盖）
    const state = await api(origin, "/api/automation/state");
    expect((state.data as AutomationState).runs.some((item) => item.id === run.id)).toBe(true);
  }

  if (bins.ssh) {
    const targetRes = await api(origin, "/api/automation/targets", {
      method: "POST",
      body: { name: "回环未监听端口", host: "127.0.0.1", port: 1, note: "" },
    });
    const target = (targetRes.data as { target: AutomationTarget }).target;
    const created = await api(origin, "/api/automation/scripts", {
      method: "POST",
      body: scriptPayload("echo SHOULD_NOT_REACH_REMOTE {{branch}}", {
        kind: "ssh",
        targetId: target.id,
        params: { branch: { pattern: "^[a-z]+$", defaultValue: "main" } },
        timeoutSec: 30,
      }),
    });
    const script = (created.data as { script: AutomationScript }).script;
    const started = await api(origin, "/api/automation/runs", {
      method: "POST",
      action: "automation-run",
      body: { scriptId: script.id, values: {} },
    });
    expect(started.status).toBe(202);
    const run = (started.data as { run: AutomationRun }).run;
    expect(run.command).toContain("BatchMode=yes");
    expect(run.command).toContain("StrictHostKeyChecking=yes");
    expect(run.command).not.toContain("SHOULD_NOT_REACH_REMOTE");

    const snap = await waitForRun(origin, run.id);
    expect(snap.run.state).toBe("failed");
    expect(snap.run.exitCode).not.toBe(0);
    expect(
      snap.events.some((item) => item.stream === "stderr" && item.text.trim().length > 0),
    ).toBe(true);
  }
}, 25000);

test("模拟 SSH 执行验证参数数组与 stdin 渲染脚本，且含秘密文本不落盘不外泄", async () => {
  const bins = resolveExecutables();
  if (!bins.bash) return;
  const base = tempDir("rx-auto-fakessh-");
  const lifetime = new AbortController();
  const store = new AutomationStore(base);
  const target = store.createTarget({
    name: "模拟远端",
    host: "deploy@fake-host.internal",
    port: 2222,
    note: "",
  });
  const script = store.createScript({
    name: "远端替换演示",
    description: "",
    kind: "ssh",
    targetId: target.id,
    shell: "bash",
    body: 'echo "remote env={{env}}"\necho "token is {{password}}"\nexit 0',
    params: [
      { ...defaultAutomationParam("env"), pattern: "^[a-z]+$", defaultValue: "prod" },
      { ...defaultAutomationParam("password"), secret: true, required: true },
    ],
    timeoutSec: 30,
  });

  let capturedCmd = "";
  let capturedArgs: readonly string[] = [];
  const spawnImpl: SpawnLike = (cmd, args, options) => {
    capturedCmd = cmd;
    capturedArgs = [...args];
    return spawn(bins.bash as string, ["-s"], options);
  };
  const manager = new AutomationManager(store, lifetime.signal, {
    spawnImpl,
    binaries: { ssh: "C:\\fake-ssh.exe" },
  });
  const secret = "GhjkL987ZxCv";
  const run = manager.start(script.id, { env: "prod", password: secret });

  for (let i = 0; i < 100 && run.state === "running"; i += 1) {
    await Bun.sleep(40);
  }
  expect(capturedCmd).toBe("C:\\fake-ssh.exe");
  expect(capturedArgs).toEqual(sshCommandArgs(target, "bash"));
  expect(run.state).toBe("succeeded");

  const snap = manager.snapshot(run.id);
  const text = sseText(snap.events);
  expect(text).toContain("remote env=prod");
  expect(text).toContain("token is ******");
  expect(text).not.toContain(secret);

  // 通过 manager 自带 SSE 流读取，确认对外推流格式与脱敏一致
  const eventsResult = manager.openEvents(run.id, 0, false);
  expect(eventsResult.status).toBe(200);
  const chunks: Buffer[] = [];
  for await (const chunk of eventsResult.body as NodeJS.ReadableStream) {
    chunks.push(Buffer.from(chunk as Buffer));
  }
  const rawSse = Buffer.concat(chunks).toString("utf8");
  expect(rawSse).toContain("event: logs");
  expect(rawSse).toContain("event: done");
  expect(rawSse).not.toContain(secret);

  // 磁盘日志不含秘密
  const files = readdirSync(join(base, "logs"));
  for (const name of files) {
    expect(readFileSync(join(base, "logs", name), "utf8")).not.toContain(secret);
  }
  lifetime.abort();
}, 15000);

function fakeChild() {
  const emitter = new EventEmitter();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const stdin = new PassThrough();
  const child = Object.assign(emitter, {
    stdout,
    stderr,
    stdin,
    pid: 424242,
    kill: () => true,
  });
  return { child: child as unknown as ChildProcess, stdout, stderr, stdin, emitter };
}

test("未写入不建目录，模板版本冲突时不运行，敏感参数不得持久化为候选值或缓存", async () => {
  const base = join(tempDir("rx-lazy-"), "missing", ".local", "automation");
  const { origin } = await startServer(base);
  expect((await api(origin, "/api/automation/state")).status).toBe(200);
  expect(existsSync(base)).toBe(false);
  const draft = scriptPayload('Write-Output "{{env}} {{token}}"');
  const created = await api(origin, "/api/automation/scripts", { method: "POST", body: draft });
  expect(created.status).toBe(201);
  const scriptId = (created.data as { script: AutomationScript }).script.id;
  const conflict = await api(origin, "/api/automation/runs", {
    method: "POST",
    action: "automation-run",
    body: { scriptId, revision: 2, values: {} },
  });
  expect(conflict.status).toBe(409);
  expect(existsSync(join(base, "runs.json"))).toBe(false);
  for (const value of ["password=value", "path/to/file", "token:raw", "sk-test-label"]) {
    const rejected = await api(origin, "/api/automation/env-cache", {
      method: "PUT",
      body: { scriptId, value },
    });
    expect(rejected.status).toBe(400);
    expect(rejected.text).not.toContain(value);
  }
  expect(existsSync(join(base, "env-cache.json"))).toBe(false);
  for (const token of [{ secret: false }, { secret: true, options: ["invalid"] }]) {
    expect(validateScriptDraft(scriptPayload("echo {{token}}", { params: { token } })).ok).toBe(
      false,
    );
  }
});

test("步骤从嵌套 JSON 取值，经环境传递到下一命令，只保存指定结果并掩码敏感值", async () => {
  const base = tempDir("rx-chain-");
  const { origin } = await startServer(base);
  const draft = {
    ...scriptPayload(""),
    params: [defaultAutomationParam("token")],
    steps: [
      {
        name: "读取",
        body: '[PSCustomObject]@{ data=@(@{id=37;internal="never-in-history"; token="{{token}}"}) } | ConvertTo-Json -Depth 4 -Compress',
        extract: [
          { name: "id", path: "data.0.id", show: true },
          { name: "internal", path: "data.0.internal", show: false },
          { name: "auth", path: "data.0.token", show: true },
        ],
      },
      {
        name: "处理",
        body: 'Write-Output ("结果 " + $env:RX_id + "-" + $env:RX_auth)',
        extract: [{ name: "label", path: "", show: true }],
      },
    ],
  };
  const created = await api(origin, "/api/automation/scripts", { method: "POST", body: draft });
  expect(created.status).toBe(201);
  const scriptId = (created.data as { script: AutomationScript }).script.id;
  const token = "mock" + Date.now();
  const started = await api(origin, "/api/automation/runs", {
    method: "POST",
    action: "automation-run",
    body: { scriptId, revision: 1, values: { token } },
  });
  expect(started.status).toBe(202);
  const id = (started.data as { run: AutomationRun }).run.id;
  const snap = await waitForRun(origin, id);
  expect(snap.run.state).toBe("succeeded");
  expect(snap.run.results).toEqual([
    { step: "读取", name: "id", value: "37" },
    { step: "读取", name: "auth", value: "******" },
    { step: "处理", name: "label", value: "结果 37-******" },
  ]);
  expect(new AutomationStore(base).findRun(id)?.results).toEqual(snap.run.results);
  for (const text of [
    JSON.stringify(snap),
    readFileSync(join(base, "runs.json"), "utf8"),
    readFileSync(join(base, "logs", id + ".log"), "utf8"),
  ]) {
    expect(text).not.toContain(token);
    expect(text).not.toContain("never-in-history");
  }
}, 20000);

test("多步提取失败或进程失败立即停止，命令与临时脚本不插入运行时数据", () => {
  const base = tempDir("rx-chain-errors-");
  const store = new AutomationStore(base);
  const lifetime = new AbortController();
  const inputs = [fakeChild(), fakeChild(), fakeChild(), fakeChild()];
  const envs: NodeJS.ProcessEnv[] = [];
  const bodies: string[] = [];
  const manager = new AutomationManager(store, lifetime.signal, {
    binaries: { powershell: "fake" },
    spawnImpl: (_exe, args, opts) => {
      bodies.push(readFileSync(args.at(-1) as string, "utf8"));
      envs.push(opts.env ?? {});
      return inputs[envs.length - 1]!.child;
    },
  });
  const config = {
    ...scriptPayload(""),
    params: [defaultAutomationParam("token")],
    steps: [
      {
        name: "A",
        body: "Write-Output '{{token}}'",
        extract: [{ name: "field", path: "id", show: false }],
      },
      {
        name: "B",
        body: "Write-Output $env:RX_field",
        extract: [{ name: "status", path: "", show: true }],
      },
    ],
  };
  const checked = validateScriptDraft(config);
  if (!checked.ok) throw new Error("Invalid test configuration");
  const script = store.createScript(checked.value);
  const token = "test-only" + Date.now();
  const run = () => manager.start(script.id, { token });
  const one = run();
  inputs[0]!.stdout.write("{}");
  inputs[0]!.emitter.emit("close", 0, null);
  expect(one.state).toBe("error");
  expect(envs.length).toBe(1);
  const two = run();
  inputs[1]!.stdout.write('{"id":"abc"}');
  inputs[1]!.emitter.emit("close", 2, null);
  expect(two.state).toBe("failed");
  expect(envs.length).toBe(2);
  const data = "text'; $foo=$(value)";
  const three = run();
  inputs[2]!.stdout.write(JSON.stringify({ id: data }));
  inputs[2]!.emitter.emit("close", 0, null);
  expect(envs[2]?.RX_INPUT_token).toBe(token);
  expect(envs[3]?.RX_INPUT_token).toBeUndefined();
  expect(envs[3]?.RX_field).toBe(data);
  expect(bodies.join("")).not.toContain(token);
  expect(bodies.join("")).not.toContain(data);
  inputs[3]!.stdout.write("OK");
  inputs[3]!.emitter.emit("close", 0, null);
  expect(three.state).toBe("succeeded");
  expect(three.results).toEqual([{ step: "B", name: "status", value: "OK" }]);
  expect(readdirSync(join(base, "tmp"))).toEqual([]);
  lifetime.abort();
});

test("旧版脚本敏感字段升级后保持登记可读，不回传旧默认值、参数快照或原日志", async () => {
  const base = tempDir("rx-legacy-");
  const existing = new AutomationStore(base);
  const sample = "synthetic" + Date.now();
  const legacy = existing.createScript({
    ...scriptPayload("echo {{apiKey}}"),
    kind: "local-bash",
    shell: "bash",
    params: [
      {
        ...defaultAutomationParam("apiKey"),
        secret: false,
        defaultValue: sample,
        options: [sample],
      },
    ],
  });
  const current = existing.createScript({
    ...scriptPayload("echo test"),
    kind: "local-bash",
    shell: "bash",
  });
  const run: AutomationRun = {
    id: "r-00000000-0000-0000-0000-000000000001",
    scriptId: legacy.id,
    scriptName: legacy.name,
    kind: legacy.kind,
    targetId: "",
    targetLabel: "test",
    command: "bash",
    state: "succeeded",
    startedAt: legacy.createdAt,
    endedAt: legacy.createdAt,
    durationMs: 0,
    exitCode: 0,
    timeoutSec: 60,
    params: [{ name: "apiKey", label: "API key", secret: false, value: sample }],
    lastSeq: 1,
    truncated: false,
  };
  existing.addRun(run, sample);
  const { origin } = await startServer(base);
  const state = await api(origin, "/api/automation/state");
  expect(state.status).toBe(200);
  expect(state.text).not.toContain(sample);
  const snapshot = state.data as AutomationState;
  expect(snapshot.repositoryRoot).toBe(loadConfig().repositoryRoot);
  expect(snapshot.scripts.some((item) => item.id === current.id)).toBe(true);
  expect(snapshot.scripts.find((item) => item.id === legacy.id)?.params[0]).toMatchObject({
    secret: true,
    defaultValue: "",
    options: [],
  });
  const response = await api(origin, `/api/automation/runs/${run.id}`);
  expect(response.status).toBe(200);
  expect(response.text).not.toContain(sample);
  expect(response.text).toContain("隐藏原始日志");
});

test("步骤限制拦截空流程、同名变量、未声明参数与不支持的路径", () => {
  const step = {
    name: "A",
    body: "echo hello",
    extract: [{ name: "message", path: "", show: false }],
  };
  const raw = { ...step, extract: [{ name: "message", path: "", show: true }] };
  expect(() => extractOutputs(raw, JSON.stringify({ visible: 1, hidden: 2 }), {}, [])).toThrow();
  for (const steps of [
    [],
    Array(13).fill(step),
    [step, step],
    [{ ...step, body: "echo {{unregistered}}" }],
    [{ ...step, extract: [{ name: "message", path: "data[*]", show: true }] }],
  ]) {
    expect(validateScriptDraft({ ...scriptPayload(""), steps }).ok).toBe(false);
  }
});

test("跨 chunk 密钥与 UTF-8 多字节字符切分不泄漏前缀、不出现乱码", async () => {
  const base = tempDir("rx-auto-split-");
  const store = new AutomationStore(base);
  const script = store.createScript({
    name: "分块测试",
    description: "",
    kind: "local-bash",
    targetId: "",
    shell: "bash",
    body: "printf '{{token}}'",
    params: [{ ...defaultAutomationParam("token"), secret: true }],
    timeoutSec: 30,
  });
  const lifetime = new AbortController();
  const fake = fakeChild();
  const manager = new AutomationManager(store, lifetime.signal, {
    spawnImpl: () => fake.child,
    binaries: { bash: "C:\\fake-bash.exe" },
  });

  const secret = "AbCdEfGh12345678";
  const run = manager.start(script.id, { token: secret });
  const chinese = Buffer.from("中文测试字符", "utf8");
  fake.stdout.write(chinese.subarray(0, 5));
  await Bun.sleep(25);
  fake.stdout.write(chinese.subarray(5));
  // 半截密钥放在缓冲区尾部，前 12 个字符不能被提前输出
  fake.stdout.write(Buffer.from("=".repeat(100) + secret.slice(0, 12), "utf8"));
  await Bun.sleep(40);
  const midText = sseText(manager.snapshot(run.id).events);
  expect(midText).not.toContain("AbCdEf");

  fake.stdout.write(Buffer.from(`${secret.slice(12)}\n结束\n`, "utf8"));
  fake.stdout.end();
  fake.stderr.end();
  fake.emitter.emit("close", 0, null);
  await Bun.sleep(60);

  const snap = manager.snapshot(run.id);
  const output = sseText(snap.events);
  expect(snap.run.state).toBe("succeeded");
  expect(output).not.toContain(secret);
  expect(output).not.toContain("AbCdEf");
  expect(output).toContain("中文测试字符");
  expect(output).not.toContain("\uFFFD");
  lifetime.abort();
});

test("停止正在运行的脚本并终止进程树，停止接口幂等", async () => {
  const base = tempDir("rx-auto-stop-");
  const { origin } = await startServer(base);
  const marker = join(base, "should-not-exist.txt");
  const created = await api(origin, "/api/automation/scripts", {
    method: "POST",
    body: scriptPayload(
      `Write-Output "running-marker"\nStart-Sleep -Seconds 20\nSet-Content -Path '${marker.replace(/\\/g, "/")}' -Value 'reached'`,
      { timeoutSec: 60 },
    ),
  });
  const script = (created.data as { script: AutomationScript }).script;
  const started = await api(origin, "/api/automation/runs", {
    method: "POST",
    action: "automation-run",
    body: { scriptId: script.id, values: {} },
  });
  const run = (started.data as { run: AutomationRun }).run;
  for (let i = 0; i < 80; i += 1) {
    const snap = await api(origin, `/api/automation/runs/${run.id}`);
    if (
      sseText((snap.data as { events: AutomationLogEvent[] }).events).includes("running-marker")
    ) {
      break;
    }
    await Bun.sleep(50);
  }

  const stopped = await api(origin, `/api/automation/runs/${run.id}/stop`, {
    method: "POST",
    action: "automation-run",
    body: {},
  });
  expect(stopped.status).toBe(200);
  const snap = await waitForRun(origin, run.id);
  expect(snap.run.state).toBe("stopped");
  expect(snap.run.endedAt).toBeTruthy();

  const again = await api(origin, `/api/automation/runs/${run.id}/stop`, {
    method: "POST",
    action: "automation-run",
    body: {},
  });
  expect(again.status).toBe(200);
  await Bun.sleep(400);
  expect(existsSync(marker)).toBe(false);
}, 20000);

test("超时自动终止并标记 timeout（manager 层注入短超时）", async () => {
  const base = tempDir("rx-auto-timeout-");
  const store = new AutomationStore(base);
  const script = store.createScript(
    scriptPayload('Write-Output "before-sleep"\nStart-Sleep -Seconds 15', {
      kind: "local-powershell",
      timeoutSec: 60,
    }) as never,
  );
  script.timeoutSec = 1;
  const lifetime = new AbortController();
  const manager = new AutomationManager(store, lifetime.signal);
  const run = manager.start(script.id, {});
  for (let i = 0; i < 100 && run.state === "running"; i += 1) {
    await Bun.sleep(50);
  }
  expect(run.state).toBe("timeout");
  const text = sseText(manager.snapshot(run.id).events);
  expect(text).toContain("超过最大执行时长");
  lifetime.abort();
}, 15000);

test("工作台服务重启后未结束记录标记为中断且不自动恢复", async () => {
  const base = tempDir("rx-auto-restart-");
  const first = await startServer(base);
  const created = await api(first.origin, "/api/automation/scripts", {
    method: "POST",
    body: scriptPayload('Write-Output "persist-me"\nStart-Sleep -Seconds 20', { timeoutSec: 60 }),
  });
  const script = (created.data as { script: AutomationScript }).script;
  const started = await api(first.origin, "/api/automation/runs", {
    method: "POST",
    action: "automation-run",
    body: { scriptId: script.id, values: {} },
  });
  const run = (started.data as { run: AutomationRun }).run;
  for (let i = 0; i < 60; i += 1) {
    const snap = await api(first.origin, `/api/automation/runs/${run.id}`);
    if (sseText((snap.data as { events: AutomationLogEvent[] }).events).includes("persist-me"))
      break;
    await Bun.sleep(50);
  }
  await closeServer(first.server);

  const second = await startServer(base);
  const after = await api(second.origin, `/api/automation/runs/${run.id}`);
  expect(after.status).toBe(200);
  const snap = after.data as { run: AutomationRun; events: AutomationLogEvent[] };
  expect(snap.run.state).toBe("error");
  const text = sseText(snap.events);
  expect(text).toContain("persist-me");
  expect(text).toContain("已重启");

  // 磁盘日志在非内存快照中可读
  const fresh = await api(second.origin, `/api/automation/runs/${run.id}`);
  expect(sseText((fresh.data as { events: AutomationLogEvent[] }).events)).toContain("persist-me");
}, 20000);

test("交互式 SSH 只在关闭回显的握手后发脚本，并以远端退出标记为准", async () => {
  const { interactiveWorkflow } = await import("../src/modules/automation/pty.ts");
  const { child, stdin } = fakeChild();
  let sent = "";
  stdin.on("data", (chunk) => {
    sent += chunk.toString();
  });
  const progress: string[] = [];
  const terminal = interactiveWorkflow(child, "printf 'test secret value'", "bash", (message) =>
    progress.push(message),
  );
  terminal.feed(Buffer.from("Jump server\r\n"));
  expect(sent).toBe("");
  terminal.feed(Buffer.from("[user@host ~]# "));
  const token = sent.match(/RX_READY_ ([a-f0-9]{32})/)?.[1];
  expect(token).toBeTruthy();
  expect(sent).not.toContain(Buffer.from("printf 'test secret value'").toString("base64"));
  terminal.feed(Buffer.from("stty echo\r\nRX_READY_" + token + "\r\n"));
  expect(sent).toContain(Buffer.from("printf 'test secret value'").toString("base64"));
  terminal.feed(Buffer.from("RX_BEGIN_" + token + "\r\nRX_PRO"));
  terminal.feed(Buffer.from("GRESS: 构建中\r\n"));
  expect(progress).toEqual(["构建中"]);
  expect(terminal.result()).toBeNull();
  terminal.feed(Buffer.from('{"ok":true}\r\nRX_END_' + token + ":7\r\n"));
  expect(terminal.result()).toEqual({ output: '{"ok":true}\n', exitCode: 7 });
  const second = interactiveWorkflow(fakeChild().child, "echo unsafe", "bash");
  second.feed(Buffer.from("No PTY requested.\r\n"));
  expect(second.result()).toBeNull();
});

test("敏感运行环境仅加密存 SQLite，重开可用且版本隔离", async () => {
  const { AutomationSecretEnv } = await import("../src/modules/automation/secret-env.ts");
  const base = tempDir("rx-secret-env-");
  const store = new AutomationStore(base);
  const script = store.createScript({
    name: "加密环境测试",
    description: "",
    kind: "local-bash",
    targetId: "",
    shell: "bash",
    body: 'echo "{{password}}"',
    params: [{ ...defaultAutomationParam("password"), secret: true, required: true }],
    timeoutSec: 30,
  });
  const value = "unit-test-password-123456";
  new AutomationSecretEnv(base).save(script, undefined, { password: value });
  expect(new AutomationSecretEnv(base).read(script)).toEqual({ password: value });
  expect(new AutomationSecretEnv(base).read({ ...script, revision: 2 })).toEqual({});
  expect(readFileSync(join(base, "secret-env.sqlite")).includes(Buffer.from(value))).toBe(false);
  new AutomationSecretEnv(base).clear(script.id);
  expect(new AutomationSecretEnv(base).read(script)).toEqual({});
});

test("同源加密环境 API 保存、沿用、清除；保存不会启动脚本", async () => {
  const base = tempDir("rx-secret-api-");
  const { origin } = await startServer(base);
  const draft = scriptPayload('Write-Output "{{token}}"');
  const created = await api(origin, "/api/automation/scripts", { method: "POST", body: draft });
  expect(created.status).toBe(201);
  const script = (created.data as { script: AutomationScript }).script;
  const path = "/api/automation/scripts/" + script.id + "/environment";
  const token = "test-only-encrypted-credential";
  const body = { revision: script.revision, values: { token } };
  expect((await api(origin, path, { method: "PUT", action: null, body })).status).toBe(403);
  const saved = await api(origin, path, { method: "PUT", body });
  expect(saved.status).toBe(200);
  expect(saved.data).toEqual({ savedSecrets: ["token"] });
  const state = await api(origin, "/api/automation/state");
  expect(state.text).not.toContain(token);
  expect((state.data as AutomationState).savedSecrets?.[script.id]).toEqual(["token"]);
  expect((state.data as AutomationState).runs).toHaveLength(0);
  const run = await api(origin, "/api/automation/runs", {
    method: "POST",
    action: "automation-run",
    body: { scriptId: script.id, revision: script.revision, values: {}, useSavedSecrets: true },
  });
  expect(run.status).toBe(202);
  const snap = await waitForRun(origin, (run.data as { run: AutomationRun }).run.id);
  expect(snap.run.state).toBe("succeeded");
  expect(JSON.stringify(snap)).not.toContain(token);
  expect(
    (await api(origin, path, { method: "PUT", body: { revision: script.revision, values: {} } }))
      .data,
  ).toEqual({ savedSecrets: [] });
  const next = await api(origin, "/api/automation/runs", {
    method: "POST",
    action: "automation-run",
    body: { scriptId: script.id, values: {}, useSavedSecrets: true },
  });
  expect(next.status).toBe(400);
}, 20000);

test("结构化进度逐行发送且不污染 JSON，原始数据不进入进度", async () => {
  const { workflowOutput } = await import("../src/modules/automation/steps.ts");
  const seen: string[] = [];
  const collector = workflowOutput((message) => seen.push(message));
  collector.feed("RX_PRO");
  expect(seen).toEqual([]);
  collector.feed("GRESS: 拉取完成\r\n");
  expect(seen).toEqual(["拉取完成"]);
  collector.feed('{"private":"no-log","value":"ok"}\n');
  expect(collector.finish()).toBe('{"private":"no-log","value":"ok"}\n');
  expect(seen).toEqual(["拉取完成"]);
});
test("交互式 SSH 在执行结束前通过 SSE 发布明确进度，凭证和其他文本不发布", async () => {
  const base = tempDir("rx-pty-progress-");
  const store = new AutomationStore(base);
  const lifetime = new AbortController();
  cleanups.push(() => lifetime.abort());
  const target = store.createTarget({
    name: "本地模拟",
    host: "mock",
    port: 22,
    note: "",
    pty: true,
  });
  const script = store.createScript({
    name: "模拟阶段",
    kind: "ssh",
    targetId: target.id,
    shell: "bash",
    description: "",
    body: "",
    steps: [
      {
        name: "阶段",
        body: 'echo "{{token}}"',
        extract: [{ name: "status", path: "status", show: true }],
      },
    ],
    params: [{ ...defaultAutomationParam("token"), secret: true, required: true }],
    timeoutSec: 30,
  });
  const fake = fakeChild();
  const manager = new AutomationManager(store, lifetime.signal, {
    spawnImpl: () => fake.child,
    binaries: { ssh: "C:\\fake-ssh.exe" },
  });
  let sent = "";
  fake.stdin.on("data", (chunk) => {
    sent += String(chunk);
  });
  const secret = "sample-sensitive-123";
  const run = manager.start(script.id, { token: secret });
  const stream = manager.openEvents(run.id, 0, false).body as NodeJS.ReadableStream;
  let sse = "";
  stream.on("data", (chunk) => {
    sse += String(chunk);
  });
  fake.stdout.write("user@host# ");
  const token = sent.match(/RX_READY_ ([a-f0-9]{32})/)?.[1];
  expect(token).toBeTruthy();
  fake.stdout.write("\r\nRX_READY_" + token + "\r\nRX_BEGIN_" + token + "\r\nRX_PRO");
  fake.stdout.write("GRESS: 正在操作 " + secret + "\r\n");
  fake.stdout.write("RX_LOG: build " + secret + "\r\n");
  fake.stderr.write("private diagnostic\n");
  await Bun.sleep(100);
  expect(run.state).toBe("running");
  expect(sse).toContain("正在操作 ******");
  expect(sse).toContain("[输出] build ******");
  expect(sse).not.toContain(secret);
  expect(sse).not.toContain("private diagnostic");
  fake.stdout.write('{"status":"ok","private":"not-selected"}\r\nRX_END_' + token + ":0\r\n");
  fake.emitter.emit("close", 0, null);
  expect(run.state).toBe("succeeded");
  expect(run.results?.[0]?.value).toBe("ok");
  expect(sseText(manager.snapshot(run.id).events)).not.toContain("not-selected");
});
