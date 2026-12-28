import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type ViteDevServer } from "vite";
import type {
  AutomationLogEvent,
  AutomationParam,
  AutomationScript,
  AutomationTarget,
} from "../../shared/automation";
import { extractParamNames, validateScriptDraft } from "../../shared/automation";
import { rememberWindowBox, savedWindowBox } from "../../shared/preferences";
import { findApp, findWindowApp, groups, validPins } from "../src/components/desktop/desktopApps";

let vite: ViteDevServer;
let cacheDir: string;
let lib: typeof import("../src/lib/automation");

beforeAll(async () => {
  const root = join(import.meta.dir, "..");
  cacheDir = mkdtempSync(join(tmpdir(), "rx-auto-web-test-"));
  vite = await createServer({
    root,
    cacheDir,
    envFile: false,
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  lib = (await vite.ssrLoadModule(
    "/src/lib/automation.ts",
  )) as typeof import("../src/lib/automation");
}, 30_000);

afterAll(async () => {
  await vite?.close();
  if (cacheDir) rmSync(cacheDir, { recursive: true, force: true });
});

const target: AutomationTarget = {
  id: "t-111122223333",
  name: "测试机",
  host: "deploy@10.0.0.9",
  port: 2222,
  note: "",
  revision: 1,
  updatedAt: "2026-12-24T00:00:00.000Z",
};

function scriptFixture(overrides: Partial<AutomationScript> = {}): AutomationScript {
  const body = "echo {{env}} {{token}}";
  const params: AutomationParam[] = [
    {
      name: "env",
      label: "环境",
      defaultValue: "staging",
      required: true,
      secret: false,
      pattern: "",
      options: ["dev", "staging", "prod"],
    },
    {
      name: "token",
      label: "令牌",
      defaultValue: "",
      required: true,
      secret: true,
      pattern: "",
      options: [],
    },
  ];
  return {
    id: "s-111122223333",
    name: "发布脚本",
    description: "把服务发布到远端主机",
    kind: "ssh",
    targetId: target.id,
    shell: "bash",
    body,
    params,
    timeoutSec: 120,
    revision: 1,
    createdAt: "2026-12-24T00:00:00.000Z",
    updatedAt: "2026-12-24T00:00:00.000Z",
    ...overrides,
  };
}

function ev(seq: number, stream: AutomationLogEvent["stream"], text: string): AutomationLogEvent {
  return { seq, stream, text, at: "2026-12-24T00:00:00.000Z" };
}

test("mergeLogEvents 按 seq 去重排序且不修改原数组，支持重放与上限裁剪", () => {
  const first = [ev(2, "stdout", "b"), ev(1, "stdout", "a")];
  const merged = lib.mergeLogEvents(first, [ev(2, "stdout", "重复b"), ev(3, "stderr", "c")]);
  expect(merged.map((item) => item.seq)).toEqual([1, 2, 3]);
  expect(lib.plainLogText(merged)).toBe("abc");
  expect(first.map((item) => item.seq)).toEqual([2, 1]);
  expect(lib.lastEventSeq(merged)).toBe(3);

  const capped = lib.mergeLogEvents(
    [],
    [ev(1, "stdout", "1"), ev(2, "stdout", "2"), ev(3, "stdout", "3")],
    2,
  );
  expect(capped.map((item) => item.seq)).toEqual([2, 3]);
});

test("terminalSegments 只合并相邻同流日志并保持语义顺序", () => {
  const segments = lib.terminalSegments([
    ev(1, "system", "[系统] 开始\n"),
    ev(2, "stdout", "hello "),
    ev(3, "stdout", "world\n"),
    ev(4, "stderr", "warn\n"),
    ev(5, "stdout", "done\n"),
  ]);
  expect(segments.map((s) => [s.key, s.stream, s.text])).toEqual([
    [1, "system", "[系统] 开始\n"],
    [2, "stdout", "hello world\n"],
    [4, "stderr", "warn\n"],
    [5, "stdout", "done\n"],
  ]);
});

test("clientPreview 实时替换占位符、敏感值脱敏且缺失必填项时给出错误", () => {
  const script = scriptFixture();
  const incomplete = lib.clientPreview(script, { env: "prod", token: "" });
  expect(incomplete.errors.some((e) => e.includes("令牌"))).toBe(true);
  expect(incomplete.text).toContain("echo prod");

  const filled = lib.clientPreview(script, { env: "prod", token: "SuperSecret123" });
  expect(filled.errors).toHaveLength(0);
  expect(filled.text).toContain("echo prod");
  expect(filled.text).not.toContain("SuperSecret123");
  expect(filled.text).toContain("******");

  const nonRecursive = lib.clientPreview(scriptFixture({ body: "echo {{env}}" }), {
    env: "{{token}}",
    token: "leak-me",
  });
  expect(nonRecursive.text).toContain("echo {{token}}");
});

test("默认参数与提交参数只取已声明字段，敏感参数默认不预填", () => {
  const script = scriptFixture();
  const defaults = lib.buildDefaultValues(script);
  expect(defaults).toEqual({ env: "staging", token: "" });
  const picked = lib.pickRunValues(script, { env: "prod", token: "abc", leftover: "x" });
  expect(picked).toEqual({ env: "prod", token: "abc" });
  expect("leftover" in picked).toBe(false);
});

test("env 值优先恢复手动缓存，新模板留空由用户填写", () => {
  const script = scriptFixture();
  expect(lib.buildScriptValues(script, {})).toEqual({ env: "staging", token: "" });
  expect(lib.buildScriptValues(script, { [script.id]: "prod" })).toEqual({
    env: "prod",
    token: "",
  });
  const secretEnv = scriptFixture({
    params: script.params.map((param) =>
      param.name === "env" ? { ...param, secret: true } : param,
    ),
  });
  expect(lib.buildScriptValues(secretEnv, { [secretEnv.id]: "prod" }).env).toBe("");
});

test("三种内置模板预设都能通过服务端同一校验器且参数与占位符一致", () => {
  for (const kind of ["ssh", "local-bash", "local-powershell"] as const) {
    const preset = lib.createScriptPreset(kind, target.id);
    const result = validateScriptDraft(preset, [target]);
    expect(result.ok).toBe(true);
    expect(extractParamNames(preset.body).sort()).toEqual(
      preset.params.map((param) => param.name).sort(),
    );
  }
  for (const kind of ["ssh", "local-powershell"] as const) {
    const envParam = lib.createScriptPreset(kind, target.id).params.find((p) => p.name === "env");
    expect(envParam?.defaultValue).toBe("");
    expect(envParam?.options).toEqual([]);
  }
});

test("筛选脚本、目标标签与 SSH 端口显示规则", () => {
  const local = scriptFixture({
    id: "s-aaaaaaaaaaaa",
    kind: "local-bash",
    targetId: "",
    name: "本地检查",
  });
  const all = [scriptFixture(), local];
  expect(lib.filterScripts(all, "", "ssh")).toHaveLength(1);
  expect(lib.filterScripts(all, "本地检查", "")).toHaveLength(1);
  expect(lib.filterScripts(all, "不存在的关键词", "")).toHaveLength(0);

  expect(lib.scriptTargetLabel(all[0] ?? local, [target])).toContain("deploy@10.0.0.9:2222");
  expect(lib.scriptTargetLabel(local, [target])).toBe("本机 Bash");
  expect(lib.scriptTargetLabel(all[0] ?? local, [])).toBe("SSH 连接已不存在");
});

test("阶段大纲保留真实日志、稳定标识和历史记录", () => {
  const events = [
    ev(1, "system", "[系统] 开始\n"),
    ev(2, "system", "[进度] Git 拉取\n"),
    ev(3, "stdout", "[输出] $ git pull\n"),
    ev(4, "stdout", "[输出] [进度] 非阶段\n"),
    ev(5, "system", "[进度] 构建\n"),
  ];
  const stages = lib.terminalStages(events);
  expect(stages.map((s) => s.title)).toEqual(["执行输出", "Git 拉取", "构建"]);
  expect(stages[1]?.segments.map((s) => s.text).join("")).toBe("$ git pull\n[进度] 非阶段\n");
  const after = lib.terminalStages([...events, ev(6, "stdout", "[输出] compiling\n")]);
  expect(after.at(-1)?.key).toBe(stages.at(-1)?.key);
  expect(after.at(-1)?.segments[0]?.text).toBe("compiling\n");
  const historical = lib.terminalStages([ev(42, "system", lib.plainLogText(events))]);
  expect(historical.map((s) => s.title)).toEqual(stages.map((s) => s.title));
});

test("直接停止仅请求当前运行 ID", async () => {
  const { client } = (await vite.ssrLoadModule("/src/api.ts")) as typeof import("../src/api");
  const { stopAutomationRunApi } = (await vite.ssrLoadModule(
    "/src/apiAutomation.ts",
  )) as typeof import("../src/apiAutomation");
  const previous = client.defaults.adapter;
  client.defaults.adapter = async (config) => {
    expect(config.method).toBe("post");
    expect(config.url).toBe("/automation/runs/mock-run/stop");
    expect(config.headers.get("x-ranxin-action")).toBe("automation-run");
    expect(JSON.parse(config.data)).toEqual({});
    return {
      data: { run: { id: "mock-run", state: "stopped" } },
      status: 200,
      statusText: "OK",
      headers: {},
      config,
    };
  };
  try {
    expect((await stopAutomationRunApi("mock-run")).state).toBe("stopped");
  } finally {
    client.defaults.adapter = previous;
  }
});

test("自动化脚本已注册到桌面、窗口与偏好校验白名单", () => {
  const app = findApp("/automation");
  expect(app?.label).toBe("自动化脚本");
  expect(app?.compactSize?.w).toBeGreaterThan(0);
  expect(findWindowApp("/automation")?.path).toBe("/automation");
  expect(groups.some((group) => group.paths.includes("/automation"))).toBe(true);
  expect(validPins(["/automation", "/jobs"])).toEqual(["/automation", "/jobs"]);

  const saved: Record<string, [number, number, number, number]> = {};
  rememberWindowBox(saved, { id: "/automation", x: 80, y: 60, w: 960, h: 640 });
  expect(savedWindowBox(saved, "/automation")).toEqual({ x: 80, y: 60, w: 960, h: 640 });
});

test("手动运行仅 POST 已登记脚本 ID、版本和本次参数，使用同源运行标识", async () => {
  const { client } = (await vite.ssrLoadModule("/src/api.ts")) as typeof import("../src/api");
  const { startAutomationRunApi } = (await vite.ssrLoadModule(
    "/src/apiAutomation.ts",
  )) as typeof import("../src/apiAutomation");
  const previous = client.defaults.adapter;
  const fixture = scriptFixture();
  let calls = 0;
  client.defaults.adapter = async (config) => {
    calls++;
    expect(config.method).toBe("post");
    expect(config.url).toBe("/automation/runs");
    expect(config.headers.get("x-ranxin-action")).toBe("automation-run");
    expect(JSON.parse(config.data)).toEqual({
      scriptId: fixture.id,
      revision: fixture.revision,
      values: { env: "dev", token: "mock-secret" },
    });
    return {
      data: { run: { id: "mock-run" } },
      status: 202,
      statusText: "Accepted",
      headers: {},
      config,
    };
  };
  try {
    const result = await startAutomationRunApi(fixture.id, fixture.revision, {
      env: "dev",
      token: "mock-secret",
    });
    expect(result.id).toBe("mock-run");
    expect(calls).toBe(1);
  } finally {
    client.defaults.adapter = previous;
  }
});
