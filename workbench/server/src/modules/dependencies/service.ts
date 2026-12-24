import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  DependencyOverview,
  DependencyProject,
  DependencyUse,
} from "../../../../shared/dependency-overview.ts";
import { javascriptGraph, transitiveUses } from "./javascript-graph.ts";
import { rustProject } from "./rust-graph.ts";

type Catalog = Record<string, string>;
type Section = DependencyUse["section"];
interface Manifest extends Partial<Record<Section, Record<string, string>>> {
  name?: string;
  workspaces?:
    | string[]
    | { packages?: string[]; catalog?: Catalog; catalogs?: Record<string, Catalog> };
  catalog?: Catalog;
  catalogs?: Record<string, Catalog>;
}

const sections: Section[] = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
];
const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;

// Workspace patterns are resolved against repository directories, never installed packages.
function workspaceDirectories(root: string, patterns: string[]): string[] {
  const found = new Set<string>();
  function visit(parts: string[], index: number, relative: string): void {
    if (index === parts.length) {
      if (relative && existsSync(join(root, relative, "package.json"))) found.add(relative);
      return;
    }
    const part = parts[index];
    if (!part || part === "." || part === ".." || part.includes("\\")) return;
    const base = join(root, relative);
    if (!existsSync(base)) return;
    if (part === "**") visit(parts, index + 1, relative);
    const matcher = new RegExp(
      `^${part
        .split("*")
        .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join(".*")}$`,
    );
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (
        !entry.isDirectory() ||
        entry.name.startsWith(".") ||
        ["node_modules", "target", "dist"].includes(entry.name)
      )
        continue;
      if (part !== "**" && !matcher.test(entry.name)) continue;
      visit(
        parts,
        part === "**" ? index : index + 1,
        relative ? `${relative}/${entry.name}` : entry.name,
      );
    }
  }
  for (const pattern of patterns) {
    if (!pattern.startsWith("!") && !pattern.startsWith("/"))
      visit(pattern.split("/").filter(Boolean), 0, "");
  }
  return [...found].sort();
}

function lockPackages(root: string): Record<string, unknown> | null {
  try {
    const source = readFileSync(join(root, "bun.lock"), "utf8");
    // Bun lockfiles use JSON with trailing commas. Preserve quoted strings while removing them.
    const json = source.replace(
      /("(?:\\.|[^"\\])*")|,\s*(?=[}\]])/g,
      (match, quoted: string | undefined) => quoted ?? (match.startsWith(",") ? "" : match),
    );
    return (JSON.parse(json) as { packages?: Record<string, unknown> }).packages ?? null;
  } catch {
    return null;
  }
}

function lockedVersion(
  packages: Record<string, unknown> | null,
  project: string,
  name: string,
): string | null {
  if (!packages) return null;
  const entry = packages[`${project}/${name}`] ?? packages[name];
  if (!Array.isArray(entry) || typeof entry[0] !== "string") return null;
  const prefix = `${name}@`;
  return entry[0].startsWith(prefix) ? entry[0].slice(prefix.length) : null;
}

// These projects keep their own lockfiles and are intentionally outside the root workspace.
const standaloneProjects = [
  { path: "clients/desktop-template", lock: "bun.lock" },
  { path: "clients/you-guan", lock: "bun.lock" },
  { path: "projects/image-fill", lock: "pnpm-lock.yaml" },
  { path: "packages/fn-component-gen", lock: "bun.lock" },
  { path: "packages/rcli", lock: "package-lock.json" },
] as const;

const rustProjects = [
  "apps/ranxin-view/server",
  "apps/ranxin-view/mcp-doc",
  "apps/ranxin-control/server",
  "apps/ranxin-control/mcp-runtime",
  "apps/ranxin-agent-memory/server",
  "apps/ranxin-agent-memory/mcp-rust",
  "apps/ranxin-skill/server",
  "apps/ranxin-tools/server",
  "infra/ranxin-data/server",
  "workbench/src-tauri",
  "clients/desktop-template/src-tauri",
  "clients/you-guan/src-tauri",
  "projects/image-fill/src-tauri",
  ...["sdk", "wolf", "vxace", "unity", "srpg", "renpy", "rm2k", "krkr", "cirnojs", "bakin"].map(
    (name) => `clients/you-guan/plugins/${name}`,
  ),
];

function pythonProject(root: string): DependencyProject | null {
  const path = "projects/py-create-nova";
  const file = join(root, path, "requirements.txt");
  if (!existsSync(file)) return null;
  const dependencies: DependencyUse[] = [];
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const specifier = line.replace(/\s+#.*$/, "").trim();
    if (!specifier || specifier.startsWith("#") || specifier.startsWith("-")) continue;
    const match = /^([a-z\d][a-z\d._-]*)/i.exec(specifier);
    if (!match) continue;
    dependencies.push({
      name: match[1] ?? "",
      section: "dependencies",
      specifier,
      requirement: specifier,
      catalog: null,
      locked: null,
    });
  }
  return {
    name: "py-create-nova",
    path,
    scope: "standalone",
    language: "python",
    lockFile: null,
    transitiveAvailable: false,
    dependencies,
  };
}

// Read only the root importer of the pnpm v9 lockfile used by image-fill.
function pnpmRootVersions(path: string): Record<string, string> {
  const versions: Record<string, string> = {};
  let importer = false;
  let section = false;
  let name = "";
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    if (line === "importers:") {
      importer = true;
      continue;
    }
    if (!importer) continue;
    if (/^\S/.test(line)) break;
    if (/^  \.:\s*$/.test(line)) continue;
    const sectionMatch = line.match(
      /^    (dependencies|devDependencies|optionalDependencies):\s*$/,
    );
    if (sectionMatch) {
      section = true;
      name = "";
      continue;
    }
    if (/^  \S/.test(line)) {
      section = false;
      name = "";
      continue;
    }
    if (!section) continue;
    const key = line.match(/^      (.+):\s*$/);
    if (key?.[1]) {
      name = key[1].replace(/^'|'$/g, "").replace(/''/g, "'");
      continue;
    }
    const version = line.match(/^        version:\s*(.+?)\s*$/);
    if (name && version?.[1])
      versions[name] = version[1].replace(/\(.*$/, "").replace(/^'|'$/g, "");
  }
  return versions;
}

function standaloneResolver(
  root: string,
  lock: string,
): (project: string, name: string) => string | null {
  try {
    if (lock === "bun.lock") {
      const packages = lockPackages(root);
      return (project, name) => lockedVersion(packages, project, name);
    }
    if (lock === "pnpm-lock.yaml") {
      const versions = pnpmRootVersions(join(root, lock));
      return (_project, name) => versions[name] ?? null;
    }
    const data = readJson<{ packages?: Record<string, { version?: string }> }>(join(root, lock));
    return (_project, name) => data.packages?.["node_modules/" + name]?.version ?? null;
  } catch {
    return () => null;
  }
}

function projectView(
  root: string,
  path: string,
  scope: DependencyProject["scope"],
  lockFile: string | null,
  catalogs: Record<string, Catalog>,
  graphRoot: string,
  resolveLocked: (project: string, name: string) => string | null,
): DependencyProject {
  const pkg = readJson<Manifest>(join(root, path, "package.json"));
  const name = pkg.name ?? path;
  const dependencies: DependencyUse[] = [];
  for (const section of sections) {
    for (const [dep, specifier] of Object.entries(pkg[section] ?? {})) {
      const catalog = specifier.startsWith("catalog:") ? specifier.slice(8) || "default" : null;
      dependencies.push({
        name: dep,
        section,
        specifier,
        requirement: catalog ? (catalogs[catalog]?.[dep] ?? "") : specifier,
        catalog,
        locked: resolveLocked(name, dep),
      });
    }
  }
  const graph = javascriptGraph(graphRoot, lockFile, scope === "workspace" ? name : "");
  if (graph)
    dependencies.push(
      ...transitiveUses(
        graph,
        dependencies.map((dep) => dep.name),
      ),
    );
  return {
    name,
    path,
    scope,
    language: "javascript",
    lockFile,
    transitiveAvailable: !!graph,
    dependencies,
  };
}

export function dependencyOverview(root: string): DependencyOverview {
  const manifest = readJson<Manifest>(join(root, "package.json"));
  const workspaces = manifest.workspaces;
  const config = workspaces && !Array.isArray(workspaces) ? workspaces : undefined;
  const patterns = Array.isArray(workspaces) ? workspaces : (config?.packages ?? []);
  const catalogs: Record<string, Catalog> = {
    default: config?.catalog ?? manifest.catalog ?? {},
    ...(config?.catalogs ?? manifest.catalogs ?? {}),
  };
  const packages = lockPackages(root);
  const paths = workspaceDirectories(root, patterns);
  const projects = paths.map((path) =>
    projectView(root, path, "workspace", "bun.lock", catalogs, root, (name, dep) =>
      lockedVersion(packages, name, dep),
    ),
  );
  for (const { path, lock } of standaloneProjects) {
    if (paths.includes(path) || !existsSync(join(root, path, "package.json"))) continue;
    const folder = join(root, path);
    const lockFile = existsSync(join(folder, lock)) ? lock : null;
    projects.push(
      projectView(root, path, "standalone", lockFile, {}, folder, standaloneResolver(folder, lock)),
    );
  }
  for (const path of rustProjects) {
    const project = rustProject(root, path);
    if (project) projects.push(project);
  }
  const python = pythonProject(root);
  if (python) projects.push(python);
  return { projects, catalogs, lockAvailable: packages !== null };
}
