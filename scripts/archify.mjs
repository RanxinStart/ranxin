import { canonicalPath } from "./layout.mjs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, mkdirSync, lstatSync, renameSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pin = "e49d268e89f10970039b2e14975a2da39720fa73";
const digest = "8b3a8a0e1958deb61eb04eb18ee66bf40859ee1e89cde7709f33c3339fcf5bb4";
const cache = join(root, "workbench/.local/archify");
const cli = join(cache, "archify-" + pin, "archify", "bin", "archify.mjs");
const scope = canonicalPath(process.argv[2] ?? "");
function folder(base, path) {
  for (const part of path.split("/")) {
    base = join(base, part);
    if (!existsSync(base)) mkdirSync(base);
    if (!lstatSync(base).isDirectory()) throw Error("不允许目录链接");
  }
  return base;
}
folder(root, "workbench/.local/archify");
if (scope === "install") {
  const archive = join(cache, "upstream.tar.gz");
  if (!existsSync(archive)) {
    const download = spawnSync(
      "curl",
      [
        "-fsSL",
        "--max-time",
        "120",
        "https://codeload.github.com/tt-a1i/archify/tar.gz/" + pin,
        "-o",
        archive,
      ],
      { stdio: "inherit" },
    );
    if (download.status !== 0) throw Error("Archify 下载失败");
  }
  if (createHash("sha256").update(readFileSync(archive)).digest("hex") !== digest)
    throw Error("压缩包校验失败");
  if (!existsSync(cli)) {
    const result = spawnSync("tar", ["-xf", archive, "-C", cache, "archify-" + pin + "/archify"], {
      stdio: "inherit",
    });
    if (result.status !== 0 || !existsSync(cli)) throw Error("解压失败");
  }
  console.log("Archify 3.3.5 · " + pin);
  process.exit(0);
}
if (!existsSync(cli)) throw Error("请先执行 bun run archify:install");
const projects = JSON.parse(readFileSync(join(root, "projects.json"), "utf8"));
const scopes = [];
const tracked = spawnSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", "*/Cargo.toml"],
  { cwd: root, encoding: "utf8" },
);
if (tracked.status !== 0) throw Error("无法识别 Cargo 工程");
const crates = tracked.stdout
  .split("\0")
  .filter((p) => /^[\w/-]+\/Cargo\.toml$/.test(p))
  .map((p) => p.slice(0, -11));
for (const [dir, entry] of Object.entries(projects)) {
  if (
    !/^(?:ranxin-[\w-]+|workbench|(?:apps|infra|clients|packages|projects|experiments)\/[a-z0-9_-]+)$/.test(dir) ||
    entry[3] === "archived"
  )
    continue;
  for (const path of new Set([
    dir,
    dir + "/web",
    dir + "/server",
    ...crates.filter((p) => p.startsWith(dir + "/")),
  ])) {
    if (
      scope &&
      scope !== dir &&
      scope !== path &&
      !(scope === "--missing" && !existsSync(join(cache, path, "findings.json")))
    )
      continue;
    if (path === "workbench") continue;
    let current = root;
    if (
      !path
        .split("/")
        .every((p) =>
          lstatSync((current = join(current, p)), { throwIfNoEntry: false })?.isDirectory(),
        )
    )
      continue;
    const has = (f) => lstatSync(join(current, f), { throwIfNoEntry: false })?.isFile();
    if (has("Cargo.toml")) scopes.push([path, "rust"]);
    else if (has("package.json") || path === "workbench/server") scopes.push([path, "ts"]);
  }
}
if (!scopes.length && scope === "--missing") process.exit(0);
if (!scopes.length) throw Error("未匹配可分析的项目");
const defaults = JSON.parse(
  readFileSync(join(dirname(cli), "../modules/code-analysis/config/defaults.json"), "utf8"),
);
let warnings = 0,
  errors = 0,
  files = 0;
for (const [path, lang] of scopes) {
  const out = folder(cache, path);
  const scratch = folder(cache, "reports/" + path);
  const config = join(out, "ranxin.config.json");
  const groups =
    path === "workbench/server"
      ? {
          bootstrap: ["src/app.ts", "src/index.ts"],
          foundation: ["src/config.ts", "src/error.ts", "src/router.ts", "src/http/**"],
        }
      : {};
  const exclude = [
    ...defaults.exclude,
    "**/.cache/**",
    "**/public/**",
    "**/target/**",
    "**/*.min.js",
    "**/generated/**",
    "**/vendor/**",
    "**/third_party/**",
    "**/resources/**",
  ];
  writeFileSync(config, JSON.stringify({ schema_version: 1, exclude, modules: { groups } }));
  const result = spawnSync(
    process.execPath,
    [
      cli,
      "code-analysis",
      "check",
      join(root, path),
      "--language",
      lang,
      "--config",
      config,
      "--out",
      scratch,
      "--json",
    ],
    { cwd: root, encoding: "utf8", windowsHide: true, timeout: 180000, maxBuffer: 4194304 },
  );
  try {
    const info = JSON.parse(result.stdout);
    if (
      !info.counts ||
      !Number.isInteger(info.files) ||
      !["passed", "ok", "failed"].includes(info.status)
    )
      throw Error("无结果");
    const data = JSON.parse(readFileSync(join(scratch, "findings.json"), "utf8"));
    const graph = JSON.parse(readFileSync(join(scratch, "module-graph.json"), "utf8"));
    if (data.schema_version !== 1 || graph.schema_version !== 1) throw Error("报告版本不兼容");
    const report = {
      schema_version: 1,
      diagnostics: data.diagnostics,
      edges: graph.edges,
      ranxin: {
        pin,
        language: lang,
        files: info.files,
        at: new Date().toISOString(),
        status: info.status,
      },
    };
    const tmp = join(out, "findings." + process.pid + ".tmp");
    writeFileSync(tmp, JSON.stringify(report), { flag: "wx" });
    renameSync(tmp, join(out, "findings.json"));
    files += info.files;
    warnings += info.counts.warning;
    errors += info.counts.error;
    console.log(
      path,
      lang,
      info.files,
      "files",
      info.counts.error,
      "errors",
      info.counts.warning,
      "warnings",
    );
  } catch {
    console.error(path, "没有可用的 Archify 报告，保留上一次结果");
    process.exitCode = 1;
  }
}
console.log(files + " files", errors + " errors", warnings + " warnings");
if ((errors || warnings) && !process.exitCode) process.exitCode = 2;
