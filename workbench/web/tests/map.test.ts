import { describe, expect, test } from "bun:test";
import type { InsightEdge, InsightNode } from "../../shared/insights";
import { layout, tileH, tileW } from "../src/lib/mapLayout";
import { changedFiles, fabric, fallback, trace } from "../src/lib/mapModel";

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
    expect(expanded.wires).toHaveLength(data.edges.length);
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
      nodes: [".", "packages", "packages/rcli", "clients/app"].map((dir) => ({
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
  });
});
