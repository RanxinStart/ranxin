import { expect, test } from "bun:test";
import { reverseUsage, usageScene } from "../src/lib/componentUsage";

const index = {
  files: ["root", "a", "b", "views/MapView.vue", "orphan"],
  edges: [
    { from: "a", to: "root" },
    { from: "b", to: "root" },
    { from: "views/MapView.vue", to: "a" },
    { from: "views/MapView.vue", to: "b" },
    { from: "root", to: "views/MapView.vue" },
  ],
  unresolvedDynamicImports: 0,
};
test("反引用去重、保留真实路径、循环不无限展开", () => {
  const result = reverseUsage(index, "root");
  expect(result.direct).toEqual(["a", "b"]);
  expect(result.count).toBe(3);
  expect(result.views).toEqual(["views/MapView.vue"]);
  expect(result.distances.get("views/MapView.vue")).toBe(2);
  expect(result.distances.has("orphan")).toBe(false);
});
test("深度限制与聚焦保持节点起点，保留多重引用", () => {
  const initial = usageScene(index, "root", 1, "");
  expect(initial.hidden).toBe(1);
  expect(initial.nodes).toHaveLength(3);
  const full = usageScene(index, "root", 2, "a");
  expect(full.edges).toHaveLength(5);
  expect(full.positions.get("a")?.y).toBe(initial.positions.get("a")?.y);
  expect(full.positions.get("a")?.height).toBeGreaterThan(initial.positions.get("a")?.height ?? 0);
});
test("无引用组件正常显示根节点", () => {
  expect(usageScene(index, "orphan", 3, "").nodes).toHaveLength(1);
});

test("从组件追踪到真实路由入口，不穿透汇总路由错误推断其他应用", () => {
  const traced = reverseUsage(
    {
      ...index,
      routes: [{ path: "/map", file: "views/MapView.vue" }],
      edges: [
        ...index.edges,
        { from: "router.ts", to: "views/MapView.vue" },
        { from: "views/OtherView.vue", to: "router.ts" },
      ],
    },
    "root",
  );
  expect(traced.views).toEqual(["views/MapView.vue"]);
  expect(traced.distances.has("router.ts")).toBe(false);
  expect(traced.distances.has("views/OtherView.vue")).toBe(false);
});

test("同一来源的四个真实末级反引用节点用二列组，不改变引用边", () => {
  const graph = usageScene(
    {
      files: ["root", "a", "b", "c", "d"],
      edges: ["a", "b", "c", "d"].map((from) => ({ from, to: "root" })),
      unresolvedDynamicImports: 0,
    },
    "root",
    1,
    "b",
  );
  expect(graph.groups[0]?.columns).toBe(2);
  expect(graph.nodes).toHaveLength(5);
  expect(graph.edges).toHaveLength(4);
  expect(graph.wires).toHaveLength(1);
  expect(new Set(graph.wires[0]?.members)).toEqual(new Set(["root", "a", "b", "c", "d"]));
});
