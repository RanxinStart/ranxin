export interface NodeLinkTreeNode<T> {
  key: string;
  children: readonly T[];
}

export interface NodeLinkRelation {
  from: string;
  to: string;
  label: string;
}

interface NodeLinkTreeSize<T> {
  nodeWidth: number;
  headHeight: number;
  groupLeaf?: (node: T) => boolean;
  expandedHeight?: (node: T) => number;
}

const columnGap = 77;
const verticalGap = 15;
const stagePadding = 26;

export interface NodeLinkTreeSelection {
  focused: string | null;
  open: ReadonlySet<string>;
}

export function nodeLinkBranchPath<T extends NodeLinkTreeNode<T>>(
  root: T,
  key: string,
): T[] | undefined {
  if (root.key === key) return [root];
  for (const child of root.children) {
    const path = nodeLinkBranchPath(child, key);
    if (path) return [root, ...path];
  }
  return undefined;
}

export function initialNodeLinkTree<T extends NodeLinkTreeNode<T>>(
  root: T,
  reveal: readonly string[] = [],
): NodeLinkTreeSelection {
  const open = new Set([root.key]);
  for (const key of reveal) {
    for (const node of nodeLinkBranchPath(root, key)?.slice(0, -1) ?? []) {
      open.add(node.key);
    }
  }
  return { focused: null, open };
}

export function focusNodeLinkTree<T extends NodeLinkTreeNode<T>>(
  state: NodeLinkTreeSelection,
  node: T,
): NodeLinkTreeSelection {
  if (state.focused === node.key) return state;
  return {
    focused: node.key,
    open: node.children.length ? new Set([...state.open, node.key]) : state.open,
  };
}

export function toggleNodeLinkTree<T extends NodeLinkTreeNode<T>>(
  state: NodeLinkTreeSelection,
  node: T,
): NodeLinkTreeSelection {
  if (!node.children.length) return state;
  const open = new Set(state.open);
  if (open.has(node.key)) open.delete(node.key);
  else open.add(node.key);
  return { focused: node.key, open };
}

export function locateNodeLinkTree<T extends NodeLinkTreeNode<T>>(
  state: NodeLinkTreeSelection,
  root: T,
  key: string,
): NodeLinkTreeSelection {
  const path = nodeLinkBranchPath(root, key);
  if (!path) return state;
  return {
    focused: key,
    open: new Set([
      ...state.open,
      ...path.filter((node) => node.children.length).map((node) => node.key),
    ]),
  };
}

export interface NodeLinkTreePosition<T> {
  node: T;
  x: number;
  y: number;
  height: number;
}

export interface NodeLinkLeafGroup<T> {
  parent: NodeLinkTreePosition<T>;
  members: NodeLinkTreePosition<T>[];
  columns: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

const groupPadding = 12;
const cellGap = 10;
const leafColumns = (count: number) => (count < 4 ? 1 : Math.ceil(Math.sqrt(count)));

export function layoutNodeLinkTree<T extends NodeLinkTreeNode<T>>(
  root: T,
  state: NodeLinkTreeSelection,
  relations: readonly NodeLinkRelation[],
  { nodeWidth, headHeight, groupLeaf, expandedHeight }: NodeLinkTreeSize<T>,
) {
  const cellPitch = nodeWidth + cellGap;
  const isGrouped = (node: T) => !node.children.length && Boolean(groupLeaf?.(node));
  const nodes: NodeLinkTreePosition<T>[] = [];
  const byKey = new Map<string, NodeLinkTreePosition<T>>();
  const ownership: { from: NodeLinkTreePosition<T>; to: NodeLinkTreePosition<T> }[] = [];
  const leafGroups: NodeLinkLeafGroup<T>[] = [];
  // 同一深度的分组末级节点与普通节点共用列，预留最宽分组的空间。
  const widths: number[] = [];
  function collect(node: T, depth: number) {
    widths[depth] = Math.max(widths[depth] ?? 0, nodeWidth);
    if (!state.open.has(node.key)) return;
    const leaves = node.children.filter(isGrouped);
    const columns = leafColumns(leaves.length);
    if (leaves.length)
      widths[depth + 1] = Math.max(
        widths[depth + 1] ?? 0,
        groupPadding * 2 + columns * nodeWidth + (columns - 1) * cellGap,
      );
    for (const child of node.children) if (!isGrouped(child)) collect(child, depth + 1);
  }
  collect(root, 0);
  const xs = widths.map(
    (_, depth) =>
      stagePadding + widths.slice(0, depth).reduce((sum, width) => sum + width + columnGap, 0),
  );
  function columnX(depth: number) {
    const x = xs[depth];
    if (x === undefined) throw new Error("节点图缺少预排版的列");
    return x;
  }
  type Unit =
    { type: "node"; pos: NodeLinkTreePosition<T> } | { type: "group"; group: NodeLinkLeafGroup<T> };
  const columnRows = new Map<number, Unit[]>();
  function addUnit(depth: number, unit: Unit) {
    const rows = columnRows.get(depth) ?? [];
    rows.push(unit);
    columnRows.set(depth, rows);
  }
  function addNode(node: T, x: number, y: number) {
    const pos = { node, x, y, height: headHeight };
    nodes.push(pos);
    byKey.set(node.key, pos);
    return pos;
  }

  // 先排等高标题与紧凑分组，保持各分支起点稳定。
  function walk(node: T, depth: number, y: number, parent?: NodeLinkTreePosition<T>): number {
    const pos = addNode(node, columnX(depth), y);
    addUnit(depth, { type: "node", pos });
    if (parent) ownership.push({ from: parent, to: pos });
    if (!state.open.has(node.key) || !node.children.length) return y + headHeight + verticalGap;
    let nextRow = y;
    const leaves = node.children.filter(isGrouped);
    for (const child of node.children)
      if (!isGrouped(child)) nextRow = walk(child, depth + 1, nextRow, pos);
    if (leaves.length) {
      const columns = leafColumns(leaves.length);
      const group: NodeLinkLeafGroup<T> = {
        parent: pos,
        members: [],
        columns,
        x: columnX(depth + 1),
        y: nextRow,
        width: groupPadding * 2 + columns * nodeWidth + (columns - 1) * cellGap,
        height:
          groupPadding * 2 + Math.ceil(leaves.length / columns) * (headHeight + cellGap) - cellGap,
      };
      group.members = leaves.map((leaf, index) =>
        addNode(
          leaf,
          group.x + groupPadding + (index % columns) * cellPitch,
          group.y + groupPadding + Math.floor(index / columns) * (headHeight + cellGap),
        ),
      );
      leafGroups.push(group);
      addUnit(depth + 1, { type: "group", group });
      nextRow += group.height + verticalGap;
    }
    return nextRow;
  }

  walk(root, 0, stagePadding);
  const selected = byKey.get(state.focused ?? "");
  if (selected && expandedHeight) {
    selected.height = Math.max(headHeight, expandedHeight(selected.node));
    // 详情只增加所在行高度，并让同列后续节点和分组下移；不改变选中节点起点。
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
          for (let index = 0; index < group.members.length; index += group.columns) {
            const row = group.members.slice(index, index + group.columns);
            for (const leaf of row) leaf.y = rowY;
            rowY += Math.max(...row.map((leaf) => leaf.height)) + cellGap;
          }
          group.height = rowY - cellGap + groupPadding - group.y;
          lowerEdge = group.y + group.height;
        }
      }
    }
  }

  const width =
    Math.max(
      ...nodes.map((p) => p.x + nodeWidth),
      ...leafGroups.map((group) => group.x + group.width),
    ) + stagePadding;
  const height =
    Math.max(
      ...nodes.map((p) => p.y + p.height),
      ...leafGroups.map((group) => group.y + group.height),
    ) + stagePadding;
  const semantic = relations.flatMap((relation) => {
    const from = byKey.get(relation.from);
    const to = byKey.get(relation.to);
    return from && to ? [{ from, to, label: relation.label }] : [];
  });
  return { nodes, byKey, leafGroups, ownership, semantic, width, height };
}
export function expandNodeLinkTree<T extends NodeLinkTreeNode<T>>(
  root: T,
  state: NodeLinkTreeSelection,
): NodeLinkTreeSelection {
  const open = new Set<string>();
  function walk(node: T) {
    if (node.children.length) {
      open.add(node.key);
      for (const child of node.children) walk(child);
    }
  }
  walk(root);
  return { ...state, open };
}
