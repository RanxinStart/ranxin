const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

function inventory(root, catalog, status, detailed = false) {
  const errors = [];
  const rows = new Map();
  function add(dir, priority, name, category = "工程", state = "active", metadata = {}) {
    const base = path.join(root, dir);
    const stack = [];
    if (detailed && dir !== ".") {
      for (const [tech, file] of [
        ["Rust", "server/Cargo.toml"],
        ["Rust", "Cargo.toml"],
        ["Python", "pyproject.toml"],
        ["Python", "requirements.txt"],
        ["Java", "build.gradle"],
        ["Tauri", "src-tauri/Cargo.toml"],
        ["Compose", "docker-compose.yaml"],
        ["Nginx", "conf.d"],
      ]) {
        if (fs.existsSync(path.join(base, file))) stack.push(tech);
      }
      for (const file of ["web/package.json", "package.json"]) {
        if (
          file.includes("/") &&
          !fs.lstatSync(path.join(base, "web"), { throwIfNoEntry: false })?.isDirectory()
        )
          continue;
        const manifest = path.join(base, file);
        if (!fs.lstatSync(manifest, { throwIfNoEntry: false })?.isFile()) continue;
        try {
          const pkg = JSON.parse(fs.readFileSync(manifest, "utf8"));
          const deps = {
            ...pkg.dependencies,
            ...pkg.devDependencies,
            ...pkg.peerDependencies,
          };
          stack.push(
            deps.preact
              ? "Preact"
              : deps.vue
                ? "Vue"
                : deps.react
                  ? "React"
                  : deps.typescript
                    ? "TypeScript"
                    : "JS",
          );
        } catch {
          errors.push("无法解析 " + dir + "/" + file);
        }
      }
    }
    rows.set(dir, {
      dir,
      priority,
      name,
      category,
      state,
      metadata,
      changes: 0,
      ...(detailed ? { files: [], stack: [...new Set(stack)] } : {}),
    });
  }
  add(".", 0, "根配置与共享文件");
  for (const [dir, entry] of Object.entries(catalog)) {
    if (
      rows.has(dir.toLowerCase()) ||
      !/^(?:(?:apps|infra|packages|clients|projects|experiments)\/)?[a-z0-9_-]+$/.test(dir) ||
      !Array.isArray(entry) ||
      (entry[2] !== undefined && typeof entry[2] !== "string") ||
      (entry[3] !== undefined && !["active", "archived", "paused"].includes(entry[3])) ||
      (entry[4] !== undefined &&
        (!entry[4] ||
          typeof entry[4] !== "object" ||
          Array.isArray(entry[4]) ||
          typeof entry[4].description !== "string" ||
          typeof entry[4].deployable !== "boolean" ||
          typeof entry[4].domain !== "string" ||
          !Array.isArray(entry[4].todos) ||
          !entry[4].todos.every((t) => typeof t === "string"))) ||
      ![0, 1, 2].includes(entry[0]) ||
      typeof entry[1] !== "string" ||
      !entry[1].trim()
    ) {
      errors.push("登记格式错误 " + dir);
      continue;
    }
    if (
      dir.split("/").some(
        (_, i, parts) =>
          !fs
            .lstatSync(path.join(root, ...parts.slice(0, i + 1)), {
              throwIfNoEntry: false,
            })
            ?.isDirectory(),
      )
    ) {
      errors.push("目录缺失或为链接 " + dir);
      continue;
    }
    add(dir, ...entry);
  }
  function discover(prefix = "") {
    for (const child of fs.readdirSync(path.join(root, prefix), {
      withFileTypes: true,
    })) {
      if (!child.isDirectory() || child.name.startsWith(".")) continue;
      const dir = prefix + child.name;
      if (fs.existsSync(path.join(root, dir, ".git"))) errors.push("发现独立 Git " + dir);
      if (["apps", "infra", "projects", "experiments", "packages", "clients"].includes(dir)) {
        discover(dir + "/");
        continue;
      }
      if (dir === "archive" || dir === "nginx-generated") continue;
      if (!rows.has(dir) && !["node_modules", "target", "dist", "build"].includes(child.name)) {
        add(dir, 2, "待登记", "待登记", "discovered");
        errors.push("未登记目录 " + dir);
      }
    }
  }
  discover();
  const identities = new Map();
  for (const row of rows.values()) {
    if (row.dir === ".") continue;
    const manifest = path.join(root, row.dir, "package.json");
    const info = fs.lstatSync(manifest, { throwIfNoEntry: false });
    if (!info?.isFile() || info.size > 524288) continue;
    try {
      const name = JSON.parse(fs.readFileSync(manifest, "utf8")).name;
      if (typeof name !== "string" || !name) continue;
      if (identities.has(name)) errors.push("重复包名 " + identities.get(name) + " / " + row.dir);
      else identities.set(name, row.dir);
    } catch {
      if (!detailed) errors.push("无法解析 " + row.dir + "/package.json");
    }
  }
  if (!detailed) {
    const skip = new Set(["node_modules", "target", "dist", "build", "coverage", "vendor", "out"]);
    function inspect(dir) {
      for (const entry of fs.readdirSync(path.join(root, dir), {
        withFileTypes: true,
      })) {
        if (entry.name === ".git") {
          const message = "发现独立 Git " + dir;
          if (!errors.includes(message)) errors.push(message);
        } else if (entry.isDirectory() && !entry.name.startsWith(".") && !skip.has(entry.name)) {
          inspect(dir + "/" + entry.name);
        }
      }
    }
    for (const row of rows.values()) if (row.dir !== ".") inspect(row.dir);
  }
  // --no-renames makes both sides of a cross-project move visible.
  for (const record of status.split("\0").filter(Boolean)) {
    const file = record.slice(3);
    const dir = file.includes("/") ? file.split("/")[0] : ".";
    const row = rows.get(file.split("/").slice(0, 2).join("/")) ?? rows.get(dir) ?? rows.get(".");
    row.changes++;
    if (detailed) row.files.push({ path: file, status: record.slice(0, 2) });
  }
  return {
    rows: [...rows.values()].sort((a, b) => a.priority - b.priority),
    errors,
  };
}

if (require.main === module) {
  const root = path.resolve(__dirname, "..");
  const args = process.argv.slice(2);
  const status = execFileSync(
    "git",
    ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"],
    { cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  );
  const { rows, errors } = inventory(root, require("../projects.json"), status);
  const visible = args.includes("--changed") ? rows.filter((row) => row.changes) : rows;
  if (args.includes("--json")) console.log(JSON.stringify({ rows: visible, errors }, null, 2));
  else {
    console.log("优先级  目录                    变更文件  用途");
    for (const row of visible)
      console.log(
        "P" +
          row.priority +
          "      " +
          row.dir.padEnd(24) +
          String(row.changes).padStart(4) +
          "      " +
          row.name,
      );
    if (!visible.length) console.log("工作区干净");
    for (const error of errors) console.error(error);
  }
  if (args.includes("--check") && errors.length) process.exitCode = 1;
}

module.exports = { inventory };
