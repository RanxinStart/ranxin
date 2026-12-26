import { describe, expect, test } from "bun:test";
import type { InsightEdge, InsightNode } from "../../shared/insights";
import { layout, tileH, tileW } from "../src/lib/mapLayout";
import { changedFiles, fabric, fallback, projectRule, trace } from "../src/lib/mapModel";

function node(id: string, kind: InsightNode["kind"], project: string, path = id): InsightNode {
  return { id, kind, project, path, detail: "", label: id, line: 1 };
}
function edge(from: string, to: string, layer: InsightEdge["layer"] = "route"): InsightEdge {
  return { from, to, layer, label: "", confidence: "declared", path: "test", line: 1 };
}
const nodes = [
  node("h", "host", "."),
  node("g", "gateway", "nginx-gateway"),
  node("a", "entry", "alpha"),
  node("b", "entry", "beta"),
  node("a-web", "service", "alpha"),
  node("a-api", "service", "alpha"),
  node("b-api", "service", "beta"),
  node("net", "network", "nginx-gateway"),
  node("lib", "file", "alpha", "lib.rs"),
  node("use", "file", "alpha", "use.rs"),
  node("s", "file", "beta", "A.vue"),
];
const edges = [
  edge("h", "g"),
  edge("g", "a"),
  edge("a", "a-web"),
  edge("a", "a-api"),
  edge("b", "b-api"),
  edge("a-api", "net", "network"),
  edge("a-api", "b-api", "api"),
  edge("lib", "use", "import"),
  edge("s", "lib", "import"),
];
const graph = { nodes, edges };
describe("architecture map", () => {
  test("API calls reach SQL tables through functions, not unrelated file-level queries", () => {
    const data = fabric(
      {
        nodes: [
          node("ui", "file", "alpha"),
          node("api", "api", "alpha"),
          node("handler", "handler", "alpha"),
          node("function:service", "handler", "alpha"),
          node("function:repo", "handler", "alpha"),
          node("table", "table", "alpha"),
          node("other", "table", "alpha"),
          node("file", "file", "alpha"),
        ],
        edges: [
          { ...edge("ui", "api", "api"), label: "客户端请求" },
          edge("api", "handler", "call"),
          edge("handler", "function:service", "call"),
          edge("function:service", "function:repo", "call"),
          edge("function:repo", "table", "database"),
          { ...edge("handler", "file", "call"), label: "定义" },
          edge("file", "other", "database"),
        ],
      },
      "alpha",
      "call",
    );
    expect(data.edges).toHaveLength(5);
    const downstream = layout(data, "call", "api", new Set(), 0, 4, "out");
    expect(downstream.tiles.map((t) => t.node.id)).toEqual([
      "api",
      "handler",
      "function:service",
      "function:repo",
      "table",
    ]);
    expect(downstream.wires).toHaveLength(4);
    expect(layout(data, "call", "api", new Set(), 0, 1, "in").tiles.map((t) => t.node.id)).toEqual([
      "ui",
      "api",
    ]);
    expect(layout(data, "call", "api", new Set(), 0, 2).tiles).toHaveLength(4);
  });
  test("collapsed wires preserve each target and trace every member", () => {
    const data = fabric(graph, "", "route");
    const group = layout(data, "route", "a", new Set()).wires.find((w) => w.edge.from === "a");
    expect(group?.members).toHaveLength(2);
    expect(trace(data.edges, ["a-api", "b-api"], "in")).toEqual(
      new Set(["a-api", "b-api", "a", "b", "g", "h"]),
    );
  });
  test("cyclic multi-level layouts keep one tile per node and bound the first page", () => {
    const graph = {
      nodes: [
        node("hub", "file", "p"),
        ...Array.from({ length: 9 }, (_, i) => node(String(i), "file", "p")),
      ],
      edges: [
        ...Array.from({ length: 9 }, (_, i) => edge("hub", String(i), "import")),
        edge("1", "hub", "import"),
        edge("1", "7", "import"),
      ],
    };
    const scene = layout(graph, "import", "hub", new Set(), 0, 4, "out");
    expect(scene.pages).toBe(2);
    expect(new Set(scene.tiles.map((t) => t.node.id)).size).toBe(8);
    expect(
      layout(graph, "import", "hub", new Set(), 1, 4, "out").tiles.map((t) => t.node.id),
    ).toEqual(["hub", "7", "8"]);
  });
  test("preserves real four-tier paths and never invents gateway links", () => {
    expect(fabric(graph, "alpha", "route").nodes.map((n) => n.id)).toEqual([
      "h",
      "g",
      "a",
      "a-web",
      "a-api",
    ]);
    expect(fabric(graph, "beta", "route").nodes.map((n) => n.id)).toEqual(["b", "b-api"]);
    expect(fabric(graph, "alpha", "network").nodes.map((n) => n.id)).toEqual(["a-api", "net"]);
    expect(fabric(graph, "alpha", "api").nodes.map((n) => n.id)).toEqual(["a-api", "b-api"]);
    expect(fabric(graph, "alpha", "rust").nodes.map((n) => n.id)).toEqual(["lib", "use"]);
    expect(fabric(graph, "", "ui").nodes.map((n) => n.id)).toEqual(["s"]);
  });
  test("cycles stop, siblings do not count as downstream dependencies", () => {
    const cycle = [edge("a", "b"), edge("b", "a"), edge("b", "c"), edge("c", "d"), edge("b", "e")];
    expect(trace(cycle, "c", "in")).toEqual(new Set(["a", "b", "c"]));
    expect(trace(cycle, "c", "out")).toEqual(new Set(["c", "d"]));
    expect(trace(cycle, "c", "both").has("e")).toBe(false);
  });
  test("expanded groups keep coordinates disjoint and all links finite", () => {
    const data = fabric(graph, "", "route");
    const compact = layout(data, "route", "a", new Set());
    const expanded = layout(data, "route", "a", new Set(["alpha"]));
    expect(compact.tiles.length + 1).toBe(expanded.tiles.length);
    expect(expanded.headings).toHaveLength(4);
    expect(expanded.wires.flatMap((wire) => wire.members)).toHaveLength(data.edges.length);
    expect(compact.groups).toHaveLength(0);
    expect(expanded.groups).toHaveLength(1);
    const box = expanded.groups[0]!;
    expect(box.project).toBe("alpha");
    const members = expanded.tiles.filter(
      (t) => t.node.project === "alpha" && t.node.kind === "service",
    );
    expect(members).toHaveLength(2);
    for (const t of members) {
      expect(t.x).toBeGreaterThan(box.x);
      expect(t.y).toBeGreaterThan(box.y);
      expect(t.x + tileW).toBeLessThan(box.x + box.width);
      expect(t.y + tileH).toBeLessThan(box.y + box.height);
    }
    const neighbor = expanded.tiles.find((t) => t.node.id === "b-api")!;
    expect(neighbor.y).toBeGreaterThan(box.y + box.height);
    expect(box.x + box.width).toBeLessThanOrEqual(expanded.width);
    expect(box.y + box.height).toBeLessThanOrEqual(expanded.height);
    for (const wire of expanded.wires) expect(wire.d).not.toContain("NaN");
    for (const a of expanded.tiles)
      for (const b of expanded.tiles)
        if (a !== b)
          expect(Math.abs(a.x - b.x) >= tileW || Math.abs(a.y - b.y) >= tileH).toBe(true);
  });
  test("changed file matching uses longest registered path and both rename endpoints", () => {
    const map = {
      branch: "v4",
      errors: [],
      nodes: [".", "packages", "packages/rcli", "clients/app", "apps/ranxin-tools"].map((dir) => ({
        dir,
        changes: 0,
        name: dir,
        category: "",
        priority: 1,
        files: [],
        routes: [],
        containers: [],
        state: "",
        stack: [],
      })),
    };
    const result = changedFiles(map, [
      { path: "clients/app/file.ts", oldPath: "packages/rcli/file.ts" },
      { path: "packages/x/main.ts" },
    ]);
    expect(result.counts.get("packages/rcli")).toBe(1);
    expect(result.counts.get("clients/app")).toBe(1);
    expect(result.counts.get("packages")).toBe(1);
    expect(result.paths.size).toBe(3);
    expect(fallback(map).coverage.scanned).toBe(0);
    const old = changedFiles(map, [{ path: "ranxin-tools/web/App.vue" }]);
    expect(old.counts.get("apps/ranxin-tools")).toBe(1);
    expect(old.paths.has("apps/ranxin-tools/web/App.vue")).toBe(true);
    expect(projectRule("apps/ranxin-agent-memory")).toBe("memory-local");
    expect(projectRule("infra/ranxin-data")).toBe("data-local");
    expect(projectRule("infra/nginx-gateway")).toBe("architecture");
    expect(projectRule("projects/ranxin-view")).toBe("root-agents");
  });
});

test("四个内部服务共用两列外框，保留原始关系，单个服务不分组", () => {
  const members = ["one", "two", "three", "four"].map((id) => node(id, "service", "alpha"));
  const route = {
    nodes: [node("entry", "entry", "alpha"), ...members, node("single", "service", "beta")],
    edges: members.map((n) => edge("entry", n.id)),
  };
  const scene = layout(route, "route", "entry", new Set(["alpha", "beta"]));
  expect(scene.groups).toHaveLength(1);
  expect(scene.groups[0]?.columns).toBe(2);
  expect(scene.wires.flatMap((w) => w.members)).toHaveLength(4);
  expect(scene.tiles).toHaveLength(6);
  expect(
    new Set(scene.tiles.filter((t) => members.some((n) => n.id === t.node.id)).map((t) => t.x))
      .size,
  ).toBe(2);
});
