import type { Confidence, InsightEdge, InsightNode, Insights, Layer } from "@shared/insights";
import type { ProjectMap } from "@/types/map";
import { canonicalPath, legacyPath } from "../../../../scripts/layout.mjs";

export const kindNames: Record<InsightNode["kind"], string> = {
  host: "主机",
  gateway: "网关",
  entry: "项目入口",
  service: "服务",
  database: "数据库",
  network: "网络",
  file: "模块",
  page: "页面",
  api: "接口",
  mcp: "MCP 工具",
  table: "数据表",
  migration: "迁移",
  handler: "处理器",
};
export function nodeKind(node: InsightNode) {
  return node.id.startsWith("function:") ? "函数" : kindNames[node.kind];
}
export const confidenceNames: Record<Confidence, string> = {
  declared: "明确",
  inferred: "推断",
  unknown: "无法判断",
};
export const layerNames: Record<Layer, string> = {
  route: "请求路由",
  api: "API",
  auth: "统一认证",
  database: "数据库",
  mcp: "MCP",
  network: "容器网络",
  import: "模块依赖",
  call: "调用链",
  "foreign-key": "表关系",
  page: "页面路由",
};
export type Lens = Layer | "rust" | "ui" | "migration";
export function projectRule(path: string) {
  const dir = legacyPath(path);
  if (dir === "ranxin-agent-memory") return "memory-local";
  if (/^ranxin-(tools|view|data|control|skill)$/.test(dir)) return `${dir.slice(7)}-local`;
  switch (dir) {
    case "workbench":
      return "workbench-local";
    case "scripts":
      return "workflows";
    case "docs":
      return "rule-writing";
    case "nginx-gateway":
      return "architecture";
    default:
      return "root-agents";
  }
}
export const lensNames = { ...layerNames, rust: "Rust 模块", ui: "前端组件", migration: "迁移" };
export const lenses: Lens[] = [
  "route",
  "api",
  "auth",
  "database",
  "mcp",
  "network",
  "page",
  "ui",
  "rust",
  "import",
  "call",
  "foreign-key",
  "migration",
];
export function infrastructure(n: InsightNode) {
  return ["host", "gateway", "entry", "service", "database", "network"].includes(n.kind);
}
export const localLayer = (layer: Lens) =>
  ["import", "page", "ui", "rust", "call", "foreign-key", "migration"].includes(layer);

export interface Diagram {
  nodes: InsightNode[];
  edges: InsightEdge[];
}
export function fabric(source: Diagram, project: string, layer: Lens): Diagram {
  const all = new Map(source.nodes.map((n) => [n.id, n]));
  const matches = (n: InsightNode) => !project || n.project === project;
  const selected = new Set<string>();
  const edges: InsightEdge[] = [];
  const projectTopology = project && layer === "route";
  const channel =
    layer === "rust" || layer === "ui" ? "import" : layer === "migration" ? "database" : layer;
  const fileMatches = (n: InsightNode) =>
    layer === "rust"
      ? /\.rs$/.test(n.path)
      : layer === "ui"
        ? /\.(vue|jsx?|tsx?)$/i.test(n.path)
        : true;
  for (const n of source.nodes) {
    if (!matches(n)) continue;
    if (
      (layer === "route" && infrastructure(n) && n.kind !== "network") ||
      (["import", "rust", "ui"].includes(layer) && n.kind === "file" && fileMatches(n)) ||
      (layer === "migration" && n.kind === "migration") ||
      (layer === "foreign-key" && n.kind === "table") ||
      (layer === "page" && n.kind === "page") ||
      (layer === "api" && project && n.kind === "api") ||
      (layer === "mcp" && n.kind === "mcp" && project) ||
      (layer === "call" && (n.kind === "handler" || n.kind === "api"))
    )
      selected.add(n.id);
  }
  for (const edge of source.edges) {
    const a = all.get(edge.from),
      b = all.get(edge.to);
    if (!a || !b) continue;
    const infra = infrastructure(a) && infrastructure(b);
    if (layer === "route") {
      if (!infra || !(edge.layer === "route" || edge.layer === "mcp")) continue;
      if (projectTopology && !matches(a) && !matches(b) && a.kind !== "host") continue;
    } else {
      if (!matches(a) && !matches(b)) continue;
      if (layer === "call") {
        // File-level references cannot establish which function issued a query.
        const request = edge.layer === "api" && b.kind === "api" && edge.label === "客户端请求";
        const call = edge.layer === "call" && a.kind !== "file" && edge.label !== "定义";
        const sql = edge.layer === "database" && a.kind === "handler" && b.kind === "table";
        if (!request && !call && !sql) continue;
      } else if (edge.layer !== channel) continue;
      if (layer === "migration" && a.kind !== "migration") continue;
      if (!localLayer(layer) && !project && !infra) continue;
      if (!fileMatches(a) || !fileMatches(b)) continue;
    }
    selected.add(a.id);
    selected.add(b.id);
    edges.push(edge);
  }
  if (projectTopology && !edges.some((e) => all.get(e.from)?.kind === "gateway")) {
    for (const e of edges.filter((e) => all.get(e.from)?.kind === "host")) {
      selected.delete(e.from);
      selected.delete(e.to);
    }
  }
  return {
    nodes: source.nodes.filter((n) => selected.has(n.id)),
    edges: edges.filter((e) => selected.has(e.from) && selected.has(e.to)),
  };
}

export type Direction = "in" | "out" | "both";
export function trace(edges: InsightEdge[], id: string | string[], direction: Direction) {
  const roots = typeof id === "string" ? [id] : id;
  const reached = new Set(roots);
  for (const way of direction === "both" ? ["in", "out"] : [direction]) {
    const links = new Map<string, string[]>();
    for (const edge of edges) {
      const [a, b] = way === "out" ? [edge.from, edge.to] : [edge.to, edge.from];
      const row = links.get(a) ?? [];
      row.push(b);
      links.set(a, row);
    }
    const frontier = new Set(roots);
    for (const next of frontier) {
      for (const n of links.get(next) ?? []) frontier.add(n);
    }
    for (const n of frontier) reached.add(n);
  }
  return reached;
}

export function changedFiles(
  map: ProjectMap | undefined,
  history?: { path: string; oldPath?: string }[],
) {
  const files = history ?? map?.nodes.flatMap((n) => n.files) ?? [];
  const paths = new Set<string>();
  const counts = new Map<string, number>();
  const roots = (map?.nodes.map((n) => n.dir) ?? []).sort((a, b) => b.length - a.length);
  for (const file of files) {
    const dirs = new Set<string>();
    for (const path of [file.path, "oldPath" in file ? file.oldPath : null]) {
      if (!path) continue;
      paths.add(path);
      const current = canonicalPath(path);
      paths.add(current);
      dirs.add(
        roots.find((dir) => current.startsWith(`${dir}/`) || path.startsWith(`${dir}/`)) ?? ".",
      );
    }
    for (const dir of dirs) counts.set(dir, (counts.get(dir) ?? 0) + 1);
  }
  return { paths, counts };
}
export function fallback(map: ProjectMap): Insights {
  const nodes: InsightNode[] = [],
    edges: InsightEdge[] = [];
  const gateway = {
    id: "gateway",
    label: "Gateway",
    project:
      map.nodes.find((n) => legacyPath(n.dir) === "nginx-gateway")?.dir ??
      canonicalPath("nginx-gateway"),
    path: "",
    line: 1,
    kind: "gateway" as const,
    detail: "静态网关",
  };
  nodes.push(gateway);
  for (const n of map.nodes) {
    for (const name of n.containers) {
      const id = `${n.dir}/${name}`;
      nodes.push({
        id,
        label: name,
        project: n.dir,
        path: `${n.dir}/docker-compose.yaml`,
        line: 1,
        kind: name.endsWith("-entry") ? "entry" : "service",
        detail: "Compose 容器",
      });
      for (const r of n.routes.filter((r) => r.entry === name)) {
        edges.push({
          from: gateway.id,
          to: id,
          path: r.source,
          line: 1,
          label: r.domains.join(" · "),
          layer: "route",
          confidence: "declared",
        });
      }
    }
  }
  return {
    nodes,
    edges,
    projects: [],
    findings: [],
    coverage: {
      cached: 0,
      scanned: 0,
      skipped: 0,
      limits: ["基础地图只展示已匹配的静态路由，未进行代码分析。"],
      engine: "基础地图",
      generatedAt: new Date().toISOString(),
    },
  };
}
