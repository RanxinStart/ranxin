import { readRegistry, writeRegistry } from "../workbench/server/src/modules/registry/service.ts";
import { canonicalPath, legacyPath } from "./layout.mjs";
import { spawnSync } from "node:child_process";
import { compare, snapshot } from "../workbench/server/src/modules/baselines/service.ts";
import {
  existsSync,
  writeFileSync,
  readFileSync,
  renameSync,
  mkdirSync,
  lstatSync,
  readdirSync,
  unlinkSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { commands, validCwd, commandEnv } from "./engineering.mts";
import { projectMap } from "../workbench/server/src/modules/map/service";
const root = resolve(import.meta.dir, "..");
const [op, id = "", value = ""] = process.argv.slice(2);
const file = join(root, "projects.json");
const catalog = JSON.parse(readFileSync(file, "utf8"));
const map = await projectMap(root);
const names = Object.keys(catalog);
const relative = id
  .replaceAll("\\", "/")
  .replace(/^\.\//, "")
  .replace(root.replaceAll("\\", "/") + "/", "");
const alias = names.find((key) =>
  [
    key,
    legacyPath(key),
    legacyPath(key).replace(/^ranxin-(?:agent-)?/, ""),
    key.split("/").at(-1),
  ].includes(id),
);
const dir =
  alias ??
  (op === "context"
    ? (names.find((key) => canonicalPath(relative.toLowerCase()).startsWith(key + "/")) ??
      ([".", "README.md", "AGENTS.md", "projects.json", "package.json"].includes(relative)
        ? "."
        : undefined))
    : undefined);
const changed = map.nodes.filter((n) => n.changes).map((n) => n.dir);
function save(path: string, data: unknown) {
  const tmp = path + "." + process.pid + ".tmp";
  writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
  renameSync(tmp, path);
}
async function insights() {
  const { analyze } = await import("../workbench/server/src/modules/insights/mod");
  return analyze(root);
}
function run(key: string, action: string) {
  const steps = commands(root, key)[action];
  if (!Array.isArray(steps) || !steps.length)
    throw new Error("该项目没有此命令 " + key + " " + action);
  for (const step of steps) {
    const [exe, ...args] = step.args;
    console.log(step.cwd, step.args.join(" "));
    const result = spawnSync(exe, args, {
      cwd: validCwd(root, step.cwd),
      stdio: "inherit",
      shell: false,
      env: commandEnv(),
    });
    if (result.error || result.status !== 0) {
      process.exitCode = 1;
      break;
    }
  }
}
if (op === "context" && id && id !== "--changed" && !dir)
  throw new Error("未匹配项目，请检查文件路径或项目名");
if (op === "state" && dir && ["active", "paused", "archived"].includes(value)) {
  const { revision, entries } = readRegistry(root);
  writeRegistry(root, {
    revision,
    action: "edit",
    entry: { ...entries.find((e) => e.dir === dir), state: value },
  });
  console.log(dir, value);
} else if (["register", "new"].includes(op) && value) {
  const { revision } = readRegistry(root);
  const category =
    (
      {
        clients: "客户端",
        packages: "开发包",
        experiments: "实验项目",
        projects: "独立项目",
      } as Record<string, string>
    )[id.split("/")[0]!] ?? "独立项目";
  writeRegistry(root, {
    revision,
    action: op === "new" ? "create" : "register",
    entry: {
      dir: id,
      name: value,
      category,
      priority: id.startsWith("experiments/") ? 2 : 1,
      state: "active",
      description: "",
      domain: "",
      deployable: false,
      todos: [],
    },
  });
  console.log(id, value);
} else if (["begin", "report", "snapshots", "remove"].includes(op)) {
  const name = id || "current";
  if (!/^[a-zA-Z0-9_-]{1,50}$/.test(name)) throw new Error("无效快照名");
  let store = root;
  for (const part of ["workbench", ".local", "workspace"]) {
    store = join(store, part);
    if (!existsSync(store)) mkdirSync(store);
    if (!lstatSync(store).isDirectory()) throw new Error("快照目录不能是链接");
  }
  const path = join(store, name + ".baseline.json");
  if (op === "begin") {
    const base = await snapshot(root);
    save(path, base);
    console.log(name, base.at, base.head, Object.keys(base.files).length);
  } else if (op === "snapshots")
    console.log(readdirSync(store).filter((p) => p.endsWith(".baseline.json")));
  else if (op === "remove") unlinkSync(path);
  else {
    const report = await compare(root, name, value);
    const { changes: _changes, ...summary } = report;
    console.log(JSON.stringify(summary, null, 2));
  }
} else if (op === "scan" || op === "context") {
  const lessons = "docs/troubleshooting/lessons-learned.md";
  const records = existsSync(join(root, lessons))
    ? readFileSync(join(root, lessons), "utf8").split(/\r?\n/)
    : [];
  console.log(
    JSON.stringify(
      map.nodes
        .filter((n) => !id || (id === "--changed" ? n.changes > 0 : n.dir === dir))
        .map((n) => {
          const rules = new Set([
            "AGENTS.md",
            ...(n.dir === "." ? [] : [n.dir + "/AGENTS.md"]),
            "docs/troubleshooting/lessons-learned.md",
          ]);
          if (n.stack.includes("Compose"))
            for (const doc of ["architecture", "docker架构标准", "unified-auth"])
              rules.add("docs/standards/" + doc + ".md");
          if (n.stack.some((t) => ["Vue", "React", "Tauri"].includes(t)))
            rules.add("docs/preferences/frontend.md");
          if (legacyPath(n.dir) === "ranxin-data")
            rules.add("docs/standards/database-migrations.md");
          if (relative.includes("mcp")) rules.add("docs/standards/mcp-service.md");
          if (/auth|login/.test(relative)) rules.add("docs/standards/unified-auth.md");
          if (/package\.json|Cargo\.toml/.test(relative))
            rules.add("docs/standards/dependency-allowlist.md");
          if (/\/web\/|\/server\//.test(relative))
            rules.add("docs/standards/backend-frontend-structure.md");
          const history =
            n.dir === "."
              ? []
              : records
                  .flatMap((line, i) =>
                    line.includes(n.dir + "/") || line.includes("`" + n.dir + "`")
                      ? [lessons + "#L" + (i + 1)]
                      : [],
                  )
                  .slice(0, 8);
          return {
            ...n,
            history,
            files: undefined,
            commands: commands(root, n.dir),
            rules: [...rules].filter((f) => existsSync(join(root, f))),
          };
        }),
      null,
      2,
    ),
  );
} else if (op === "graph" || op === "health") {
  const data = await insights();
  console.log(
    JSON.stringify(
      op === "graph"
        ? { nodes: data.nodes, edges: data.edges }
        : { findings: data.findings, coverage: data.coverage },
      null,
      2,
    ),
  );
  if (
    op === "health" &&
    data.findings.some((f) => f.severity === "error" && f.confidence === "declared")
  )
    process.exitCode = 1;
} else if (op === "changed") {
  const targets = new Set(changed);
  if (id === "--related") {
    const data = await insights(),
      owners = new Map(data.nodes.map((n) => [n.id, n.project]));
    for (let size = -1; size !== targets.size; ) {
      size = targets.size;
      for (const edge of data.edges) {
        const from = owners.get(edge.from),
          to = owners.get(edge.to);
        if (from && to && targets.has(to)) targets.add(from);
      }
    }
  }
  if (targets.delete(".")) targets.add("scripts");
  for (const key of targets) {
    if (!catalog[key] || catalog[key]?.[3] === "archived") continue;
    if (!commands(root, key).check?.length) {
      console.warn(key, "未提供检查脚本，仅校验项目登记");
      targets.add("scripts");
      continue;
    }
    run(key, "check");
  }
} else if (dir && ["dev", "build", "test", "check"].includes(op)) {
  run(dir, op);
} else throw new Error("请检查操作、项目或状态。项目列表见 bun run project:list");
