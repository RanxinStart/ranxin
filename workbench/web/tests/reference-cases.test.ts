import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import catalog from "../../cases/catalog.json";
import {
  caseInstruction,
  collectCaseInstruction,
  filterCases,
  parseCaseCatalog,
} from "../../shared/reference-cases.ts";
import { desktopApps, findWindowApp, groups } from "../src/components/desktop/desktopApps.ts";

test("案例登记、真实源码、搜索和复制意图一致", () => {
  const entries = parseCaseCatalog(catalog);
  expect(entries.length).toBeGreaterThanOrEqual(5);
  expect(filterCases(entries, "粗描边", "画风参考").map((item) => item.id)).toEqual([
    "hand-drawn-chibi",
  ]);
  for (const item of entries) {
    for (const path of item.sources)
      expect(existsSync(resolve(import.meta.dir, "../../..", path))).toBe(true);
    if (item.preview) expect(findWindowApp(item.preview)).toBeDefined();
    const prompt = caseInstruction(item);
    expect(prompt).toContain(item.title);
    for (const source of item.sources) expect(prompt).toContain(source);
    for (const quality of item.qualities) expect(prompt).toContain(quality);
    expect(prompt.endsWith("任务需求：")).toBe(true);
    expect(prompt).not.toContain("【用户");
    if (item.category === "画风参考") expect(prompt).toContain("不默认照搬人物");
  }
  expect(filterCases(entries, "点拖", "开发参考").map((x) => x.id)).toEqual(["button-drag-adjust"]);
  expect(filterCases(entries, "不存在", "")).toEqual([]);
  expect(filterCases(entries, "布局类 页面级", "开发参考").map((x) => x.id)).toContain(
    "stable-tool-layout",
  );
  expect(filterCases(entries, "组件级", "开发参考").map((x) => x.id)).toEqual([
    "button-drag-adjust",
    "node-link-canvas",
  ]);
  expect(collectCaseInstruction).toContain("workbench/cases/catalog.json");
});

test("拒绝重复 ID、绝对路径、上级路径和外部预览，并登记桌面入口", () => {
  const entry = parseCaseCatalog(catalog)[0];
  if (!entry) throw new Error("Missing fixture");
  for (const sources of [["../private"], ["/absolute"], ["D:/secret"], ["a\\b"], ["a/.env"]])
    expect(() => parseCaseCatalog([{ ...entry, sources }])).toThrow();
  expect(() => parseCaseCatalog([entry, entry])).toThrow();
  expect(() => parseCaseCatalog([{ ...entry, preview: "https://example.com" }])).toThrow();
  expect(() =>
    parseCaseCatalog([{ ...entry, render: { kind: "demo", demo: "unknown" } }]),
  ).toThrow();
  expect(() =>
    parseCaseCatalog([
      {
        ...entry,
        render: {
          kind: "images",
          images: [{ projectId: "test", path: "attachments/../secret.png", alt: "无效" }],
        },
      },
    ]),
  ).toThrow();
  expect(desktopApps.find((x) => x.path === "/reference-cases")?.label).toBe("我想要这个");
  expect(groups.some((x) => x.paths.includes("/reference-cases"))).toBe(true);
});

test("HTML 案例仅允许已登记项目 HTML 路径，复制时保留来源", () => {
  const entry = parseCaseCatalog(catalog)[0]!;
  const htmlPreview = { projectId: "prompt-composer", path: "html/example.html" };
  const [valid] = parseCaseCatalog([{ ...entry, htmlPreview }]);
  expect(valid?.htmlPreview).toEqual(htmlPreview);
  expect(caseInstruction(valid!)).toContain("workbench/projects/prompt-composer/html/example.html");
  expect(() =>
    parseCaseCatalog([{ ...entry, htmlPreview: { ...htmlPreview, path: "html/../private.html" } }]),
  ).toThrow();
});
