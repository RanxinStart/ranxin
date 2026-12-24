import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

type Manifest = {
  workspaces?: { packages?: string[]; catalog?: Record<string, string>; catalogs?: Record<string, Record<string, string>> };
  catalog?: Record<string, string>;
  catalogs?: Record<string, Record<string, string>>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

const root = resolve(import.meta.dirname, "..");
const readManifest = (path: string): Manifest => JSON.parse(readFileSync(path, "utf8"));
const manifest = readManifest(join(root, "package.json"));
const workspace = manifest.workspaces;
const catalog = workspace?.catalog ?? manifest.catalog ?? {};
const catalogs = workspace?.catalogs ?? manifest.catalogs ?? {};
const errors: string[] = [];
const paths = new Set<string>();

if (!workspace?.packages?.length) errors.push("根目录没有声明工作区");
for (const pattern of workspace?.packages ?? []) {
  const glob = new Bun.Glob(`${pattern}/package.json`);
  const matches = [...glob.scanSync({ cwd: root, onlyFiles: true })];
  if (!matches.length) errors.push(`工作区路径不存在 ${pattern}`);
  for (const path of matches) paths.add(path);
}

for (const path of paths) {
  const file = join(root, path);
  if (!existsSync(file)) continue;
  const item = readManifest(file);
  for (const section of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"] as const) {
    for (const [name, version] of Object.entries(item[section] ?? {})) {
      if (version.startsWith("catalog:")) {
        const group = version.slice("catalog:".length);
        if (!(group ? catalogs[group]?.[name] : catalog[name])) {
          errors.push(`${path} ${section} ${name} 缺少目录版本`);
        }
      } else if (section !== "peerDependencies" && !/^(workspace:|file:|link:|npm:)/.test(version)) {
        errors.push(`${path} ${section} ${name} 应引用 catalog:`);
      }
    }
  }
}

if (errors.length) {
  for (const error of errors) console.error(error);
  process.exitCode = 1;
} else {
  console.log(`已检查 ${paths.size} 个工作区的依赖目录引用`);
}
