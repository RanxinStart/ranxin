import { expect, test } from "bun:test";
import { orderStudioProjects } from "../src/components/project/studioSort";

const older = { id: "older", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-16T16:30:00Z" };
const newer = {
  id: "newer",
  createdAt: "2026-12-15T00:00:00Z",
  updatedAt: "2026-12-17T00:00:00+08:00",
};

test("创作空间默认按修改时间，可独立按创建时间排序；不改变源列表", () => {
  const rows = Object.freeze([newer, older]);
  expect(orderStudioProjects(rows)).toEqual([older, newer]);
  expect(orderStudioProjects(rows, "createdAt")).toEqual([newer, older]);
  expect(rows).toEqual([newer, older]);
});

test("按所选字段将无效时间排后，同一时刻和缺失项均按 ID 稳定排序", () => {
  const rows = [
    { ...older, id: "z", updatedAt: "" },
    older,
    { ...newer, id: "b", updatedAt: "2026-12-17T00:30:00+08:00" },
    { ...newer, id: "c", updatedAt: "unknown" },
  ];
  expect(orderStudioProjects(rows).map((p) => p.id)).toEqual(["b", "older", "c", "z"]);
  expect(orderStudioProjects([...rows].reverse(), "createdAt").map((p) => p.id)).toEqual([
    "b",
    "c",
    "older",
    "z",
  ]);
  expect(orderStudioProjects([])).toEqual([]);
});
