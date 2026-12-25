import { describe, expect, it } from "bun:test";
import { summarizeTags } from "@/lib/skillAnalytics";
import { buildCooccurrenceLinks, buildTagConstellation, skillAccentColor } from "@/lib/skillVisual";
import type { ReleaseDto, TagDto } from "@/types/skill";

const options: TagDto[] = [
  { id: "development", label: "开发" },
  { id: "testing", label: "测试与质量" },
  { id: "data", label: "数据与分析" },
  { id: "design", label: "设计与创作" },
  { id: "operations", label: "运维与部署" },
  { id: "writing", label: "写作与文档" },
  { id: "research", label: "研究与检索" },
  { id: "automation", label: "自动化与工作流" },
];

function release(name: string, tags: string[]): ReleaseDto {
  return {
    folder_id: "f1",
    name,
    version: "1.0.0",
    description: "",
    tags,
    sha256: "a".repeat(64),
    published_at: "2026-12-01T08:00:00Z",
    active: true,
  };
}

describe("标签共现星图与色阶", () => {
  const releases = [
    release("a", ["development", "testing"]),
    release("b", ["development", "testing", "data"]),
    release("c", ["development", "design"]),
    release("d", ["testing", "operations"]),
    release("e", ["design", "writing", "research", "automation"]),
  ];
  const summary = summarizeTags(releases, options);

  it("星图布局确定且节点边界框互不重叠、不超出画布", () => {
    const first = buildTagConstellation(summary.slices, 8);
    const second = buildTagConstellation(summary.slices, 8);
    expect(first).toEqual(second);
    expect(first).toHaveLength(8);
    for (let i = 0; i < first.length; i += 1) {
      const a = first[i];
      expect(a.x - a.width / 2).toBeGreaterThanOrEqual(0);
      expect(a.y - a.height / 2).toBeGreaterThanOrEqual(0);
      expect(a.x + a.width / 2).toBeLessThanOrEqual(420);
      expect(a.y + a.height / 2).toBeLessThanOrEqual(246);
      for (let j = i + 1; j < first.length; j += 1) {
        const b = first[j];
        const overlapX = (a.width + b.width) / 2 - Math.abs(a.x - b.x);
        const overlapY = (a.height + b.height) / 2 - Math.abs(a.y - b.y);
        expect(overlapX <= 1 || overlapY <= 1).toBe(true);
      }
    }
  });

  it("固定高度星图在不同容器宽高比下圆形节点互不重叠", () => {
    const nodes = buildTagConstellation(summary.slices, 9);
    const containers = [
      [320, 162],
      [420, 162],
      [640, 162],
      [290, 190],
    ];
    for (const [w, h] of containers) {
      const circles = nodes.map((node) => {
        const d = Math.min(((node.r * 2) / 420) * w, ((node.r * 2) / 246) * h);
        return { cx: (node.x / 420) * w, cy: (node.y / 246) * h, r: d / 2 };
      });
      for (let i = 0; i < circles.length; i += 1) {
        for (let j = i + 1; j < circles.length; j += 1) {
          const a = circles[i];
          const b = circles[j];
          const dist = Math.hypot(a.cx - b.cx, a.cy - b.cy);
          expect(dist).toBeGreaterThan(a.r + b.r);
        }
      }
    }
  });

  it("共现连线按真实共同标注技能数排序", () => {
    const links = buildCooccurrenceLinks(releases, summary.slices);
    expect(links[0]).toEqual({ source: "development", target: "testing", count: 2 });
    const devDesign = links.find(
      (link) =>
        (link.source === "development" && link.target === "design") ||
        (link.source === "design" && link.target === "development"),
    );
    expect(devDesign?.count).toBe(1);
  });

  it("按预设标签返回领域识别色", () => {
    expect(skillAccentColor(["development"])).toBe("#4f46e5");
    expect(skillAccentColor(["unknown-tag"])).toMatch(/^#[0-9a-f]{6}$/);
  });
});
