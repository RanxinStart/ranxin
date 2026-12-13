import { canonicalPath } from "../../../../../scripts/layout.mjs";
import type {
  Confidence,
  Finding,
  InsightEdge,
  InsightNode,
  InsightProject,
  Layer,
  Location,
} from "../../../../shared/insights.ts";
import type { Source } from "./files.ts";

export class Graph {
  readonly nodes = new Map<string, InsightNode>();
  readonly edges: InsightEdge[] = [];
  readonly findings: Finding[] = [];
  readonly projects = new Map<string, InsightProject>();
  readonly edgeIds = new Set<string>();
  readonly limits: string[] = [];
  // Historical commits still use flat paths; resolve names against the snapshot in hand.
  directory(name: string) {
    const canonical = canonicalPath(name);
    return this.projects.has(canonical) ? canonical : name;
  }
  constructor(readonly files: Map<string, Source>) {
    for (const file of files.values()) {
      if (!this.projects.has(file.project))
        this.projects.set(file.project, {
          dir: file.project,
          files: [],
          dependencies: [],
          hotspots: [],
        });
      this.projects.get(file.project)?.files.push(file.path);
      this.node(
        file.path,
        "file",
        file.path.split("/").pop() ?? file.path,
        file.project,
        file.at(),
        file.path,
      );
    }
  }
  node(
    id: string,
    kind: InsightNode["kind"],
    label: string,
    project: string,
    loc: Location,
    detail = "",
    fields?: string[],
  ) {
    if (!this.nodes.has(id))
      this.nodes.set(id, { id, kind, label, project, ...loc, detail, fields });
    return id;
  }
  edge(
    from: string | undefined,
    to: string | undefined,
    layer: Layer,
    label: string,
    loc: Location,
    confidence: Confidence = "declared",
  ) {
    if (!from || !to) return;
    const key = [from, to, layer, label].join("\0");
    if (this.edgeIds.has(key)) return;
    this.edgeIds.add(key);
    this.edges.push({ from, to, layer, label, ...loc, confidence });
  }
  issue(
    project: string,
    loc: Location,
    rule: string,
    title: string,
    detail: string,
    fix: string,
    severity: Finding["severity"] = "warning",
    confidence: Confidence = "inferred",
  ) {
    this.findings.push({ project, ...loc, rule, title, detail, fix, severity, confidence });
  }
}
export const runtime = (
  globalThis as unknown as {
    Bun: { YAML: { parse: (s: string) => unknown }; TOML: { parse: (s: string) => unknown } };
  }
).Bun;
export function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
