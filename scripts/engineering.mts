import { existsSync, readFileSync, lstatSync } from "node:fs";
import { join, delimiter } from "node:path";
// Root bunfig enables Bun's node shim. npm projects need their native Node toolchain.
export function commandEnv(source: NodeJS.ProcessEnv = process.env) {
  const env = { ...source };
  for (const key of Object.keys(env)) {
    if (key.toLowerCase() === "path")
      env[key] = env[key]
        ?.split(delimiter)
        .filter((p) => !/[\\/]bun-node(?:-[a-f0-9]{8,40})?[\\/]?$/i.test(p))
        .join(delimiter);
  }
  return env;
}
export type Step = { cwd: string; args: string[]; platforms?: NodeJS.Platform[] };
export type Actions = Record<string, Step[]>;
export function commands(root: string, dir: string): Actions {
  const actions: Actions = {};
  const step = (cwd: string, ...args: string[]) => ({ cwd, args });
  const web = /^(?:(?:apps|infra)\/)?ranxin-[\w-]+$/.test(dir);
  const cwd = web ? dir + "/web" : dir;
  if (
    !/^(?:(?:(?:apps|infra)\/)?ranxin-[\w-]+|workbench|(?:packages|clients|projects|experiments)\/[a-z0-9_-]+|docs|scripts|(?:infra\/)?nginx-gateway)$/.test(
      dir,
    )
  )
    return actions;
  if (dir === "docs")
    return {
      check: [step(".", "bun", "run", "rules:check")],
      test: [step(".", "bun", "run", "rules:test")],
    };
  if (dir === "scripts")
    return {
      check: [step(".", "bun", "run", "project:check")],
      test: [step(".", "bun", "run", "project:test")],
    };
  if (dir === "nginx-gateway" || dir === "infra/nginx-gateway")
    return { check: [step(".", "bun", "run", "project:health")] };
  const file = join(root, cwd, "package.json");
  if (
    existsSync(file) &&
    existsSync(
      join(
        root,
        "workbench/.local/archify",
        "archify-e49d268e89f10970039b2e14975a2da39720fa73",
        "archify",
        "bin",
        "archify.mjs",
      ),
    )
  )
    actions.archify = [step(".", "node", "scripts/archify.mjs", dir)];
  if (existsSync(file)) {
    validCwd(root, cwd);
    if (!lstatSync(file).isFile()) return {};
    const pkg = JSON.parse(readFileSync(file, "utf8"));
    for (const key of ["dev", "build", "test", "check", "lint", "typecheck", "native:check"]) {
      if (typeof pkg.scripts?.[key] === "string") {
        const npm = dir === "packages/rcli" || dir === "clients/you-guan";
        actions[key] = [
          npm && key !== "native:check"
            ? step(cwd, "node", "../../scripts/npm-project.mjs", key)
            : step(cwd, "bun", "run", key),
        ];
      }
    }
    actions.check ??= [
      ...(actions.typecheck ?? actions.lint ?? actions.test ?? actions.build ?? []),
    ];
  }
  const native = dir + "/src-tauri";
  if (existsSync(join(root, native, "Cargo.toml"))) {
    const manifest = join(validCwd(root, native), "Cargo.toml");
    if (!lstatSync(manifest).isFile()) throw new Error("原生项目清单不能是链接");
    actions["native:check"] ??= [step(native, "cargo", "check", "--locked")];
    for (const check of actions["native:check"]) check.platforms = ["win32", "darwin", "linux"];
    (actions.check ??= []).push(...actions["native:check"]);
  }
  if (web) {
    for (const folder of ["server", "mcp-rust", "mcp-doc", "mcp-runtime"]) {
      const base = dir + "/" + folder;
      if (!existsSync(join(root, base, "Cargo.toml"))) continue;
      for (const key of ["check", "build", "test"])
        (actions[key] ??= []).push(step(base, "cargo", key, "--locked"));
    }
  }
  return actions;
}
export function validCwd(root: string, cwd: string) {
  let path = root;
  if (cwd === ".") return root;
  for (const part of cwd.split("/")) {
    if (!/^[\w-]+$/.test(part)) throw new Error("无效目录");
    path = join(path, part);
    if (!lstatSync(path).isDirectory()) throw new Error("目录不允许链接");
  }
  return path;
}
