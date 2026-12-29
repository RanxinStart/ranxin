import { afterEach, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { CreativeProjectView } from "../../shared/creative-project.ts";
import { createWorkbenchServer } from "../src/app.ts";
import type { Artifact, Manifest } from "../src/lib/manifest.ts";
import type { ProjectDetail } from "../src/modules/projects/model.ts";
import { getProjectDetail } from "../src/modules/projects/service.ts";

const time = "2026-12-26T00:00:00.000Z";
const main: Artifact = {
  id: "a-123",
  path: "html/v12/index.html",
  title: "index.html",
  note: "",
  status: "selected",
  storage: "saved",
  updatedAt: time,
};
const legacy: Artifact = {
  id: "a-456",
  path: "images/variant-v3.png",
  title: "variant-v3.png",
  note: "",
  status: "discarded",
  storage: "saved",
  updatedAt: time,
};
const cleanup: Array<() => void | Promise<void>> = [];

afterEach(async () => {
  for (const action of cleanup.splice(0).reverse()) await action();
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "ranxin-creative-view-"));
  cleanup.push(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "projects", "home");
  mkdirSync(dir, { recursive: true });
  const manifest: Manifest = {
    schemaVersion: 1,
    id: "home",
    title: "作品",
    status: "draft",
    createdAt: time,
    updatedAt: time,
    artifacts: [main, legacy],
    events: [],
  };
  mkdirSync(join(dir, "html", "v12"), { recursive: true });
  writeFileSync(join(dir, main.path), "<!doctype html><p>作品</p>");
  const manifestFile = join(dir, "manifest.json");
  writeFileSync(manifestFile, JSON.stringify(manifest));
  const sidecar = join(dir, "creative-view.json");
  return { root, dir, manifestFile, sidecar };
}

const valid = (): CreativeProjectView => ({
  schemaVersion: 1,
  summary: "试点概览",
  groups: [
    { id: "interaction", title: "交互演示", parentId: "model" },
    { id: "model", title: "模型作品" },
  ],
  resources: [
    { artifactId: main.id, groupId: "interaction", title: "全身交互模型", description: "主预览" },
  ],
  highlights: [main.id],
  relationTypes: [{ id: "reference", label: "相关" }],
  relations: [
    { from: main.id, to: legacy.id, typeId: "reference" },
    { from: legacy.id, to: main.id, typeId: "reference" },
  ],
});

test("registered project exposes validated display data alongside unchanged legacy metadata", async () => {
  const { root, sidecar, manifestFile } = fixture();
  const before = readFileSync(manifestFile, "utf8");
  const view = valid();
  writeFileSync(sidecar, `\uFEFF${JSON.stringify(view)}`);
  const repositoryRoot = resolve(import.meta.dir, "../../../");
  const server = createWorkbenchServer({
    root,
    repositoryRoot,
    rulesRoot: join(repositoryRoot, "docs/rules"),
    host: "127.0.0.1",
    port: 0,
    webDist: join(root, "missing-dist"),
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  cleanup.push(() => new Promise<void>((done) => server.close(() => done())));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("测试服务器未绑定端口");
  const response = await fetch(`http://127.0.0.1:${address.port}/api/projects/home`);
  expect(response.status).toBe(200);
  const { project } = (await response.json()) as { project: ProjectDetail };
  expect(project.creativeView).toEqual({ status: "ready", data: view });
  expect(project.artifacts.map(({ id, path, status }) => ({ id, path, status }))).toEqual([
    { id: main.id, path: main.path, status: main.status },
    { id: legacy.id, path: legacy.path, status: legacy.status },
  ]);
  expect(project.artifacts[0]?.fileUrl).toBe("/files/projects/home/html/v12/index.html");
  expect(project.versions.map((version) => version.key)).toContain("v0.0");
  expect(project.snapshots).toEqual([]);
  expect(readFileSync(manifestFile, "utf8")).toBe(before);
});

test("projects without a sidecar keep their registered assets and legacy view", () => {
  const { root } = fixture();
  const project = getProjectDetail(root, "home");
  expect(project.creativeView).toEqual({ status: "absent" });
  expect(project.artifacts).toHaveLength(2);
});

test("partial and empty creative views do not invent mappings, stages or names", () => {
  const { root, sidecar } = fixture();
  writeFileSync(sidecar, JSON.stringify({ schemaVersion: 1, groups: [], resources: [] }));
  const project = getProjectDetail(root, "home");
  expect(project.creativeView).toEqual({
    status: "ready",
    data: { schemaVersion: 1, groups: [], resources: [] },
  });
  expect(project.artifacts.map(({ title }) => title)).toEqual([main.title, legacy.title]);
});

test.each([
  ["unknown version", () => ({ ...valid(), schemaVersion: 2 })],
  ["unsupported file or script field", () => ({ ...valid(), path: "../secret", script: "noop" })],
  [
    "unsupported nested URL field",
    () => {
      const view = valid();
      return { ...view, resources: [{ ...view.resources[0], url: "https://example.test" }] };
    },
  ],
  ["unsafe group ID", () => ({ ...valid(), groups: [{ id: "../model", title: "模型" }] })],
  [
    "duplicate ID",
    () => ({
      ...valid(),
      groups: [
        { id: "same", title: "甲" },
        { id: "same", title: "乙" },
      ],
    }),
  ],
  [
    "group and artifact ID collision",
    () => ({ ...valid(), groups: [{ id: main.id, title: "甲" }] }),
  ],
  [
    "unknown parent",
    () => ({ ...valid(), groups: [{ id: "sub", title: "甲", parentId: "missing" }] }),
  ],
  [
    "cyclic hierarchy",
    () => ({
      ...valid(),
      groups: [
        { id: "a", title: "甲", parentId: "b" },
        { id: "b", title: "乙", parentId: "a" },
      ],
    }),
  ],
  [
    "missing artifact",
    () => ({ ...valid(), resources: [{ artifactId: "a-789", groupId: "model" }] }),
  ],
  [
    "invalid group assignment",
    () => ({ ...valid(), resources: [{ artifactId: main.id, groupId: "missing" }] }),
  ],
  [
    "duplicate artifact mapping",
    () => ({
      ...valid(),
      resources: [
        { artifactId: main.id, groupId: "model" },
        { artifactId: main.id, groupId: "interaction" },
      ],
    }),
  ],
  [
    "bad relation endpoint",
    () => ({
      ...valid(),
      relations: [{ from: main.id, to: "a-789", typeId: "reference" }],
    }),
  ],
  [
    "unknown relation type",
    () => ({
      ...valid(),
      relations: [{ from: main.id, to: legacy.id, typeId: "unknown" }],
    }),
  ],
  ["bad highlight", () => ({ ...valid(), highlights: ["a-789"] })],
])("invalid sidecar falls back without breaking the project: %s", (_label, build) => {
  const { root, sidecar } = fixture();
  writeFileSync(sidecar, JSON.stringify(build()));
  const project = getProjectDetail(root, "home");
  expect(project.creativeView.status).toBe("invalid");
  expect(project.artifacts).toHaveLength(2);
});

test("oversize, malformed, non-regular and linked sidecars degrade without exposing paths", () => {
  const { root, sidecar } = fixture();
  writeFileSync(sidecar, " ".repeat(512 * 1024 + 1));
  expect(getProjectDetail(root, "home").creativeView.status).toBe("invalid");
  writeFileSync(sidecar, "{malformed");
  expect(getProjectDetail(root, "home").creativeView).toEqual({
    status: "invalid",
    message: "展示配置无法读取或解析",
  });
  rmSync(sidecar);
  mkdirSync(sidecar);
  expect(getProjectDetail(root, "home").creativeView.status).toBe("invalid");
  rmdirSync(sidecar);
  const target = mkdtempSync(join(tmpdir(), "ranxin-creative-link-"));
  cleanup.unshift(() => rmSync(target, { recursive: true, force: true }));
  symlinkSync(target, sidecar, "junction");
  expect(getProjectDetail(root, "home").creativeView).toEqual({
    status: "invalid",
    message: "展示配置无法读取或解析",
  });
});

test("creative view accepts only explicit historical reference mode", () => {
  const view = valid();
  view.groups[0]!.referenceMode = "historical";
  const { root, sidecar } = fixture();
  writeFileSync(sidecar, JSON.stringify(view));
  expect(getProjectDetail(root, "home").creativeView).toMatchObject({
    status: "ready",
    data: { groups: [{ referenceMode: "historical" }, {}] },
  });
});

test("概览可选复制入口支持文本或本项目说明标题，但不能指定文件、脚本或两种来源", () => {
  const { root, sidecar } = fixture();
  for (const overviewCopy of [
    { label: "复制模板", text: "第一行\n第二行" },
    { label: "复制提示词", briefHeading: "使用模板" },
  ]) {
    writeFileSync(sidecar, JSON.stringify({ ...valid(), overviewCopy }));
    expect(getProjectDetail(root, "home").creativeView).toMatchObject({
      status: "ready",
      data: { overviewCopy },
    });
  }
  for (const overviewCopy of [
    { label: "复制" },
    { label: "复制", text: "模板", briefHeading: "使用模板" },
    { label: "复制", text: "" },
    { label: "复制", briefHeading: " " },
    { label: "复制", text: "x".repeat(16001) },
    { label: "复制", text: "模板", path: "../secret" },
    { label: "复制", text: "模板", command: "echo x" },
  ]) {
    writeFileSync(sidecar, JSON.stringify({ ...valid(), overviewCopy }));
    expect(getProjectDetail(root, "home").creativeView.status).toBe("invalid");
  }
});
