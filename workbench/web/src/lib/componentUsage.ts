import { nodeLinkCurve } from "@/components/ui/nodeLinkGeometry";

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
  const rows = new Map<number, number>();
  const sorted = [...trace.distances]
    .filter(([, d]) => d <= depth)
    .sort(([a, da], [b, db]) => da - db || a.localeCompare(b));
  for (const [path, level] of sorted) {
    const y = rows.get(level) ?? 36;
    const height = path === focused ? 108 : usageHeaderHeight;
    const node = { path, depth: level, x: 30 + level * 322, y, height };
    nodes.push(node);
    positions.set(path, node);
    rows.set(level, y + height + 14);
  }
  const edges = index.edges.flatMap(({ from, to }) => {
    const source = positions.get(to),
      target = positions.get(from);
    return source && target && source.path !== target.path ? [{ source, target }] : [];
  });
  return {
    nodes,
    edges,
    positions,
    width: Math.max(320, ...nodes.map((n) => n.x + usageNodeWidth + 30)),
    height: Math.max(150, ...nodes.map((n) => n.y + n.height + 24)),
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
