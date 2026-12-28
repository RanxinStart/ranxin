import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  builtinPrompts,
  emptyPrompts,
  fillPrompt,
  renderBuiltin,
  validPromptStore,
} from "../../shared/prompt-templates.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";

const cleanups: Array<() => void | Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function setup(desktop = true, base = mkdtempSync(join(tmpdir(), "rx-prompts-"))) {
  const config = loadConfig({ WORKBENCH_ROOT: join(base, "source"), WORKBENCH_PORT: "0" });
  if (desktop) config.desktopProfileBase = base;
  config.servicesBase = join(base, "services");
  const server = createWorkbenchServer(config);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw Error("端口不可用");
  const origin = `http://127.0.0.1:${address.port}`;
  const url = `${origin}/api/desktop/prompts`;
  const headers = {
    "x-ranxin-preferences": "1",
    "sec-fetch-site": "same-origin",
    "sec-fetch-dest": "empty",
  };
  const file = join(base, "Ranxin", "Workbench", "prompt-templates-v1.json");
  return {
    base,
    url,
    file,
    get: () => fetch(url, { headers }),
    put: (data: unknown, extra = {}) =>
      fetch(url, {
        method: "PUT",
        headers: { ...headers, origin, "content-type": "application/json", ...extra },
        body: JSON.stringify(data),
      }),
  };
}
test("默认模板变量准确，替换非递归，任务限制固定", () => {
  expect(renderBuiltin("start-project", emptyPrompts(), { 项目名称: "Ranxin" })).toBe(
    "在Ranxin项目下完成需求，需求内容：",
  );
  expect(fillPrompt("{{A}} / {{B}}", { A: "{{B}}", B: "文本" })).toBe("{{B}} / 文本");
  const ids = builtinPrompts.map((item) => item.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.filter((id) => !id.startsWith("automation-"))).toHaveLength(13);
  expect(validPromptStore({ ...emptyPrompts(), overrides: { "start-project": "没有变量" } })).toBe(
    false,
  );
  expect(
    validPromptStore({
      ...emptyPrompts(),
      overrides: { "start-project": "{{项目名称}} {{其他}}" },
    }),
  ).toBe(false);
  const store = { ...emptyPrompts(), overrides: { "queue-order": "请处理：\n{{任务列表}}" } };
  expect(renderBuiltin("queue-order", store, { 任务列表: "1. user-a" })).toContain(
    "不自行改用其他任务",
  );
});
test("自动化模板覆盖登记和连接管理，复制内容仅包含定位信息", () => {
  const actions = builtinPrompts.filter(({ id }) => id.startsWith("automation-"));
  expect(actions.map(({ id }) => id).sort()).toEqual([
    "automation-delete",
    "automation-register",
    "automation-stop",
    "automation-target-delete",
    "automation-target-register",
    "automation-target-update",
    "automation-update",
  ]);
  for (const item of actions) {
    const text = renderBuiltin(item.id, emptyPrompts(), {
      标识: "example-id",
      版本: "42",
      参数值: "not-for-clipboard",
    });
    expect(text.includes("example-id")).toBe(!item.id.endsWith("-register"));
    expect(text.includes("42")).toBe(
      !item.id.endsWith("-register") && item.id !== "automation-stop",
    );
    expect(text).not.toContain("not-for-clipboard");
    expect(text).not.toContain("{{");
  }
  expect(renderBuiltin("automation-register", emptyPrompts())).toContain("先不执行");
});
test("同源持久化、版本冲突及恢复默认，普通网页服务无接口", async () => {
  const base = mkdtempSync(join(tmpdir(), "rx-prompts-"));
  cleanups.push(() => rmSync(base, { recursive: true, force: true }));
  const dev = await setup(false, base);
  expect((await dev.get()).status).toBe(404);
  const api = await setup(true, base);
  expect((await fetch(api.url)).status).toBe(403);
  const first = await (await api.get()).json();
  expect(first.store).toEqual(emptyPrompts());
  expect(existsSync(api.file)).toBe(false);
  const next = {
    overrides: { "start-project": "请处理 {{项目名称}}：" },
    personal: [
      {
        id: "personal-12345678-0000-4000-8000-123456789abc",
        title: "我的模板",
        category: "开发",
        body: "内容 {{参数}}",
      },
    ],
  };
  expect(
    (
      await api.put(
        { revision: first.revision, store: next },
        { origin: "https://invalid.example" },
      )
    ).status,
  ).toBe(403);
  const saved = await api.put({ revision: first.revision, store: next });
  expect(saved.status).toBe(200);
  const data = await saved.json();
  expect(data.store).toEqual(next);
  expect(existsSync(api.file)).toBe(false);
  expect((await api.put({ revision: first.revision, store: emptyPrompts() })).status).toBe(409);
  const reopened = await setup(true, base);
  expect((await (await reopened.get()).json()).store).toEqual(next);
  const restored = await reopened.put({ revision: data.revision, store: emptyPrompts() });
  expect((await restored.json()).store).toEqual(emptyPrompts());
});
test("损坏、非法模板或超大文件不覆盖既有内容", async () => {
  const base = mkdtempSync(join(tmpdir(), "rx-prompts-"));
  cleanups.push(() => rmSync(base, { recursive: true, force: true }));
  const api = await setup(true, base);
  const first = await (await api.get()).json();
  expect(
    (
      await api.put({
        revision: first.revision,
        store: { overrides: { "start-project": "错误" }, personal: [] },
      })
    ).status,
  ).toBe(400);
  expect(existsSync(api.file)).toBe(false);
  mkdirSync(join(base, "Ranxin", "Workbench"), { recursive: true });
  writeFileSync(api.file, "{");
  expect((await api.get()).status).toBe(409);
  expect((await api.put({ revision: first.revision, store: emptyPrompts() })).status).toBe(409);
  expect(readFileSync(api.file, "utf8")).toBe("{");
});

test("移除运行提示词后保留已有个人模板与其他覆盖", async () => {
  const base = mkdtempSync(join(tmpdir(), "rx-prompts-"));
  cleanups.push(() => rmSync(base, { recursive: true, force: true }));
  const api = await setup(true, base);
  const legacy = {
    overrides: {
      "automation-run": "旧运行指令 {{标识}} {{版本}}",
      "start-project": "请处理 {{项目名称}}：",
    },
    personal: [],
  };
  mkdirSync(join(base, "Ranxin", "Workbench"), { recursive: true });
  writeFileSync(api.file, JSON.stringify(legacy));
  const response = await api.get();
  expect(response.status).toBe(200);
  expect((await response.json()).store).toEqual({
    overrides: { "start-project": legacy.overrides["start-project"] },
    personal: [],
  });
  expect(JSON.parse(readFileSync(api.file, "utf8"))).toEqual(legacy);
});

test("提示词旧文件迁移只执行一次，CAS 并发只允许一个写入，恢复原内容也不会复用旧 revision", async () => {
  const base = mkdtempSync(join(tmpdir(), "rx-prompts-sqlite-"));
  cleanups.push(() => rmSync(base, { recursive: true, force: true }));
  const api = await setup(true, base);
  mkdirSync(join(base, "Ranxin", "Workbench"), { recursive: true });
  const old = { overrides: { "start-project": "先核对 {{项目名称}}" }, personal: [] };
  writeFileSync(api.file, JSON.stringify(old));
  const first = await (await api.get()).json();
  expect(first.store).toEqual(old);
  const other = await setup(true, base);
  const results = await Promise.all([
    api.put({ revision: first.revision, store: emptyPrompts() }),
    other.put({
      revision: first.revision,
      store: { ...old, overrides: { "start-project": "请处理 {{项目名称}}" } },
    }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  const current = await (await other.get()).json();
  const back = await api.put({ revision: current.revision, store: old });
  expect((await back.json()).revision).not.toBe(first.revision);
  expect(JSON.parse(readFileSync(api.file, "utf8"))).toEqual(old);
  writeFileSync(api.file, "{invalid");
  expect((await (await other.get()).json()).store).toEqual(old);
  expect((await other.put({ revision: first.revision, store: emptyPrompts() })).status).toBe(409);
});
