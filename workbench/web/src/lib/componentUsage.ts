import { nodeLinkCurve, nodeLinkLeafGrid } from "@/components/ui/nodeLinkGeometry";

export type UsageEdge = { from: string; to: string };
export type UsageIndex = {
  files: string[];
  edges: UsageEdge[];
  unresolvedDynamicImports: number;
  routes?: { path: string; file: string }[];
};
export const componentName = (path: string) =>
  path
    .split("/")
    .at(-1)
    ?.replace(/\.vue$/, "") ?? path;
export const isEntryView = (path: string) => path.startsWith("views/") && path.endsWith(".vue");

export function reverseUsage(index: UsageIndex, root: string) {
  const reverse = new Map<string, Set<string>>();
  for (const { from, to } of index.edges) {
    const refs = reverse.get(to) ?? new Set<string>();
    refs.add(from);
    reverse.set(to, refs);
  }
  const distances = new Map<string, number>([[root, 0]]);
  const queue = [root];
  const entryViews = new Set(index.routes?.map((route) => route.file));
  for (let i = 0; i < queue.length; i++) {
    const path = queue[i];
    if (!path) continue;
    const distance = distances.get(path);
    if (distance === undefined || (path !== root && entryViews.has(path))) continue;
    for (const next of [...(reverse.get(path) ?? [])].sort()) {
      if (distances.has(next) || (index.routes && next === "router.ts")) continue;
      distances.set(next, distance + 1);
      queue.push(next);
    }
  }
  return {
    distances,
    direct: [...(reverse.get(root) ?? [])].filter((path) => distances.get(path) === 1).sort(),
    views: queue.filter(
      (path) => path !== root && (index.routes ? entryViews.has(path) : isEntryView(path)),
    ),
    count: distances.size - 1,
  };
}
export const usageNodeWidth = 250;
export const usageHeaderHeight = 60;
export type UsageNode = { path: string; x: number; y: number; height: number; depth: number };
export function usageScene(index: UsageIndex, root: string, depth: number, focused: string) {
  const trace = reverseUsage(index, root);
  const nodes: UsageNode[] = [];
  const positions = new Map<string, UsageNode>();
  const groups: {
    key: string;
    x: number;
    y: number;
    width: number;
    height: number;
    columns: number;
    members: string[];
  }[] = [];
  const levels = new Map<number, string[]>();
  const sorted = [...trace.distances]
    .filter(([, d]) => d <= depth)
    .sort(([a, da], [b, db]) => da - db || a.localeCompare(b));
  for (const [path, level] of sorted) {
    const list = levels.get(level) ?? [];
    list.push(path);
    levels.set(level, list);
  }
  const keyFor = (path: string, level: number) => {
    if (
      !level ||
      index.edges.some((e) => e.to === path && (trace.distances.get(e.from) ?? -1) > level)
    )
      return path;
    const parents = index.edges
      .filter((e) => e.from === path && trace.distances.get(e.to) === level - 1)
      .map((e) => e.to)
      .sort();
    return parents.length ? JSON.stringify(parents) : path;
  };
  let x = 30;
  for (const [level, paths] of levels) {
    const blocks = new Map<string, string[]>();
    for (const path of paths) {
      const key = keyFor(path, level);
      const list = blocks.get(key) ?? [];
      list.push(path);
      blocks.set(key, list);
    }
    let y = 36;
    let width = usageNodeWidth;
    for (const [key, block] of blocks) {
      const heights = block.map((path) => (path === focused ? 108 : usageHeaderHeight));
      const grid = block.length > 1 ? nodeLinkLeafGrid(heights, usageNodeWidth) : undefined;
      if (grid)
        groups.push({
          key,
          x,
          y,
          width: grid.width,
          height: grid.height,
          columns: grid.columns,
          members: block,
        });
      block.forEach((path, i) => {
        const node = {
          path,
          depth: level,
          x: x + (grid?.positions[i]?.x ?? 0),
          y: y + (grid?.positions[i]?.y ?? 0),
          height: heights[i]!,
        };
        nodes.push(node);
        positions.set(path, node);
      });
      width = Math.max(width, grid?.width ?? usageNodeWidth);
      y += (grid?.height ?? heights[0]!) + 14;
    }
    x += width + 72;
  }
  const edges = index.edges.flatMap(({ from, to }) => {
    const source = positions.get(to),
      target = positions.get(from);
    return source && target && source.path !== target.path ? [{ source, target }] : [];
  });
  const groupByPath = new Map(
    groups.flatMap((group) => group.members.map((path) => [path, group] as const)),
  );
  const wires = new Map<
    string,
    { key: string; path: string; members: string[]; backward: boolean }
  >();
  for (const { source, target } of edges) {
    const fromGroup = groupByPath.get(source.path),
      toGroup = groupByPath.get(target.path);
    const a =
      fromGroup && fromGroup !== toGroup
        ? fromGroup
        : {
            key: source.path,
            x: source.x,
            y: source.y,
            width: usageNodeWidth,
            height: usageHeaderHeight,
          };
    const b =
      toGroup && toGroup !== fromGroup
        ? toGroup
        : {
            key: target.path,
            x: target.x,
            y: target.y,
            width: usageNodeWidth,
            height: usageHeaderHeight,
          };
    const backward = target.depth <= source.depth;
    const key = JSON.stringify([a.key, b.key, backward]);
    const existing = wires.get(key);
    if (existing) {
      existing.members.push(source.path, target.path);
      continue;
    }
    const right = b.x > a.x;
    const path =
      !fromGroup && !toGroup
        ? usageWire(source, target)
        : nodeLinkCurve(
            { x: a.x + (right ? a.width : 0), y: a.y + a.height / 2 },
            { x: b.x + (right ? 0 : b.width), y: b.y + b.height / 2 },
          );
    wires.set(key, { key, path, members: [source.path, target.path], backward });
  }
  return {
    nodes,
    groups,
    edges,
    wires: [...wires.values()],
    positions,
    width: Math.max(
      320,
      ...nodes.map((n) => n.x + usageNodeWidth + 30),
      ...groups.map((g) => g.x + g.width + 30),
    ),
    height: Math.max(
      150,
      ...nodes.map((n) => n.y + n.height + 24),
      ...groups.map((g) => g.y + g.height + 24),
    ),
    hidden: trace.count + 1 - nodes.length,
  };
}
export function usageWire(source: UsageNode, target: UsageNode) {
  const y1 = source.y + usageHeaderHeight / 2,
    y2 = target.y + usageHeaderHeight / 2;
  if (source.x === target.x) {
    const x = source.x + usageNodeWidth;
    return `M ${x} ${y1} C ${x + 35} ${y1} ${x + 35} ${y2} ${x} ${y2}`;
  }
  const right = target.x > source.x;
  const x1 = source.x + (right ? usageNodeWidth : 0),
    x2 = target.x + (right ? 0 : usageNodeWidth);
  return nodeLinkCurve({ x: x1, y: y1 }, { x: x2, y: y2 });
}
