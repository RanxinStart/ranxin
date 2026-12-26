import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

type Manifest = {
  name?: string;
  workspaces?: {
    packages?: string[];
    catalog?: Record<string, string>;
    catalogs?: Record<string, Record<string, string>>;
  };
  catalog?: Record<string, string>;
  catalogs?: Record<string, Record<string, string>>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

const readManifest = (path: string): Manifest => JSON.parse(readFileSync(path, "utf8"));
const sections = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;
type Lock = Pick<Manifest, "catalog" | "catalogs"> & {
  workspaces: Record<string, Manifest>;
  packages: Record<string, [string, ...unknown[]]>;
};

export function checkDependencyCatalog(root: string) {
  const manifest = readManifest(join(root, "package.json"));
  const workspace = manifest.workspaces;
  const catalog = workspace?.catalog ?? manifest.catalog ?? {};
  const catalogs = workspace?.catalogs ?? manifest.catalogs ?? {};
  const errors: string[] = [];
  const paths = new Set<string>();
  const versions = new Map<string, string>();
  const fileName = join(root, "bun.lock");
  const lock: Lock | undefined = existsSync(fileName)
    ? (Bun.JSONC.parse(readFileSync(fileName, "utf8")) as Lock)
    : undefined;
  if (!lock) errors.push("缺少根 bun.lock");
  else if (
    !isDeepStrictEqual(lock.catalog ?? {}, catalog) ||
    !isDeepStrictEqual(lock.catalogs ?? {}, catalogs)
  )
    errors.push("根 bun.lock 与依赖目录版本不一致");

  if (!workspace?.packages?.length) errors.push("根目录没有声明工作区");
  for (const pattern of workspace?.packages ?? []) {
    const glob = new Bun.Glob(`${pattern}/package.json`);
    const matches = [...glob.scanSync({ cwd: root, onlyFiles: true })];
    if (!matches.length) errors.push(`工作区路径不存在 ${pattern}`);
    for (const path of matches) paths.add(path.replaceAll("\\", "/"));
  }

  for (const path of paths) {
    const file = join(root, path);
    if (!existsSync(file)) continue;
    const item = readManifest(file);
    const dir = dirname(path).replaceAll("\\", "/");
    for (const local of [
      "bun.lock",
      "bun.lockb",
      "package-lock.json",
      "pnpm-lock.yaml",
      "yarn.lock",
    ]) {
      if (existsSync(join(root, dir, local))) errors.push(`${dir}/${local} 应合并到根 bun.lock`);
    }
    const locked = lock?.workspaces?.[dir];
    if (
      lock &&
      (!locked ||
        locked.name !== item.name ||
        sections.some((section) => !isDeepStrictEqual(locked[section] ?? {}, item[section] ?? {})))
    ) {
      errors.push(`${path} 与根 bun.lock 的工作区依赖不一致`);
    }
    for (const section of sections) {
      for (const [name, version] of Object.entries(item[section] ?? {})) {
        if (version.startsWith("catalog:")) {
          const group = version.slice("catalog:".length);
          const pinned = group ? catalogs[group]?.[name] : catalog[name];
          if (!pinned) {
            errors.push(`${path} ${section} ${name} 缺少目录版本`);
            continue;
          }
          if (!/^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(pinned)) {
            errors.push(`${name} 应在根目录指定精确版本`);
          }
          if (versions.has(name) && versions.get(name) !== pinned) {
            errors.push(`${name} 在工作区引用了多个版本`);
          }
          versions.set(name, pinned);
          // 只核对当前工作区的直接依赖，保留上游包确实需要的其他主版本。
          const actual = lock?.packages?.[`${item.name}/${name}`] ?? lock?.packages?.[name];
          if (lock && section !== "peerDependencies" && actual?.[0] !== `${name}@${pinned}`) {
            errors.push(`${path} 的 ${name} 未锁定到目录版本 ${pinned}`);
          }
        } else if (
          section !== "peerDependencies" &&
          !/^(workspace:|file:|link:|npm:)/.test(version)
        ) {
          errors.push(`${path} ${section} ${name} 应引用 catalog:`);
        }
      }
    }
  }

  return { errors, workspaces: paths.size, dependencies: versions.size };
}

if (import.meta.main) {
  const { errors, workspaces, dependencies } = checkDependencyCatalog(
    resolve(import.meta.dirname, ".."),
  );
  if (errors.length) {
    for (const error of errors) console.error(error);
    console.error(
      "请核对工作区清单，执行 bun install --lockfile-only 后将根 bun.lock 与清单一同提交",
    );
    process.exitCode = 1;
  } else {
    console.log(`已检查 ${workspaces} 个工作区、${dependencies} 项统一版本和根 bun.lock`);
  }
}
