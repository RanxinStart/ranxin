import { spawnSync } from "node:child_process";
import { lstatSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { compare } from "../workbench/server/src/modules/baselines/service.ts";
import { commands, commandEnv, validCwd, type Step } from "./engineering.mts";
import { canonicalPath } from "./layout.mjs";

// The CLI runs in Bun. The repository tooling only installs Node's ambient types.
declare const Bun: { which(name: string, options: { PATH?: string }): string | null };

type Graph = {
  nodes: { id: string; project: string }[];
  edges: { from: string; to: string }[];
};
type Catalog = Record<string, unknown[]>;
type Status = "planned" | "uncovered" | "unavailable" | "passed" | "failed";
type Check = {
  project: string;
  status: Status;
  reason: string;
  step?: Step;
  exitCode?: number | null;
};
type Scope = {
  files: string[];
  source: string;
  from?: string;
  to?: string;
  limitations?: string[];
};

export function options(args: string[]) {
  const { values } = parseArgs({
    args: args[0] === "--" ? args.slice(1) : args,
    options: {
      since: { type: "string" },
      base: { type: "string" },
      head: { type: "string" },
      plan: { type: "boolean" },
      json: { type: "boolean" },
      strict: { type: "boolean" },
      related: { type: "boolean" },
    },
  });
  for (const key of ["since", "base", "head"] as const) {
    const value = values[key];
    if (value !== undefined && (!value.trim() || value.startsWith("-")))
      throw new Error("无效参数 --" + key);
  }
  if (values.head && !values.base) throw new Error("--head 需要 --base");
  if (values.since && values.base) throw new Error("--since 和 --base 只能选一种");
  return values;
}
type Options = ReturnType<typeof options>;

export async function changeScope(root: string, worktree: string[], opts: Options): Promise<Scope> {
  if (opts.since) {
    const { files, from, to, limitations } = await compare(root, opts.since);
    return { source: "baseline", files, from, to, limitations };
  }
  if (!opts.base) return { source: "worktree", files: worktree };
  function git(...args: string[]) {
    const result = spawnSync("git", args, {
      cwd: root,
      encoding: "utf8",
      timeout: 30000,
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
    });
    if (result.status !== 0) throw new Error("无法比较提交，请确认基准及目标提交在本地存在");
    return result.stdout;
  }
  const commit = (ref: string) =>
    git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}").trim();
  const from = commit(opts.base);
  const to = commit(opts.head ?? "HEAD");
  if (!opts.plan && (to !== commit("HEAD") || worktree.length))
    throw new Error("执行提交范围检查需要干净的目标 HEAD 检出，可使用 --plan 预览");
  // Disable rename detection to retain both owners of a move.
  const files = git("diff", "--no-renames", "--name-only", "-z", from, to, "--")
    .split("\0")
    .filter(Boolean);
  return {
    source: "commits",
    from,
    to,
    files,
    limitations: ["项目登记、依赖与可用命令来自当前检出。"],
  };
}

export function relatedProjects(targets: Set<string>, graph: Graph) {
  const owners = new Map(graph.nodes.map((n) => [n.id, n.project]));
  for (let size = -1; size !== targets.size; ) {
    size = targets.size;
    for (const edge of graph.edges) {
      const from = owners.get(edge.from);
      const to = owners.get(edge.to);
      if (from && to && targets.has(to)) targets.add(from);
    }
  }
}

export function buildPlan(root: string, catalog: Catalog, files: string[], graph?: Graph) {
  const byProject = new Map<string, string[]>();
  const names = Object.keys(catalog);
  for (const raw of files) {
    const file = canonicalPath(raw).replace(/^archive\/(?=v4\/|README\.md$)/, "docs/archive/");
    const dir =
      names.find((p) => file.startsWith(p + "/")) ??
      names.find((p) => raw.startsWith(p + "/")) ??
      ".";
    if (!byProject.has(dir)) byProject.set(dir, []);
    byProject.get(dir)!.push(file);
  }
  const targets = new Set(byProject.keys());
  if (graph) relatedProjects(targets, graph);
  const checks: Check[] = [];
  function add(project: string, reason: string, step: Step) {
    if (
      checks.some(
        (c) => c.step?.cwd === step.cwd && c.step.args.join("\0") === step.args.join("\0"),
      )
    )
      return;
    checks.push({ project, step, reason, status: "planned" });
  }
  function rootCheck(project: string, reason: string, script: string) {
    add(project, reason, { cwd: ".", args: ["bun", "run", script] });
  }
  function missing(project: string, reason: string) {
    checks.push({ project, status: "uncovered", reason });
  }
  if (files.some((f) => /(^|\/)AGENTS(\.override)?\.md$/i.test(f)))
    rootCheck("docs", "AI 规则变更", "rules:check");
  for (const dir of targets) {
    const paths = byProject.get(dir) ?? [];
    const reason = paths.length ? "直接改动" : "反向依赖";
    if (dir === ".") {
      rootCheck("scripts", "根配置与登记", "project:check");
      if (paths.some((p) => p.includes("/") || /\.(rs|js|ts|py|go|java|vue)$/i.test(p)))
        missing(dir, "未登记路径缺少专项检查");
      continue;
    }
    if (!Object.hasOwn(catalog, dir) || catalog[dir]?.[3] === "archived") {
      missing(dir, "项目未登记或已归档");
      continue;
    }
    if (dir === "workbench" && paths.some((p) => p.startsWith("workbench/projects/"))) {
      rootCheck(dir, "创作内容完整性", "workbench:check");
      if (paths.every((p) => p.startsWith("workbench/projects/"))) continue;
    }
    const actions = commands(root, dir);
    const native = actions["native:check"] ?? [];
    const tauri = dir + "/src-tauri/";
    const rust = paths.filter((p) => p.startsWith(tauri));
    const other = paths.filter((p) => !p.startsWith(tauri));
    if (rust.length && !native.length) missing(dir, "缺少 Tauri 原生检查");
    if (rust.length || !paths.length) for (const step of native) add(dir, reason + " · 原生", step);
    // Some native plugins are independent Cargo projects outside src-tauri.
    const crates = new Set<string>();
    const general = other.filter((path) => {
      const crate = path.slice(dir.length + 1).match(/^plugins\/[\w-]+\//)?.[0];
      if (!crate) return true;
      const cwd = dir + "/" + crate.slice(0, -1);
      if (!lstatSync(join(root, cwd, "Cargo.toml"), { throwIfNoEntry: false })?.isFile()) {
        if (/(\.rs|Cargo\.toml|Cargo\.lock)$/.test(path)) missing(cwd, "缺少插件原生清单");
        return true;
      }
      validCwd(root, cwd);
      crates.add(cwd);
      return false;
    });
    for (const cwd of crates) add(dir, "原生插件", { cwd, args: ["cargo", "check", "--locked"] });
    if (paths.length && !general.length) continue;
    const steps = (actions.check ?? []).filter((step) => !native.includes(step));
    if (!steps.length && (general.length || !native.length)) missing(dir, "未配置检查命令");
    for (const step of steps) add(dir, reason, step);
    if (dir === "scripts") {
      rootCheck(dir, "项目登记测试", "project:test");
      rootCheck(dir, "工作区工具", "workspace:test");
    }
  }
  if (checks.some((c) => c.status === "uncovered"))
    rootCheck("scripts", "补充登记检查", "project:check");
  return checks;
}

export function runChecks(
  root: string,
  checks: Check[],
  opts: Options,
  platform = process.platform,
) {
  const env = commandEnv();
  for (const check of checks) {
    const step = check.step;
    if (!step || check.status !== "planned") continue;
    const [exe, ...args] = step.args;
    const missingTool = [exe, ...(args.includes("native:check") ? ["cargo"] : [])].find(
      (tool) => !Bun.which(tool!, { PATH: env.PATH ?? env.Path }),
    );
    if (step.platforms && !step.platforms.includes(platform)) {
      check.status = "unavailable";
      check.reason += " · 不支持平台 " + platform;
    } else if (missingTool) {
      check.status = "unavailable";
      check.reason += " · 缺少命令 " + missingTool;
    } else if (!opts.plan) {
      if (!opts.json) console.log(step.cwd, step.args.join(" "));
      const result = spawnSync(exe!, args, {
        cwd: validCwd(root, step.cwd),
        env,
        shell: false,
        stdio: opts.json ? "ignore" : "inherit",
      });
      check.exitCode = result.status;
      const error = result.error as NodeJS.ErrnoException | undefined;
      check.status =
        error?.code === "ENOENT" ? "unavailable" : result.status === 0 ? "passed" : "failed";
      if (error) check.reason += " · " + (error.code ?? "命令执行异常");
    }
  }
  const failed = checks.some((c) => c.status === "failed");
  const partial = checks.some((c) => c.status === "uncovered" || c.status === "unavailable");
  const status = failed
    ? "failed"
    : partial
      ? "partial"
      : !checks.length
        ? "no-changes"
        : opts.plan
          ? "planned"
          : "passed";
  return { status, exitCode: failed || (opts.strict && partial) ? 1 : 0, checks };
}

export async function checkChanged(
  root: string,
  catalog: Catalog,
  worktree: string[],
  args: string[],
  insights: () => Promise<Graph>,
) {
  try {
    const opts = options(args);
    const { files, ...scope } = await changeScope(root, worktree, opts);
    const graph = opts.related && files.length ? await insights() : undefined;
    const result = runChecks(root, buildPlan(root, catalog, files, graph), opts);
    if (opts.json)
      console.log(JSON.stringify({ ...scope, fileCount: files.length, ...result }, null, 2));
    else {
      for (const limitation of scope.limitations ?? []) console.log(limitation);
      for (const { project, step, status, reason } of result.checks)
        console.log(status, project, reason, step?.cwd ?? "", step?.args.join(" ") ?? "");
      console.log(scope.source, files.length, "个变更路径", result.status);
    }
    process.exitCode = result.exitCode;
  } catch (error) {
    const message = error instanceof Error ? error.message : "检查计划异常";
    if (args.includes("--json"))
      console.log(JSON.stringify({ status: "error", exitCode: 1, message }));
    else console.error(message);
    process.exitCode = 1;
  }
}
