const { existsSync, readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const pkg = require("../package.json");
const lock = require("../package-lock.json").packages;
const root = resolve(__dirname, "../../../package.json");
const catalog = existsSync(root)
  ? JSON.parse(readFileSync(root, "utf8")).workspaces?.catalog
  : undefined;

for (const kind of ["dependencies", "devDependencies"]) {
  const declared = pkg[kind] ?? {};
  const locked = lock[""][kind] ?? {};
  for (const name of new Set([...Object.keys(declared), ...Object.keys(locked)])) {
    const version = declared[name];
    if (
      !version ||
      version !== locked[name] ||
      version !== lock["node_modules/" + name]?.version ||
      (catalog?.[name] && version !== catalog[name])
    ) {
      console.error(name + " 版本不一致，请核对直接依赖、npm 锁文件与根 Catalog");
      process.exitCode = 1;
    }
  }
}
