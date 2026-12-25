import { describe, expect, it } from "bun:test";
import { inlineParts, parseMarkdown } from "@/lib/markdown";
import { filterReleases, summarizeTags } from "@/lib/skillAnalytics";
import { buildInstallPrompt, buildPrepareCommand, buildUseSkillPrompt } from "@/lib/skillPrompt";
import type { ReleaseDto, TagDto } from "@/types/skill";

const tags: TagDto[] = [
  { id: "development", label: "开发" },
  { id: "testing", label: "测试与质量" },
  { id: "data", label: "数据与分析" },
];

function release(name: string, version: string, tagIds: string[], description = ""): ReleaseDto {
  return {
    folder_id: "f1",
    name,
    version,
    description,
    tags: tagIds,
    sha256: "a".repeat(64),
    published_at: "2026-12-01T08:00:00Z",
    active: true,
  };
}

describe("Copy 使用此技能指令", () => {
  it("包含主技能自检、精确版本拉取与 Windows 命令", () => {
    const prompt = buildUseSkillPrompt(
      { name: "ranxin-deploy", version: "1.2.3", description: "部署检查" },
      "https://skill.example.com/",
    );
    expect(prompt).toContain("GET https://skill.example.com/skill/install");
    expect(prompt).toContain("type=skill.install");
    expect(prompt).toContain("bash ./scripts/agent-call.sh --prepare ranxin-deploy 1.2.3");
    expect(prompt).toContain("& ./scripts/agent-call.ps1 --prepare ranxin-deploy 1.2.3");
    expect(prompt).toContain("技能简介：部署检查");
    expect(prompt).toContain("config/config.json");
  });

  it("主技能安装指令指向标准安装清单地址", () => {
    const prompt = buildInstallPrompt("https://skill.example.com");
    expect(prompt).toContain("GET https://skill.example.com/skill/install");
    expect(prompt).toContain("sha256");
  });

  it("本地准备命令只包含指定名称与版本", () => {
    expect(buildPrepareCommand("my-skill", "0.1.0")).toBe(
      "bash ./scripts/agent-call.sh --prepare my-skill 0.1.0",
    );
  });
});

describe("目录筛选与标签统计", () => {
  const items = [
    release("alpha-api", "1.0.0", ["development", "testing"], "接口生成工具"),
    release("beta-deploy", "2.0.0", ["data"], "数据部署分析"),
    release("gamma-doc", "0.3.1", [], "写作指南"),
  ];

  it("按名称或简介不区分大小写匹配，标签需全部包含", () => {
    expect(filterReleases(items, "ALPHA", [])).toHaveLength(1);
    expect(filterReleases(items, "接口生成", [])).toHaveLength(1);
    expect(filterReleases(items, "", ["testing"])).toHaveLength(1);
    expect(filterReleases(items, "beta", ["development"])).toHaveLength(0);
    expect(filterReleases(items, "  ", [])).toHaveLength(3);
  });

  it("统计互斥覆盖率与独立标签占比", () => {
    const summary = summarizeTags(items, tags);
    expect(summary.taggedSkills).toBe(2);
    expect(summary.untagged).toBe(1);
    expect(summary.uniqueTags).toBe(3);
    expect(summary.slices.every((slice) => slice.count === 1)).toBe(true);
    expect(summary.slices.map((slice) => slice.id).sort()).toEqual([
      "data",
      "development",
      "testing",
    ]);
    expect(summary.slices[0]?.ratio).toBeCloseTo(1 / 3);
  });
});

describe("SKILL.md 结构化解析与安全链接", () => {
  const source = [
    "---",
    "name: demo-skill",
    "description: demo",
    "---",
    "# 总览",
    "介绍 **重点** 与 `code`。",
    "## 快速开始",
    "```bash",
    "echo ok",
    "```",
    "> 注意授权边界",
    "| 字段 | 说明 |",
    "| --- | --- |",
    "| path | 路径 |",
    "[外链](https://example.com/doc) [危险](javascript:alert(1))",
  ].join("\n");

  it("剥离 frontmatter 并提取标题、代码、引用和表格", () => {
    const parsed = parseMarkdown(source);
    expect(parsed.headings.map((h) => h.text)).toEqual(["总览", "快速开始"]);
    expect(parsed.headings[0]).toMatchObject({ level: 3, id: "skill-doc-heading-0" });
    const kinds = parsed.blocks.map((block) => block.kind);
    expect(kinds).toContain("code");
    expect(kinds).toContain("quote");
    expect(kinds).toContain("table");
    const code = parsed.blocks.find((block) => block.kind === "code");
    expect(code && "language" in code ? code.language : "").toBe("bash");
  });

  it("内联渲染仅允许 http/https 链接", () => {
    const parts = inlineParts("[危险](javascript:alert(1)) [安全](https://example.com)");
    expect(
      parts.some((part) => part.tag === "a" && part.attrs?.href === "https://example.com/"),
    ).toBe(true);
    expect(
      parts.some((part) => part.tag === "a" && part.attrs?.href?.startsWith("javascript:")),
    ).toBe(false);
  });
});
