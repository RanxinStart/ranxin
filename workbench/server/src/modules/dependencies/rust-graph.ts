import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { DependencyProject, DependencyUse } from "../../../../shared/dependency-overview.ts";
import { parsers } from "./parsers.ts";

type CrateSpec =
  string | { version?: string; path?: string; package?: string; workspace?: boolean };
type Tables = {
  dependencies?: Record<string, CrateSpec>;
  "dev-dependencies"?: Record<string, CrateSpec>;
  "build-dependencies"?: Record<string, CrateSpec>;
};
type CargoManifest = Tables & {
  package?: { name?: string };
  target?: Record<string, Tables>;
  workspace?: { dependencies?: Record<string, CrateSpec> };
};
type Crate = { name: string; version: string; source?: string; dependencies?: string[] };
const readToml = <T>(path: string) => parsers.TOML.parse(readFileSync(path, "utf8")) as T;

export function rustProject(root: string, path: string): DependencyProject | null {
  const folder = join(root, path);
  const manifestPath = join(folder, "Cargo.toml");
  if (!existsSync(manifestPath)) return null;
  const manifest = readToml<CargoManifest>(manifestPath);
  if (!manifest.package?.name) return null;
  const lockFile = existsSync(join(folder, "Cargo.lock")) ? "Cargo.lock" : null;
  const crates = lockFile
    ? (readToml<{ package?: Crate[] }>(join(folder, lockFile)).package ?? [])
    : [];
  const byName = new Map<string, Crate[]>();
  for (const crate of crates) {
    const list = byName.get(crate.name) ?? [];
    list.push(crate);
    byName.set(crate.name, list);
  }
  function resolve(reference: string): Crate | undefined {
    const match = /^(\S+)(?: (\S+))?(?: \((.+)\))?$/.exec(reference);
    if (!match) return undefined;
    return byName
      .get(match[1] ?? "")
      ?.find(
        (crate) =>
          (!match[2] || crate.version === match[2]) && (!match[3] || crate.source === match[3]),
      );
  }
  const rootCrate = byName.get(manifest.package.name)?.find((crate) => !crate.source);
  const direct = (rootCrate?.dependencies ?? []).flatMap((ref) => {
    const crate = resolve(ref);
    return crate ? [crate] : [];
  });
  const dependencies: DependencyUse[] = [];
  const tables = [manifest, ...Object.values(manifest.target ?? {})];
  const sections = [
    ["dependencies", "dependencies"],
    ["dev-dependencies", "devDependencies"],
    ["build-dependencies", "buildDependencies"],
  ] as const;
  for (const table of tables) {
    for (const [key, section] of sections) {
      for (const [alias, spec] of Object.entries(table[key] ?? {})) {
        const name = typeof spec === "string" ? alias : (spec.package ?? alias);
        const requirement =
          typeof spec === "string"
            ? spec
            : (spec.version ??
              (spec.workspace ? "workspace" : spec.path ? `path:${spec.path}` : ""));
        const matches = direct.filter((crate) => crate.name === name);
        for (const locked of matches.length ? matches.map((crate) => crate.version) : [null]) {
          if (
            dependencies.some(
              (dep) =>
                dep.name === name &&
                dep.section === section &&
                dep.requirement === requirement &&
                dep.locked === locked,
            )
          )
            continue;
          dependencies.push({
            name,
            section,
            specifier: requirement,
            requirement,
            catalog: null,
            locked,
          });
        }
      }
    }
  }
  const directSet = new Set(direct);
  const seen = new Set<Crate>();
  const queue = [...direct];
  const indirect = new Map<Crate, Set<string>>();
  for (let i = 0; i < queue.length; i++) {
    const crate = queue[i];
    if (!crate || seen.has(crate)) continue;
    seen.add(crate);
    for (const ref of crate.dependencies ?? []) {
      const child = resolve(ref);
      if (!child || child === rootCrate) continue;
      queue.push(child);
      if (directSet.has(child)) continue;
      const parents = indirect.get(child) ?? new Set<string>();
      parents.add(`${crate.name}@${crate.version}`);
      indirect.set(child, parents);
    }
  }
  for (const [crate, parents] of indirect) {
    dependencies.push({
      name: crate.name,
      section: "transitive",
      specifier: "",
      requirement: "",
      catalog: null,
      locked: crate.version,
      parents: [...parents].sort(),
    });
  }
  return {
    name: manifest.package.name,
    path,
    scope: "standalone",
    language: "rust",
    lockFile,
    transitiveAvailable: !!rootCrate,
    dependencies,
  };
}
