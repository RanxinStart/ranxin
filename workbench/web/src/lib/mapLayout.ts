import type { InsightEdge, InsightNode } from "@shared/insights";
import { nodeLinkLeafGrid } from "@/components/ui/nodeLinkGeometry";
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
interface ServiceGroup {
  key: string;
  project: string;
  columns: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Scene {
  groups: ServiceGroup[];
  pages: number;
  tiles: Tile[];
  wires: Wire[];
  headings: { label: string; x: number }[];
  width: number;
  height: number;
}
function arrange(
  columns: Tile[][],
  labels: string[],
  edges: InsightEdge[],
  groupServices = false,
): Scene {
  const active = columns
    .map((col, i) => ({ col, label: labels[i] ?? "" }))
    .filter((c) => c.col.length);
  const groupKey = (tile: Tile, label: string) => {
    if (groupServices)
      return tile.node.kind === "service" || tile.node.kind === "database"
        ? tile.node.project
        : undefined;
    if (label === "当前节点" || label === "节点目录" || tile.members.length > 1) return undefined;
    const relations = edges.flatMap((edge) =>
      edge.from === tile.node.id
        ? ["out:" + edge.to]
        : edge.to === tile.node.id
          ? ["in:" + edge.from]
          : [],
    );
    // 仅归组同一真实关系的末级同伴。
    if (
      !relations.length ||
      (relations.some((relation) => relation.startsWith("out:")) &&
        relations.some((relation) => relation.startsWith("in:")))
    )
      return undefined;
    return JSON.stringify([...new Set(relations)].sort());
  };
  const rows = active.map(({ col, label }) => {
    const blocks = new Map<string, Tile[]>();
    for (const tile of col) {
      const key = groupKey(tile, label) ?? "node:" + tile.node.id;
      const list = blocks.get(key) ?? [];
      list.push(tile);
      blocks.set(key, list);
    }
    return [...blocks].map(([key, tiles]) => ({
      key,
      tiles,
      grid:
        tiles.length > 1
          ? nodeLinkLeafGrid(
              tiles.map(() => tileH),
              tileW,
              14,
            )
          : undefined,
    }));
  });
  const heights = rows.map((blocks) =>
    blocks.reduce((sum, block) => sum + (block.grid?.height ?? tileH) + pitchY - tileH, 0),
  );
  const widths = rows.map((blocks) =>
    Math.max(tileW, ...blocks.map((block) => block.grid?.width ?? tileW)),
  );
  const h = Math.max(pitchY, ...heights);
  const xs = widths.map((_, i) =>
    widths.slice(0, i).reduce((sum, width) => sum + width + pitchX - tileW, 0),
  );
  const headings = active.map((a, i) => ({ label: a.label, x: xs[i]! }));
  const groups: ServiceGroup[] = [];
  const groupByTile = new Map<Tile, ServiceGroup>();
  const byId = new Map<string, Tile>();
  const tiles = rows.flatMap((blocks, i) => {
    const x = xs[i]!;
    let y = 34 + (h - (heights[i] ?? 0)) / 2;
    for (const block of blocks) {
      const grid = block.grid;
      const group = grid
        ? {
            key: i + ":" + block.key,
            project: groupServices ? block.tiles[0]!.node.project : "",
            x,
            y,
            width: grid.width,
            height: grid.height,
            columns: grid.columns,
          }
        : undefined;
      if (group) groups.push(group);
      block.tiles.forEach((t, j) => {
        t.x = x + (grid?.positions[j]?.x ?? 0);
        t.y = y + (grid?.positions[j]?.y ?? 0);
        if (group) groupByTile.set(t, group);
        for (const m of t.members) byId.set(m.id, t);
      });
      y += (grid?.height ?? tileH) + pitchY - tileH;
    }
    return blocks.flatMap((block) => block.tiles);
  });
  const wires: Wire[] = [];
  const keys = new Map<string, Wire>();
  for (const edge of edges) {
    const a = byId.get(edge.from),
      b = byId.get(edge.to);
    if (!a || !b || a === b) continue;
    const ag = groupByTile.get(a),
      bg = groupByTile.get(b);
    const A =
      ag && ag !== bg ? ag : { x: a.x, y: a.y, width: tileW, height: tileH, key: a.node.id };
    const B =
      bg && bg !== ag ? bg : { x: b.x, y: b.y, width: tileW, height: tileH, key: b.node.id };
    const key = JSON.stringify([A.key, B.key, edge.layer, edge.confidence]);
    const existing = keys.get(key);
    if (existing) {
      existing.members.push(edge);
      continue;
    }
    const right = B.x > A.x;
    const x = A.x + (right ? A.width : 0),
      y = A.y + A.height / 2;
    const X = B.x + (right ? 0 : B.width),
      Y = B.y + B.height / 2;
    const mid = (x + X) / 2;
    const d =
      A.x === B.x
        ? `M${A.x + A.width} ${y} C${A.x + A.width + 36} ${y} ${B.x + B.width + 36} ${Y} ${B.x + B.width} ${Y}`
        : Math.abs(x - X) <= pitchX
          ? `M${x} ${y} C${mid} ${y} ${mid} ${Y} ${X} ${Y}`
          : `M${x} ${y} H${x + (right ? 22 : -22)} V24 H${X + (right ? -22 : 22)} V${Y} H${X}`;
    const wire = { key, d, edge, members: [edge] };
    keys.set(key, wire);
    wires.push(wire);
  }
  return {
    pages: 1,
    groups,
    tiles,
    wires,
    headings,
    width: Math.max(0, ...widths.map((width, i) => xs[i]! + width)),
    height: h + 22,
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
    true,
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
