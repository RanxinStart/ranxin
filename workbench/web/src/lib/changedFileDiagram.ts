import { fileTreeRows } from "./fileTree";

export const nodeWidth = 208;
export const nodeHeight = 66;
const offset = 24;
const step = 264;
const lane = 90;
interface Node {
  id: string;
  path: string;
  label: string;
  folder: boolean;
  depth: number;
  count: number;
  x: number;
  y: number;
}

export function changedFileDiagram(
  paths: readonly string[],
  opened: ReadonlySet<string>,
  expand: boolean,
) {
  const root: Node = {
    id: "root",
    path: "",
    folder: true,
    depth: 0,
    label: "变更文件",
    count: paths.length,
    x: offset,
    y: 0,
  };
  const nodes = [root];
  const folders = new Map<string, Node>([["", root]]);
  const edges: { from: Node; to: Node }[] = [];
  const children = new Map<Node, Node[]>();
  const counts = new Map<string, number>();
  for (const path of paths) {
    const parts = path.split("/");
    let dir = "";
    for (const part of parts.slice(0, -1)) {
      dir = dir ? `${dir}/${part}` : part;
      counts.set(dir, (counts.get(dir) ?? 0) + 1);
    }
  }
  for (const row of fileTreeRows(paths, opened, expand)) {
    const node: Node = {
      ...row,
      id: `${row.folder ? "dir" : "file"}:${row.path}`,
      depth: row.depth + 1,
      count: row.folder ? (counts.get(row.path) ?? 0) : 1,
      x: offset + (row.depth + 1) * step,
      y: 0,
    };
    const parent = folders.get(row.path.slice(0, Math.max(0, row.path.lastIndexOf("/")))) ?? root;
    nodes.push(node);
    if (node.folder) folders.set(node.path, node);
    const branch = children.get(parent) ?? [];
    branch.push(node);
    children.set(parent, branch);
    edges.push({ from: parent, to: node });
  }
  let cursor = offset;
  for (const node of [...nodes].reverse()) {
    const branch = children.get(node);
    // 倒序计算子树，再翻回正常阅读方向。相同深度的节点不重叠。
    if (branch?.length) node.y = ((branch[0]?.y ?? 0) + (branch.at(-1)?.y ?? 0)) / 2;
    else {
      node.y = cursor;
      cursor += lane;
    }
  }
  for (const node of nodes) node.y = cursor - lane + offset - node.y;
  for (const [parent, branch] of children) {
    const first = branch[0];
    if (first) parent.y = Math.min(parent.y, first.y + lane * 2);
  }
  return {
    nodes,
    edges,
    width: nodes.reduce((max, item) => Math.max(max, item.x + nodeWidth + offset), 0),
    height: Math.max(nodeHeight + 2 * offset, cursor - lane + nodeHeight + offset),
  };
}
