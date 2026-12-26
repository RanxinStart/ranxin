import type { Registry } from "@shared/registry";
import type { MapNode } from "@/types/map";

// 旧地址保留只读兼容，不再产生独立项目管理窗口。
export function canonicalProjectPath(path: string): string {
  const url = new URL(path, "http://127.0.0.1");
  if (url.pathname !== "/registry") return path;
  const dependencies = url.searchParams.get("dependencies") === "1";
  url.searchParams.delete("dependencies");
  url.pathname = dependencies ? "/map" : "/overview";
  if (dependencies) {
    url.searchParams.set("view", "dependencies");
    url.searchParams.delete("filter");
  }
  return url.pathname + url.search + url.hash;
}
export function canonicalProjectApp(path: string): string {
  return canonicalProjectPath(path).split(/[?#]/, 1)[0] ?? path;
}

function blankNode(dir: string): MapNode {
  return {
    dir,
    name: dir,
    state: "discovered",
    category: "未登记",
    priority: 0,
    stack: [],
    changes: 0,
    files: [],
    containers: [],
    routes: [],
  };
}

// 目录单一来源：登记详情为权威，地图只补充技术栈、变更等观测信息。
export function combinedDirectory(nodes: readonly MapNode[], registry?: Registry): MapNode[] {
  const result = new Map(nodes.map((n) => [n.dir, n]));
  for (const e of registry?.entries ?? []) {
    result.set(e.dir, {
      ...(result.get(e.dir) ?? blankNode(e.dir)),
      dir: e.dir,
      name: e.name,
      category: e.category,
      state: e.state,
      priority: e.priority,
      metadata: {
        description: e.description,
        domain: e.domain,
        deployable: e.deployable,
        todos: e.todos,
      },
    });
  }
  for (const dir of registry?.candidates ?? []) {
    const observed = result.get(dir);
    result.set(dir, observed ? { ...observed, state: "discovered" } : blankNode(dir));
  }
  return [...result.values()];
}
export const projectFilters: Record<string, string> = {
  todos: "有待办",
  active: "维护中",
  paused: "已暂停",
  archived: "已归档",
  discovered: "未登记",
};
