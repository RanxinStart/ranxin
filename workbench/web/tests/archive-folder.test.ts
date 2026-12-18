import { expect, test } from "bun:test";
import { archivedProjects, deletableSelection } from "../src/components/project/archiveFolder";
import type { ProjectSummary } from "../src/types/workbench";

function project(id: string, status: ProjectSummary["status"]): ProjectSummary {
  return {
    id,
    title: id,
    status,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    artifactCount: 0,
    savedCount: 0,
    pendingCount: 0,
    versionCount: 0,
    snapshotCount: 0,
    cover: null,
    versions: [],
    searchText: id,
  };
}

const projects = [
  project("a", "archived"),
  project("b", "draft"),
  project("c", "archived"),
  project("d", "selected"),
];

test("只把已归档项目作为可删除对象", () => {
  expect(archivedProjects(projects).map((p) => p.id)).toEqual(["a", "c"]);
});

test("过期或越界的选择不会扩大删除范围", () => {
  const selection = new Set(["a", "b", "c", "missing"]);
  expect(deletableSelection(projects, selection)).toEqual(["a", "c"]);
});

test("取消归档后的项目立即从删除范围移除", () => {
  const restored = projects.map((p) => (p.id === "a" ? project("a", "draft") : p));
  expect(deletableSelection(restored, new Set(["a", "c"]))).toEqual(["c"]);
});
