import { readRegistry, writeRegistry } from "../workbench/server/src/modules/registry/service.ts";
import { canonicalPath, legacyPath } from "./layout.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { runBaseline } from "./task-baselines.ts";
import { creativeTaskDir, resolveTaskContext } from "./task-context.ts";
import { checkChanged } from "./check-plan.ts";
import { resolve, join, relative as relativeTo, isAbsolute } from "node:path";
import { commands, validCwd, commandEnv } from "./engineering.mts";
import { projectMap } from "../workbench/server/src/modules/map/service";
const root = resolve(import.meta.dirname, "..");
const [op, id = "", value = ""] = process.argv.slice(2);
const file = join(root, "projects.json");
const catalog = JSON.parse(readFileSync(file, "utf8"));
const names = Object.keys(catalog);
const relative =
  relativeTo(root, resolve(root, id.replaceAll("\\", "/"))).replaceAll("\\", "/") || ".";
const alias = names.find((key) =>
  [
    key,
    legacyPath(key),
    legacyPath(key).replace(/^ranxin-(?:agent-)?/, ""),
    key.split("/").at(-1),
  ].includes(id),
);
const inside = !isAbsolute(relative) && relative !== ".." && !relative.startsWith("../");
const isCreative = creativeTaskDir(relative) !== undefined || relative === "workbench/projects";
if (op === "context" && inside && isCreative) {
  console.log(JSON.stringify(resolveTaskContext(root, [relative]), null, 2));
  process.exit(0);
}
const map = await projectMap(root);
const dir =
  alias ??
  (op === "context" && inside
    ? (names.find((key) => {
        const path = canonicalPath(relative.toLowerCase());
        return path === key || path.startsWith(key + "/");
      }) ??
      (existsSync(join(root, relative)) ||
      map.nodes.some((n) => n.files.some((f) => f.path === relative))
        ? "."
        : undefined))
    : undefined);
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
  await runBaseline(root, op, id, value);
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
          const paths =
            id === "--changed"
              ? n.files.map((f) => f.path)
              : [!id || alias ? n.dir : canonicalPath(relative)];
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
            ...resolveTaskContext(root, paths, n),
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
  const files = map.nodes.flatMap((n) => n.files.map((f) => f.path));
  await checkChanged(root, catalog, files, process.argv.slice(3), insights);
} else if (dir && ["dev", "build", "test", "check"].includes(op)) {
  run(dir, op);
} else throw new Error("请检查操作、项目或状态。项目列表见 bun run project:list");
