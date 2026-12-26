import { expect, test } from "bun:test";
import { nodeLinkCurve, nodeLinkLeafGrid } from "../src/components/ui/nodeLinkGeometry";
import {
  focusNodeLinkTree,
  initialNodeLinkTree,
  layoutNodeLinkTree,
  locateNodeLinkTree,
  type NodeLinkTreeNode,
  toggleNodeLinkTree,
} from "../src/components/ui/nodeLinkTree";

interface Node extends NodeLinkTreeNode<Node> {
  key: string;
  groupable?: boolean;
}

const options = {
  nodeWidth: 200,
  headHeight: 56,
  groupLeaf: (node: Node) => Boolean(node.groupable),
  expandedHeight: () => 118,
};
const primary: Node = { key: "file:0", children: [], groupable: true };
const files: Node[] = [
  primary,
  ...Array.from({ length: 3 }, (_, i) => ({
    key: `file:${i + 1}`,
    children: [],
    groupable: true,
  })),
];
const folder: Node = { key: "folder", children: files };
const reference: Node = { key: "ref", children: [] };
const root: Node = { key: "root", children: [folder, reference] };

test("通用节点树只在聚焦时展开，换焦点保留已展开分组，手动收起后可再次定位", () => {
  const initial = initialNodeLinkTree(root);
  const focused = focusNodeLinkTree(initial, folder);
  expect(focused.open.has(folder.key)).toBe(true);
  const switched = focusNodeLinkTree(focused, reference);
  expect(switched.open.has(folder.key)).toBe(true);
  const closed = toggleNodeLinkTree(switched, folder);
  expect(closed.open.has(folder.key)).toBe(false);
  expect(focusNodeLinkTree(closed, folder)).toBe(closed);
  const located = locateNodeLinkTree(closed, root, primary.key);
  expect(located.focused).toBe(primary.key);
  expect(located.open.has(folder.key)).toBe(true);
  expect(locateNodeLinkTree(located, root, "不存在")).toBe(located);
});

test("通用树的正方形叶节点分组和详情布局保留选中节点锚点", () => {
  const active = primary;
  const initial = initialNodeLinkTree(root, [active.key]);
  const relations = [{ from: active.key, to: reference.key, label: "引用" }];
  const compact = layoutNodeLinkTree(root, initial, relations, options);
  const expanded = layoutNodeLinkTree(root, focusNodeLinkTree(initial, active), relations, options);
  expect(expanded.leafGroups[0]?.columns).toBe(2);
  expect(expanded.leafGroups[0]?.members).toHaveLength(4);
  expect(expanded.semantic[0]?.label).toBe("引用");
  expect(expanded.byKey.get(active.key)?.x).toBe(compact.byKey.get(active.key)?.x);
  expect(expanded.byKey.get(active.key)?.y).toBe(compact.byKey.get(active.key)?.y);
  expect(expanded.byKey.get(active.key)?.height).toBe(118);
  const normalGroup = compact.leafGroups[0];
  if (!normalGroup) throw new Error("未找到折叠状态的分组");
  expect(expanded.leafGroups[0]?.height).toBeGreaterThan(normalGroup.height);
});

test("通用连线保留准确端点并适配相反方向", () => {
  expect(nodeLinkCurve({ x: 100, y: 40 }, { x: 20, y: 5 })).toBe("M 100 40 C 60 40 60 5 20 5");
  expect(nodeLinkCurve({ x: 10, y: 1 }, { x: 60, y: 28 }, 12)).toBe("M 10 1 C 22 1 48 28 60 28");
});

test("统一叶节点网格在两三个项目时纵排，四项起近方形，详情不重叠", () => {
  for (const count of [2, 3, 4, 5, 9]) {
    const grid = nodeLinkLeafGrid(
      Array.from({ length: count }, (_, i) => (i === 0 ? 120 : 58)),
      200,
    );
    expect(grid.columns).toBe(count < 4 ? 1 : Math.ceil(Math.sqrt(count)));
    expect(grid.positions).toHaveLength(count);
    if (grid.positions[grid.columns])
      expect(grid.positions[grid.columns]!.y).toBeGreaterThan(grid.positions[0]!.y + 120);
  }
});

test("单个叶节点不生成多余外框，保持独立归属线", () => {
  const solo: Node = { key: "solo", children: [primary] };
  const scene = layoutNodeLinkTree(solo, initialNodeLinkTree(solo), [], options);
  expect(scene.leafGroups).toHaveLength(0);
  expect(scene.ownership).toHaveLength(1);
});
