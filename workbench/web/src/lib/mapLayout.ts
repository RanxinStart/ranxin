import type { InsightEdge, InsightNode } from "@shared/insights";
import type { Diagram, Direction, Lens } from "@/lib/mapModel";
export const tileW = 192,
  tileH = 58;
const pitchX = 249,
  pitchY = 80;
export interface Tile {
  node: InsightNode;
  members: InsightNode[];
  x: number;
  y: number;
}
interface Wire {
  key: string;
  edge: InsightEdge;
  members: InsightEdge[];
  d: string;
}
interface Scene {
  pages: number;
  tiles: Tile[];
  wires: Wire[];
  headings: { label: string; x: number }[];
  width: number;
  height: number;
}
function arrange(columns: Tile[][], labels: string[], edges: InsightEdge[]): Scene {
  const active = columns
    .map((col, i) => ({ col, label: labels[i] ?? "" }))
    .filter((c) => c.col.length);
  const h = Math.max(1, ...active.map((c) => c.col.length));
  const headings = active.map((a, i) => ({ label: a.label, x: i * pitchX }));
  const byId = new Map<string, Tile>();
  const tiles = active.flatMap(({ col }, i) => {
    col.forEach((t, j) => {
      t.x = i * pitchX;
      t.y = 34 + pitchY * (j + (h - col.length) / 2);
      for (const m of t.members) byId.set(m.id, t);
    });
    return col;
  });
  const wires: Wire[] = [];
  const keys = new Map<string, Wire>();
  for (const edge of edges) {
    const a = byId.get(edge.from),
      b = byId.get(edge.to);
    if (!a || !b || a === b) continue;
    const key = JSON.stringify([a.node.id, b.node.id, edge.layer, edge.confidence]);
    const existing = keys.get(key);
    if (existing) {
      existing.members.push(edge);
      continue;
    }
    const right = b.x > a.x;
    const x = a.x + (right ? tileW : 0),
      y = a.y + tileH / 2;
    const X = b.x + (right ? 0 : tileW),
      Y = b.y + tileH / 2;
    const mid = (x + X) / 2;
    const d =
      a.x === b.x
        ? `M${a.x + tileW} ${y} C${a.x + tileW + 36} ${y} ${b.x + tileW + 36} ${Y} ${b.x + tileW} ${Y}`
        : Math.abs(a.x - b.x) <= pitchX
          ? `M${x} ${y} C${mid} ${y} ${mid} ${Y} ${X} ${Y}`
          : `M${x} ${y} H${x + (right ? 22 : -22)} V24 H${X + (right ? -22 : 22)} V${Y} H${X}`;
    const wire = { key, d, edge, members: [edge] };
    keys.set(key, wire);
    wires.push(wire);
  }
  return {
    pages: 1,
    tiles,
    wires,
    headings,
    width: Math.max(0, (active.length - 1) * pitchX + tileW),
    height: h * pitchY + 22,
  };
}

const single = (node: InsightNode): Tile => ({ node, members: [node], x: 0, y: 0 });
function topology(graph: Diagram, expanded: Set<string>) {
  const lanes: Tile[][] = [[], [], [], []];
  const groups = new Map<string, Tile>();
  for (const n of [...graph.nodes].sort(
    (a, b) => a.project.localeCompare(b.project) || a.label.localeCompare(b.label),
  )) {
    const col = n.kind === "host" ? 0 : n.kind === "gateway" ? 1 : n.kind === "entry" ? 2 : 3;
    if (col === 3 && !expanded.has(n.project)) {
      const existing = groups.get(n.project);
      if (existing) {
        existing.members.push(n);
        continue;
      }
      const t = single(n);
      groups.set(n.project, t);
      lanes[col]?.push(t);
    } else lanes[col]?.push(single(n));
  }
  const scene = arrange(
    lanes,
    ["01   Host", "02   Gateway", "03   项目入口", "04   内部服务"],
    graph.edges,
  );
  return scene;
}

export function hub(graph: Diagram) {
  const degree = new Map<string, number>();
  for (const edge of graph.edges) {
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1);
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1);
  }
  return graph.nodes.reduce<InsightNode | undefined>(
    (best, n) => (!best || (degree.get(n.id) ?? 0) > (degree.get(best.id) ?? 0) ? n : best),
    undefined,
  );
}

export function layout(
  graph: Diagram,
  layer: Lens,
  id: string,
  expanded: Set<string>,
  page = 0,
  depth = 1,
  direction: Direction = "both",
) {
  if (layer === "route") return topology(graph, expanded);
  // Show disconnected service pairs together whenever every edge fits two columns.
  const from = new Set(graph.edges.map((e) => e.from));
  const to = new Set(graph.edges.map((e) => e.to));
  if (
    direction === "both" &&
    from.size &&
    from.size <= 7 &&
    to.size <= 7 &&
    graph.nodes.every((n) => from.has(n.id) !== to.has(n.id))
  ) {
    return arrange(
      [
        graph.nodes.filter((n) => from.has(n.id)).map(single),
        graph.nodes.filter((n) => to.has(n.id)).map(single),
      ],
      ["来源", "目标"],
      graph.edges,
    );
  }
  const focus = graph.nodes.find((n) => n.id === id) ?? hub(graph);
  if (!focus) return arrange([], [], []);
  const upstream = new Set<string>(),
    downstream = new Set<string>();
  for (const edge of graph.edges) {
    if (edge.to === focus.id) upstream.add(edge.from);
    if (edge.from === focus.id) downstream.add(edge.to);
  }
  const related = graph.nodes.filter((n) => n.id !== focus.id);
  if (upstream.size + downstream.size === 0) {
    const cols: Tile[][] = [[], [], []];
    [focus, ...related].slice(page * 21, (page + 1) * 21).forEach((n, i) => {
      cols[i % 3]?.push(single(n));
    });
    return {
      ...arrange(cols, ["节点目录", "", ""], []),
      pages: Math.ceil(graph.nodes.length / 21),
    };
  }
  const before = related.filter((n) => direction !== "out" && upstream.has(n.id));
  const after = related.filter(
    (n) =>
      direction !== "in" && downstream.has(n.id) && (direction === "out" || !upstream.has(n.id)),
  );
  const window = (nodes: InsightNode[]) => nodes.slice(page * 7, (page + 1) * 7).map(single);
  const left = [window(before)],
    right = [window(after)];
  const seen = new Set([focus.id, ...before.map((n) => n.id), ...after.map((n) => n.id)]);
  const extend = (lanes: Tile[][], reverse: boolean) => {
    const previous = new Set(lanes.at(-1)?.map((t) => t.node.id));
    if (!previous.size) return;
    const targets = new Set<string>();
    for (const edge of graph.edges) {
      const source = reverse ? edge.to : edge.from;
      const target = reverse ? edge.from : edge.to;
      if (previous.has(source) && !seen.has(target)) targets.add(target);
    }
    const next = related.filter((n) => targets.has(n.id)).slice(0, 7);
    for (const n of next) seen.add(n.id);
    lanes.push(next.map(single));
  };
  for (let hop = 2; hop <= Math.min(4, depth); hop++) {
    extend(right, false);
    extend(left, true);
  }
  const scene = arrange(
    [...left.reverse(), [single(focus)], ...right],
    [
      ...left.map((_, i) => `上游 · ${i + 1}`).reverse(),
      "当前节点",
      ...right.map((_, i) => `下游 · ${i + 1}`),
    ],
    graph.edges,
  );
  return { ...scene, pages: Math.max(1, Math.ceil(Math.max(before.length, after.length) / 7)) };
}
