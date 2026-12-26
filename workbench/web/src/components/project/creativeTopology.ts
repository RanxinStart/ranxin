import type { StudioNode, StudioRelation } from "./creativeProjectModel";

export const studioNodeWidth = 252;
export const studioHeadHeight = 58;
const columnGap = 77;
const verticalGap = 15;
const stagePadding = 26;

export interface TopologySelection {
  focused: string | null;
  open: ReadonlySet<string>;
}

export function branchPath(root: StudioNode, key: string): StudioNode[] | undefined {
  if (root.key === key) return [root];
  for (const child of root.children) {
    const path = branchPath(child, key);
    if (path) return [root, ...path];
  }
  return undefined;
}

export function initialTopology(
  root: StudioNode,
  highlights: readonly string[],
): TopologySelection {
  const open = new Set([root.key]);
  for (const key of highlights.slice(0, 3)) {
    for (const node of branchPath(root, key)?.slice(0, -1) ?? []) {
      open.add(node.key);
    }
  }
  return { focused: null, open };
}

export function focusTopology(state: TopologySelection, node: StudioNode): TopologySelection {
  if (state.focused === node.key) return state;
  return {
    focused: node.key,
    open: node.children.length ? new Set([...state.open, node.key]) : state.open,
  };
}

export function toggleTopology(state: TopologySelection, node: StudioNode): TopologySelection {
  if (!node.children.length) return state;
  const open = new Set(state.open);
  if (open.has(node.key)) open.delete(node.key);
  else open.add(node.key);
  return { focused: node.key, open };
}

export function locateTopology(
  state: TopologySelection,
  root: StudioNode,
  key: string,
): TopologySelection {
  const path = branchPath(root, key);
  if (!path) return state;
  return {
    focused: key,
    open: new Set([
      ...state.open,
      ...path.filter((node) => node.children.length).map((node) => node.key),
    ]),
  };
}

export interface StudioNodePosition {
  node: StudioNode;
  x: number;
  y: number;
  height: number;
}

export interface StudioFileGroup {
  parent: StudioNodePosition;
  files: StudioNodePosition[];
  columns: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

const groupPadding = 12;
const cellGap = 10;
const cellPitch = studioNodeWidth + cellGap;
const isFile = (node: StudioNode) => node.kind === "resource" && node.children.length === 0;
const fileColumns = (count: number) => (count < 4 ? 1 : Math.ceil(Math.sqrt(count)));

export function layoutTopology(
  root: StudioNode,
  state: TopologySelection,
  relations: readonly StudioRelation[],
) {
  const nodes: StudioNodePosition[] = [];
  const byKey = new Map<string, StudioNodePosition>();
  const ownership: { from: StudioNodePosition; to: StudioNodePosition }[] = [];
  const fileGroups: StudioFileGroup[] = [];
  // 同一深度的资源框与普通节点共用列，给下一层预留最宽资源框的空间。
  const widths: number[] = [];
  function collect(node: StudioNode, depth: number) {
    widths[depth] = Math.max(widths[depth] ?? 0, studioNodeWidth);
    if (!state.open.has(node.key)) return;
    const files = node.children.filter(isFile);
    const columns = fileColumns(files.length);
    if (files.length)
      widths[depth + 1] = Math.max(
        widths[depth + 1] ?? 0,
        groupPadding * 2 + columns * studioNodeWidth + (columns - 1) * cellGap,
      );
    for (const child of node.children) if (!isFile(child)) collect(child, depth + 1);
  }
  collect(root, 0);
  const xs = widths.map(
    (_, depth) =>
      stagePadding + widths.slice(0, depth).reduce((sum, width) => sum + width + columnGap, 0),
  );
  type Unit = { type: "node"; pos: StudioNodePosition } | { type: "files"; group: StudioFileGroup };
  const columnRows = new Map<number, Unit[]>();
  function addUnit(depth: number, unit: Unit) {
    const rows = columnRows.get(depth) ?? [];
    rows.push(unit);
    columnRows.set(depth, rows);
  }
  function addNode(node: StudioNode, x: number, y: number) {
    const pos = { node, x, y, height: studioHeadHeight };
    nodes.push(pos);
    byKey.set(node.key, pos);
    return pos;
  }

  // 先排等高标题与紧凑文件框，保持各分支起点稳定。
  function walk(node: StudioNode, depth: number, y: number, parent?: StudioNodePosition): number {
    const pos = addNode(node, xs[depth]!, y);
    addUnit(depth, { type: "node", pos });
    if (parent) ownership.push({ from: parent, to: pos });
    if (!state.open.has(node.key) || !node.children.length)
      return y + studioHeadHeight + verticalGap;
    let nextRow = y;
    const files = node.children.filter(isFile);
    for (const child of node.children)
      if (!isFile(child)) nextRow = walk(child, depth + 1, nextRow, pos);
    if (files.length) {
      const columns = fileColumns(files.length);
      const group: StudioFileGroup = {
        parent: pos,
        files: [],
        columns,
        x: xs[depth + 1]!,
        y: nextRow,
        width: groupPadding * 2 + columns * studioNodeWidth + (columns - 1) * cellGap,
        height:
          groupPadding * 2 +
          Math.ceil(files.length / columns) * (studioHeadHeight + cellGap) -
          cellGap,
      };
      group.files = files.map((file, index) =>
        addNode(
          file,
          group.x + groupPadding + (index % columns) * cellPitch,
          group.y + groupPadding + Math.floor(index / columns) * (studioHeadHeight + cellGap),
        ),
      );
      fileGroups.push(group);
      addUnit(depth + 1, { type: "files", group });
      nextRow += group.height + verticalGap;
    }
    return nextRow;
  }

  walk(root, 0, stagePadding);
  const selected = byKey.get(state.focused ?? "");
  if (selected) {
    selected.height = selected.node.asset ? 223 : 133;
    // 详情只增加所在行高度，并让同列后续节点/文件框下移；不改变选中节点起点。
    for (const rows of columnRows.values()) {
      let lowerEdge = -Infinity;
      for (const unit of rows) {
        if (unit.type === "node") {
          const pos = unit.pos;
          pos.y = Math.max(pos.y, lowerEdge + verticalGap);
          lowerEdge = pos.y + pos.height;
        } else {
          const group = unit.group;
          group.y = Math.max(group.y, lowerEdge + verticalGap);
          let rowY = group.y + groupPadding;
          for (let index = 0; index < group.files.length; index += group.columns) {
            const row = group.files.slice(index, index + group.columns);
            for (const file of row) file.y = rowY;
            rowY += Math.max(...row.map((file) => file.height)) + cellGap;
          }
          group.height = rowY - cellGap + groupPadding - group.y;
          lowerEdge = group.y + group.height;
        }
      }
    }
  }

  const width =
    Math.max(
      ...nodes.map((p) => p.x + studioNodeWidth),
      ...fileGroups.map((group) => group.x + group.width),
    ) + stagePadding;
  const height =
    Math.max(
      ...nodes.map((p) => p.y + p.height),
      ...fileGroups.map((group) => group.y + group.height),
    ) + stagePadding;
  const semantic = relations.flatMap((relation) => {
    const from = byKey.get(relation.from);
    const to = byKey.get(relation.to);
    return from && to ? [{ from, to, label: relation.label }] : [];
  });
  return { nodes, byKey, fileGroups, ownership, semantic, width, height };
}
export function expandTopology(root: StudioNode, state: TopologySelection): TopologySelection {
  const open = new Set<string>();
  function walk(node: StudioNode) {
    if (node.children.length) {
      open.add(node.key);
      for (const child of node.children) walk(child);
    }
  }
  walk(root);
  return { ...state, open };
}
