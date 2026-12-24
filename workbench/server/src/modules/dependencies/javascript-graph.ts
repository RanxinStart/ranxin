import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DependencyUse } from "../../../../shared/dependency-overview.ts";
import { parsers } from "./parsers.ts";

type Entries = Record<string, string>;
type PackageMeta = {
  name?: string;
  version?: string;
  dependencies?: Entries;
  optionalDependencies?: Entries;
  peerDependencies?: Entries;
};
type Node = { name: string; version: string; children: string[] };
export type DependencyGraph = {
  root: (name: string) => string | null;
  node: (id: string) => Node | null;
};

const children = (meta: PackageMeta): Entries => ({
  ...meta.dependencies,
  ...meta.optionalDependencies,
  ...meta.peerDependencies,
});
const read = (root: string, file: string) => readFileSync(join(root, file), "utf8");

function packageParts(value: string): { name: string; version: string } | null {
  const split = value.lastIndexOf("@");
  return split > 0 ? { name: value.slice(0, split), version: value.slice(split + 1) } : null;
}

function bunGraph(root: string, workspace: string): DependencyGraph {
  const lock = parsers.JSONC.parse(read(root, "bun.lock")) as {
    packages: Record<string, [string, string, PackageMeta?]>;
  };
  const packages = lock.packages ?? {};
  function resolve(parent: string, name: string): string | null {
    let prefix = parent;
    while (prefix) {
      const candidate = `${prefix}/${name}`;
      if (packages[candidate]) return candidate;
      const parts = prefix.split("/");
      parts.splice(parts.length - (parts.at(-2)?.startsWith("@") ? 2 : 1));
      prefix = parts.join("/");
    }
    return packages[name] ? name : null;
  }
  return {
    root: (name) => resolve(workspace, name),
    node: (id) => {
      const entry = packages[id];
      const parts = entry && packageParts(entry[0]);
      if (!entry || !parts) return null;
      return {
        ...parts,
        children: Object.keys(children(entry[2] ?? {})).flatMap((name) => {
          const child = resolve(id, name);
          return child ? [child] : [];
        }),
      };
    },
  };
}

function npmGraph(root: string): DependencyGraph {
  const lock = JSON.parse(read(root, "package-lock.json")) as {
    packages: Record<string, PackageMeta>;
  };
  const packages = lock.packages ?? {};
  function resolve(parent: string, name: string): string | null {
    let prefix = parent;
    while (prefix) {
      const candidate = `${prefix}/node_modules/${name}`;
      if (packages[candidate]) return candidate;
      const index = prefix.lastIndexOf("/node_modules/");
      prefix = index < 0 ? "" : prefix.slice(0, index);
    }
    const candidate = `node_modules/${name}`;
    return packages[candidate] ? candidate : null;
  }
  return {
    root: (name) => resolve("", name),
    node: (id) => {
      const meta = packages[id];
      if (!meta?.version) return null;
      return {
        name: meta.name ?? id.split("node_modules/").at(-1) ?? id,
        version: meta.version,
        children: Object.keys(children(meta)).flatMap((name) => {
          const child = resolve(id, name);
          return child ? [child] : [];
        }),
      };
    },
  };
}

function pnpmGraph(root: string): DependencyGraph {
  type Snapshot = { dependencies?: Entries; optionalDependencies?: Entries };
  type ImportEntry = { version: string };
  const lock = parsers.YAML.parse(read(root, "pnpm-lock.yaml")) as {
    importers: Record<string, Record<string, Record<string, ImportEntry>>>;
    snapshots: Record<string, Snapshot>;
  };
  const importer = lock.importers["."] ?? {};
  const direct = Object.assign({}, ...Object.values(importer)) as Record<string, ImportEntry>;
  const snapshots = lock.snapshots ?? {};
  function resolve(name: string, version: string): string | null {
    const id = `${name}@${version}`;
    return snapshots[id] ? id : null;
  }
  return {
    root: (name) => (direct[name] ? resolve(name, direct[name].version) : null),
    node: (id) => {
      const meta = snapshots[id];
      const parts = packageParts(id.split("(")[0] ?? "");
      if (!meta || !parts) return null;
      return {
        ...parts,
        children: Object.entries({ ...meta.dependencies, ...meta.optionalDependencies }).flatMap(
          ([name, version]) => {
            const child = resolve(name, version);
            return child ? [child] : [];
          },
        ),
      };
    },
  };
}

export function javascriptGraph(
  root: string,
  lock: string | null,
  workspace = "",
): DependencyGraph | null {
  try {
    if (lock === "bun.lock") return bunGraph(root, workspace);
    if (lock === "package-lock.json") return npmGraph(root);
    if (lock === "pnpm-lock.yaml") return pnpmGraph(root);
  } catch {
    // An unreadable lockfile has no resolved dependency graph.
  }
  return null;
}

export function transitiveUses(graph: DependencyGraph, directNames: string[]): DependencyUse[] {
  const roots = new Set(
    directNames.flatMap((name) => {
      const id = graph.root(name);
      return id ? [id] : [];
    }),
  );
  const seen = new Set<string>();
  const queue = [...roots];
  const entries = new Map<string, { node: Node; parents: Set<string> }>();
  for (let index = 0; index < queue.length; index++) {
    const id = queue[index];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const node = graph.node(id);
    if (!node) continue;
    for (const childId of node.children) {
      const child = graph.node(childId);
      if (!child) continue;
      queue.push(childId);
      if (roots.has(childId)) continue;
      const key = `${child.name}@${child.version}`;
      const entry = entries.get(key) ?? { node: child, parents: new Set<string>() };
      entry.parents.add(`${node.name}@${node.version}`);
      entries.set(key, entry);
    }
  }
  return [...entries.values()].map(({ node, parents }) => ({
    name: node.name,
    section: "transitive",
    specifier: "",
    requirement: "",
    catalog: null,
    locked: node.version,
    parents: [...parents].sort(),
  }));
}
