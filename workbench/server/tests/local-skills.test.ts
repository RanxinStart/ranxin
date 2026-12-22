import { afterEach, expect, test } from "bun:test";
import { linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type LocalSkill, skillDescriptionSummary } from "../../shared/local-skills.ts";
import {
  isPreferenceValue,
  rememberWindowBox,
  savedWindowBox,
  type WindowGeometry,
  windowGeometryKey,
} from "../../shared/preferences.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";

const cleanups: Array<() => void | Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function setup() {
  const root = mkdtempSync(join(tmpdir(), "rx-local-skills-"));
  cleanups.push(() => rmSync(root, { recursive: true, force: true }));
  const library = join(root, "library", "ranxin-skill");
  const server = createWorkbenchServer(loadConfig({ WORKBENCH_ROOT: root, WORKBENCH_PORT: "0" }));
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
  const url = `http://127.0.0.1:${address.port}/api/local-skills`;
  const put = (folder: string, body: string) => {
    const directory = join(library, folder);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "SKILL.md"), body);
    return directory;
  };
  const list = async () => {
    const response = await fetch(url);
    expect(response.status).toBe(200);
    return (await response.json()) as LocalSkill[];
  };
  return { root, library, put, list };
}

test("只返回技能 YAML 声明的名称与描述，支持折叠和多行描述，保留目录身份", async () => {
  const { put, list } = await setup();
  const directory = put(
    "image-denoise",
    "\uFEFF---\r\nname: image-denoise\r\ndescription: >-\r\n  处理动漫插画。\r\n  保留原始风格。\r\nmetadata:\r\n  display_name: 插画降噪\r\n---\r\nPRIVATE_BODY",
  );
  put(
    "simple",
    "---\nname: original-name\ndescription: '读取输入: 输出结果'\n---\nSHOULD_NOT_RETURN",
  );
  const rows = await list();
  expect(rows).toHaveLength(2);
  expect(rows.find((row) => row.folder === "image-denoise")).toEqual({
    name: "插画降噪",
    directory,
    folder: "image-denoise",
    description: "处理动漫插画。 保留原始风格。",
  });
  expect(rows.find((row) => row.folder === "simple")?.description).toBe("读取输入: 输出结果");
  expect(JSON.stringify(rows)).not.toContain("PRIVATE_BODY");
  expect(JSON.stringify(rows)).not.toContain("SHOULD_NOT_RETURN");
});

test("缺失或损坏的 YAML 不影响其他技能，忽略软链硬链和未登记的文件", async () => {
  const { root, library, put, list } = await setup();
  expect(await list()).toEqual([]);
  const valid = put("valid", "---\nname: valid\ndescription: 描述\n---");
  put("broken", "---\nname: [bad\n---\n正文");
  put("plain", "# 标题\n正文");
  put("oversized", "---\nname: oversized\ndescription: " + "x".repeat(17000) + "\n---");
  mkdirSync(join(library, "no-skill"));
  mkdirSync(join(library, "duplicate"));
  linkSync(join(valid, "SKILL.md"), join(library, "duplicate", "SKILL.md"));
  // 源和副本现为硬链接，均不读取；另一个独立的有效技能仍存在。
  put("independent", "---\nname: independent\ndescription: 可用\n---");
  mkdirSync(join(root, "outside"));
  writeFileSync(join(root, "outside", "SKILL.md"), "---\nname: outside\ndescription: 外部\n---");
  symlinkSync(join(root, "outside"), join(library, "linked"), "junction");
  const rows = await list();
  expect(rows.map((row) => row.folder).sort()).toEqual([
    "broken",
    "independent",
    "oversized",
    "plain",
  ]);
  for (const folder of ["broken", "plain", "oversized"])
    expect(rows.find((row) => row.folder === folder)?.description).toBeNull();
  expect(rows.find((row) => row.folder === "independent")?.description).toBe("可用");
});

test("摘要仅截取原始描述，短描述保持完整，且保留 Unicode", () => {
  const original = "处理动漫插画。";
  expect(skillDescriptionSummary(original)).toEqual({ text: original, shortened: false });
  expect(skillDescriptionSummary(null)).toEqual({ text: "", shortened: false });
  const long = "使用局部工具处理动漫插画，保持原始风格与画布尺寸。".repeat(10);
  const summary = skillDescriptionSummary(long);
  expect(summary.shortened).toBe(true);
  expect(long.startsWith(summary.text.slice(0, -1))).toBe(true);
  expect(Array.from(summary.text).length).toBeLessThanOrEqual(161);
  const unicode = "😀".repeat(200);
  expect(Array.from(skillDescriptionSummary(unicode).text).length).toBe(161);
});

test("技能库可自定义固定入口并保存窗口尺寸", () => {
  expect(isPreferenceValue("ranxin:v5:desktop:pins:1", JSON.stringify(["/skill-library"]))).toBe(
    true,
  );
  const saved: WindowGeometry = {};
  const box = { x: 40, y: 60, w: 800, h: 500 };
  rememberWindowBox(saved, { ...box, id: "/skill-library" });
  expect(savedWindowBox(saved, "/skill-library")).toEqual(box);
  expect(isPreferenceValue(windowGeometryKey, JSON.stringify(saved))).toBe(true);
});
