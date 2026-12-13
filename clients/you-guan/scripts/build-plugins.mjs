#!/usr/bin/env node
// 一次构建 plugins/ 下的所有插件（每个都是独立 cargo 包）。
//
//   npm run plugins:build              # release（宿主优先用这个）
//   npm run plugins:build -- --debug   # 只出 debug，开发期够用
//   npm run plugins:build -- krkr wolf # 只编指定插件
//
// 插件是独立进程：没构建就等于这个引擎不存在，engine_resolve 会明确说明。
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const pluginsDir = join(repo, "plugins");

const argv = process.argv.slice(2);
const debug = argv.includes("--debug");
const only = argv.filter((a) => !a.startsWith("--"));

if (!existsSync(pluginsDir)) {
  console.error(`找不到插件目录: ${pluginsDir}`);
  process.exit(1);
}

const all = readdirSync(pluginsDir)
  .filter((name) => {
    const dir = join(pluginsDir, name);
    return (
      statSync(dir).isDirectory() &&
      existsSync(join(dir, "Cargo.toml")) &&
      existsSync(join(dir, "plugin.json"))
    );
  })
  .sort();

const unknown = only.filter((n) => !all.includes(n));
if (unknown.length) {
  console.error(`未知插件: ${unknown.join(", ")}（可选: ${all.join(", ")}）`);
  process.exit(1);
}

const targets = only.length ? only : all;
if (!targets.length) {
  console.error("没有找到任何插件（需要同时有 Cargo.toml 与 plugin.json）");
  process.exit(1);
}

console.log(`构建 ${targets.length} 个插件（${debug ? "debug" : "release"}）: ${targets.join(", ")}\n`);

const failed = [];
for (const name of targets) {
  const dir = join(pluginsDir, name);
  process.stdout.write(`── ${name} `);
  const res = spawnSync("cargo", ["build", ...(debug ? [] : ["--release"]), "--quiet"], {
    cwd: dir,
    stdio: "inherit",
    env: process.env,
  });
  if (res.status === 0) {
    console.log("ok");
  } else {
    console.log(`失败（exit ${res.status ?? res.signal ?? "?"}）`);
    failed.push(name);
  }
}

if (failed.length) {
  console.error(`\n${failed.length} 个插件构建失败: ${failed.join(", ")}`);
  process.exit(1);
}
console.log(`\n全部完成。宿主优先加载 ${debug ? "target/debug" : "target/release"}。`);
