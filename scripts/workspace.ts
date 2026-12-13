import { spawnSync, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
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
const store = join(root, ".tmp-workspace");
const file = join(root, "projects.json");
const catalog = JSON.parse(readFileSync(file, "utf8"));
const map = await projectMap(root);
const names = Object.keys(catalog);
const dir = names.find(
  (key) =>
    key === id || key === "ranxin-" + id || key === "ranxin-agent-" + id || key.endsWith("/" + id),
);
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
function git(...args: string[]) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
}
function snapshot() {
  const files: Record<string, string> = Object.create(null);
  for (const name of git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split(
    "\0",
  )) {
    if (!name || /(^|\/)\.|secret|credential|\.pem$|\.key$/i.test(name)) continue;
    const path = join(root, name),
      st = lstatSync(path, { throwIfNoEntry: false });
    if (!st?.isFile()) continue;
    files[name] =
      st.size > 2e6
        ? st.size + ":" + st.mtimeMs
        : createHash("sha256").update(readFileSync(path)).digest("hex");
  }
  return { at: new Date().toISOString(), head: git("rev-parse", "HEAD").trim(), files };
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
if (op === "state" && dir && ["active", "paused", "archived"].includes(value)) {
  catalog[dir][2] ??= "工程";
  catalog[dir][3] = value;
  save(file, catalog);
  console.log(dir, value);
} else if (op === "register" && /^(?:clients|packages)\/[a-z0-9-]+$/.test(id) && !dir && value) {
  validCwd(root, id);
  if (existsSync(join(root, id, ".git"))) throw new Error("请先核对独立 Git");
  catalog[id] = [1, value, id.startsWith("clients/") ? "客户端" : "开发包"];
  save(file, catalog);
} else if (["begin", "report", "snapshots", "remove"].includes(op)) {
  const name = id || "current";
  if (!/^[a-zA-Z0-9_-]{1,50}$/.test(name)) throw new Error("无效快照名");
  mkdirSync(store, { recursive: true });
  if (!lstatSync(store).isDirectory()) throw new Error("快照目录不能是链接");
  const path = join(store, name + ".baseline.json");
  if (op === "begin") {
    const base = snapshot();
    save(path, base);
    console.log(name, base.at, base.head, Object.keys(base.files).length);
  } else if (op === "snapshots")
    console.log(readdirSync(store).filter((p) => p.endsWith(".baseline.json")));
  else if (op === "remove") unlinkSync(path);
  else {
    if (!lstatSync(path).isFile()) throw new Error("快照必须是普通文件");
    const old = JSON.parse(readFileSync(path, "utf8")),
      now = snapshot();
    const files = [...new Set([...Object.keys(old.files), ...Object.keys(now.files)])].filter(
      (p) => old.files[p] !== now.files[p],
    );
    const affected = map.nodes
      .filter((n) =>
        files.some((f) => (n.dir === "." ? !f.includes("/") : f.startsWith(n.dir + "/"))),
      )
      .map((n) => n.dir);
    const report = {
      since: old.at,
      from: old.head,
      to: now.head,
      affected,
      files,
      checks: affected.filter((n) => n !== ".").map((n) => "bun run check " + n),
    };
    console.log(JSON.stringify(report, null, 2));
  }
} else if (op === "scan" || op === "context") {
  console.log(
    JSON.stringify(
      map.nodes
        .filter((n) => !id || n.dir === dir)
        .map((n) => {
          const rules = new Set([
            "AGENTS.md",
            n.dir + "/AGENTS.md",
            "docs/troubleshooting/lessons-learned.md",
          ]);
          if (n.stack.includes("Compose"))
            for (const doc of ["architecture", "docker架构标准", "unified-auth"])
              rules.add("docs/standards/" + doc + ".md");
          if (n.stack.some((t) => ["Vue", "React", "Tauri"].includes(t)))
            rules.add("docs/preferences/frontend.md");
          if (n.dir === "ranxin-data") rules.add("docs/standards/database-migrations.md");
          return {
            ...n,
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
  for (const key of targets) {
    if (key === ".") {
      run("scripts", "check");
      continue;
    }
    if (!catalog[key] || catalog[key]?.[3] === "archived") continue;
    run(key, "check");
  }
} else if (dir && ["dev", "build", "test", "check"].includes(op)) {
  run(dir, op);
} else throw new Error("请检查操作、项目或状态。项目列表见 bun run project:list");
