import { initialNodeLinkTree, layoutNodeLinkTree } from "@/components/ui/nodeLinkTree";
import { fileTreeRows } from "./fileTree";

export const nodeWidth = 208;
export const nodeHeight = 66;
interface Node {
  id: string;
  key: string;
  children: Node[];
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
    key: "root",
    children: [],
    path: "",
    folder: true,
    depth: 0,
    label: "变更文件",
    count: paths.length,
    x: 0,
    y: 0,
  };
  const nodes = [root];
  const folders = new Map<string, Node>([["", root]]);
  const edges: { from: Node; to: Node }[] = [];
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
      key: (row.folder ? "dir:" : "file:") + row.path,
      children: [],
      depth: row.depth + 1,
      count: row.folder ? (counts.get(row.path) ?? 0) : 1,
      x: 0,
      y: 0,
    };
    const parent = folders.get(row.path.slice(0, Math.max(0, row.path.lastIndexOf("/")))) ?? root;
    nodes.push(node);
    if (node.folder) folders.set(node.path, node);
    parent.children.push(node);
    edges.push({ from: parent, to: node });
  }
  const state = initialNodeLinkTree(
    root,
    nodes.map((node) => node.key),
  );
  const scene = layoutNodeLinkTree(root, state, [], {
    nodeWidth,
    headHeight: nodeHeight,
    groupLeaf: (node) => !node.folder,
  });
  for (const position of scene.nodes) {
    position.node.x = position.x;
    position.node.y = position.y;
  }
  return { nodes, edges, groups: scene.leafGroups, width: scene.width, height: scene.height };
}
