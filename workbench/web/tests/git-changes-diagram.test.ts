import { expect, test } from "bun:test";
import { changedFileDiagram, nodeHeight, nodeWidth } from "../src/lib/changedFileDiagram";

test("变更图只显示改动路径，有折叠计数及正确的目录连线", () => {
  const paths = [
    "workbench/README.md",
    "workbench/web/src/main.ts",
    "workbench/web/src/style.css",
    "AGENTS.md",
  ];
  const graph = changedFileDiagram(paths, new Set(["workbench", "workbench/web"]), false);
  expect(graph.nodes[0]?.count).toBe(4);
  expect(graph.nodes.find((node) => node.path === "workbench/web/src")?.count).toBe(2);
  expect(graph.nodes.some((node) => node.path === "workbench/web/src/main.ts")).toBe(false);
  expect(graph.edges.find((edge) => edge.to.path === "workbench/README.md")?.from.path).toBe(
    "workbench",
  );
  const full = changedFileDiagram(paths, new Set(), true);
  expect(
    full.nodes
      .filter((node) => !node.folder)
      .map((node) => node.path)
      .sort(),
  ).toEqual([...paths].sort());
  for (const node of full.nodes) {
    for (const other of full.nodes) {
      if (node.id !== other.id && node.depth === other.depth)
        expect(
          Math.abs(node.y - other.y) >= nodeHeight || Math.abs(node.x - other.x) >= nodeWidth,
        ).toBe(true);
    }
  }
});

test("同名旧文件与新目录保留各自节点及连线", () => {
  const graph = changedFileDiagram(["apps/example", "apps/example/index.ts"], new Set(), true);
  expect(graph.nodes.filter((node) => node.path === "apps/example").map((node) => node.id)).toEqual(
    ["dir:apps/example", "file:apps/example"],
  );
  expect(graph.edges.find((edge) => edge.to.path.endsWith("index.ts"))?.from.id).toBe(
    "dir:apps/example",
  );
});

test("同一目录四个末级文件复用二列外框，单文件不增加外框", () => {
  const graph = changedFileDiagram(["p/a", "p/b", "p/c", "p/d", "q/a"], new Set(), true);
  expect(graph.groups).toHaveLength(1);
  expect(graph.groups[0]?.columns).toBe(2);
  expect(graph.groups[0]?.members).toHaveLength(4);
  expect(graph.edges).toHaveLength(7);
});
