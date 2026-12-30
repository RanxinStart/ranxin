import { expect, test } from "bun:test";
import {
  nodeLinkRegionLayout,
  nodeLinkRegionLinks,
  nodeLinkRegions,
} from "../../web/src/components/ui/nodeLinkRegionLayout.ts";
import { loadConfig } from "../src/config.ts";
import { ruleReadGraph } from "../src/modules/rules/readGraph.ts";
import { getRuleCatalog } from "../src/modules/rules/service.ts";

test("rule graph keeps the original line and distinguishes evidenced reading conditions and references", () => {
  const documents = [
    { id: "root", source: "AGENTS.md" },
    { id: "scope", source: "docs/scope.md" },
    { id: "example", source: "docs/example.md", categoryId: "visual-design" },
  ];
  const root = [
    "## 读取",
    "| 触发条件 | 阅读入口 |",
    "| 修改数据时 | [Scope](docs/scope.md#schema) |",
    "",
    "**[ALWAYS]** 每项任务按[执行步骤](docs/scope.md#steps)执行。",
    "修改 Schema 必须先读 [Scope](docs/scope.md#schema)。",
    "另见 [普通链接](docs/scope.md#other)。",
    "可选参考 [设计样张](docs/example.md)。",
    "采用 [`code-module`](docs/scope.md#code-label)。",
    "```md",
    "[Sample](docs/scope.md#sample)",
    "```",
    "Read `[example](docs/scope.md#code)` later.",
    "[External](https://example.org/docs/scope.md)",
    "[Unregistered](docs/other.md)",
  ].join("\n");
  const edges = ruleReadGraph(documents, (source) =>
    source === "AGENTS.md" ? root : source === "docs/scope.md" ? "[Root](../AGENTS.md)" : "",
  );
  expect(edges.map(({ kind }) => kind)).toEqual([
    "conditional",
    "required",
    "conditional",
    "link",
    "reference",
    "link",
    "navigation",
  ]);
  expect(edges[0]).toEqual({
    from: "root",
    to: "scope",
    anchor: "schema",
    label: "Scope",
    context: "修改数据时",
    kind: "conditional",
    excerpt: "| 修改数据时 | [Scope](docs/scope.md#schema) |",
  });
  expect(edges[5]?.label).toBe("`code-module`");
  expect(edges[5]?.excerpt).toContain("[`code-module`]");
  expect(edges.at(-1)?.to).toBe("root");
});

test("the repository graph retains all registered references, including a literal code-label link", () => {
  const { repositoryRoot, rulesRoot } = loadConfig();
  const catalog = getRuleCatalog(repositoryRoot, rulesRoot);
  const root = catalog.documents.find((document) => document.source === "AGENTS.md");
  const edge = catalog.readGraph.find(
    (link) => link.from === root?.id && link.to === "architecture",
  );
  expect(edge?.context).toContain("跨系统设计");
  expect(edge?.kind).toBe("conditional");
  const codeLabel = catalog.readGraph.find(
    (link) => link.from === "frontend-styles" && link.to === "fn-component-gen",
  );
  expect(codeLabel?.label).toBe("`@stardev/fn-component-gen`");
  const registered = new Set(catalog.documents.map((document) => document.id));
  expect(
    catalog.readGraph.every((link) => registered.has(link.from) && registered.has(link.to)),
  ).toBe(true);
  expect(catalog.readGraph.every((link) => link.excerpt.includes(link.label))).toBe(true);
});

test("actual category regions preserve every rule exactly once and group UI reference nodes", () => {
  const { repositoryRoot, rulesRoot } = loadConfig();
  const catalog = getRuleCatalog(repositoryRoot, rulesRoot);
  const root = catalog.documents.find((document) => document.source === "AGENTS.md");
  const scene = nodeLinkRegionLayout(
    nodeLinkRegions(catalog.categories, catalog.documents, root?.id),
    root?.id,
  );
  expect(scene.positions.size).toBe(catalog.documents.length);
  const expected = catalog.documents
    .filter((document) => document.categoryId === "visual-design")
    .map((doc) => doc.id);
  const design = scene.panels.find((panel) => panel.id === "visual-design");
  expect(design?.ids).toEqual(expected);
  expect(design?.columns).toBe(Math.ceil(Math.sqrt(expected.length)));
  for (const panel of scene.panels) {
    const section = scene.sections.find((entry) => panel.ids.every((id) => entry.ids.includes(id)));
    if (!section) throw Error("Missing category region");
    expect(panel.x).toBeGreaterThan(section.x);
    expect(panel.x + panel.w).toBeLessThan(section.x + section.w);
    for (const id of panel.ids) {
      const box = scene.positions.get(id);
      if (!box) throw Error("Missing document node");
      expect(box.x).toBeGreaterThan(panel.x);
      expect(box.y).toBeGreaterThan(panel.y);
      expect(box.x + box.w).toBeLessThan(panel.x + panel.w);
      expect(box.y + box.h).toBeLessThan(panel.y + panel.h);
    }
  }
  const all = [...scene.positions.values()];
  expect(
    all.every((a, i) =>
      all
        .slice(i + 1)
        .every((b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y),
    ),
  ).toBe(true);
  const wide = nodeLinkRegionLayout(
    nodeLinkRegions(catalog.categories, catalog.documents, root?.id),
    root?.id,
    204,
    64,
    true,
  );
  expect(wide.positions.size).toBe(scene.positions.size);
  expect(wide.width).toBeGreaterThan(scene.width);
  expect(wide.height).toBeLessThan(scene.height);
  const links = nodeLinkRegionLinks(catalog.readGraph, scene.positions);
  expect(links).toHaveLength(
    new Set(catalog.readGraph.map((edge) => `${edge.from}/${edge.to}`)).size,
  );
  expect(links.every((link) => Boolean(link.path))).toBe(true);
});

test("new categories and unknown membership remain visible without fixed document IDs", () => {
  const categories = [
    {
      id: "area",
      title: "Area",
      children: [{ id: "sub", title: "Sub", children: [{ id: "nested", title: "Nested" }] }],
    },
  ];
  const documents = [
    { id: "root", categoryId: "area" },
    { id: "x", categoryId: "nested" },
    { id: "y", categoryId: "missing" },
    { id: "z", categoryId: "area" },
  ];
  const scene = nodeLinkRegionLayout(nodeLinkRegions(categories, documents, "root"), "root");
  expect([...scene.positions.keys()].sort()).toEqual(["root", "x", "y", "z"]);
  expect(scene.panels.find((panel) => panel.id === "nested")?.title).toBe("Sub / Nested");
  expect(scene.panels.find((panel) => panel.id === "uncategorized")?.ids).toEqual(["y"]);
  const links = nodeLinkRegionLinks(
    [
      { from: "x", to: "z" },
      { from: "z", to: "x" },
      { from: "x", to: "z" },
    ],
    scene.positions,
  );
  expect(links).toHaveLength(2);
  expect(links[0]?.path).not.toBe(links[1]?.path);
});
