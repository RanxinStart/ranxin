import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  buildPlan,
  changeScope,
  options,
  runChecks,
  taskEvidence,
  type Check,
} from "./check-plan.ts";
import { importCheckResult, saveCheckResult, type CheckResult } from "./check-results.mts";
import { commandEnv, validCwd } from "./engineering.mts";

// Only toolchain paths reach package scripts. No hosting tokens or user-supplied command strings.
export function isolatedEnv() {
  const env: NodeJS.ProcessEnv = { CI: "true", GIT_TERMINAL_PROMPT: "0" };
  for (const [key, value] of Object.entries(commandEnv())) {
    if (
      /^(path|home|userprofile|systemroot|windir|comspec|pathext|temp|tmp|tmpdir|appdata|localappdata|cargo_home|rustup_home|lang|lc_all)$/i.test(
        key,
      )
    )
      env[key] = value;
  }
  return env;
}

const regular = (file: string) => lstatSync(file, { throwIfNoEntry: false })?.isFile();

function prepare(root: string, checks: Check[], install: boolean, env: NodeJS.ProcessEnv) {
  const seen = new Map<string, string>();
  for (const check of checks) {
    const step = check.step;
    if (!step || step.args[0] === "cargo" || step.args.includes("native:check")) continue;
    const dir = step.args.includes("workspace:test") ? "workbench" : step.cwd;
    if (dir === ".") continue;
    const cwd = validCwd(root, dir);
    if (!seen.has(dir)) {
      const manifest = join(cwd, "package.json");
      if (!regular(manifest)) throw new Error("缺少项目清单");
      const pkg = JSON.parse(readFileSync(manifest, "utf8"));
      let issue = "";
      if (Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length) {
        const local = lstatSync(join(cwd, "node_modules"), { throwIfNoEntry: false });
        if (local && !local.isDirectory()) throw new Error("依赖目录不能为链接");
        if (install) {
          const command = regular(join(cwd, "bun.lock"))
            ? ["bun", "install", "--frozen-lockfile"]
            : regular(join(cwd, "package-lock.json"))
              ? ["npm", "ci"]
              : regular(join(cwd, "pnpm-lock.yaml"))
                ? ["pnpm", "install", "--frozen-lockfile"]
                : null;
          if (!command) issue = "缺少锁文件";
          else {
            const result = spawnSync(command[0]!, [...command.slice(1), "--ignore-scripts"], {
              cwd,
              env,
              timeout: 600000,
              shell: false,
              stdio: "ignore",
            });
            if (result.status !== 0) issue = result.error ? "缺少工具" : "锁定依赖安装失败";
          }
        } else if (!local) issue = "缺少本地依赖";
      }
      seen.set(dir, issue);
    }
    const issue = seen.get(dir);
    if (issue) {
      check.status = "unavailable";
      check.reason = issue;
    }
  }
}

function git(root: string, ...args: string[]) {
  return spawnSync("git", args, {
    cwd: root,
    windowsHide: true,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    timeout: 60000,
    env: isolatedEnv(),
  });
}

function cnbRange(root: string, before: string, head: string) {
  const sha = /^[0-9a-f]{40}$/;
  if (!sha.test(before) || !sha.test(head) || /^0+$/.test(head)) throw new Error("无效的推送范围");
  if (!/^0+$/.test(before) && git(root, "cat-file", "-e", before + "^{commit}").status !== 0) {
    // Shallow clones may not contain the pre-push tip. Never guess HEAD~1 or run a ref as a command.
    const remote = git(root, "remote", "get-url", "origin");
    if (
      remote.status !== 0 ||
      !/^(?:https:\/\/(?:[^/@\s]+@)?cnb\.cool\/|git@cnb\.cool:)/i.test(remote.stdout)
    )
      throw new Error("无法确定可信远端");
    if (git(root, "fetch", "--no-tags", "--depth=1", "origin", before).status !== 0)
      throw new Error("推送基准不可用");
  }
  return { base: before, head };
}

export async function runCI(
  root: string,
  argv: string[],
  event = process.env,
): Promise<CheckResult> {
  const hosted = argv.includes("--cnb");
  let baseline: string | undefined;
  let from: string | undefined;
  let to: string | undefined;
  let fileCount = 0;
  let errorCode: CheckResult["errorCode"] = "invalid-scope";
  const origin = hosted ? "cnb" : "local";
  try {
    const args = argv.filter((arg) => !["--install", "--cnb"].includes(arg));
    if (hosted && args.length) throw new Error("推送范围不能覆盖");
    if (
      hosted &&
      /^[0-9a-f]{40}$/.test(event.CNB_BEFORE_SHA ?? "") &&
      /^[0-9a-f]{40}$/.test(event.CNB_COMMIT ?? "")
    )
      errorCode = "unavailable-base";
    const opts: ReturnType<typeof options> = hosted
      ? cnbRange(root, event.CNB_BEFORE_SHA ?? "", event.CNB_COMMIT ?? "")
      : options(args);
    if (opts.plan || (!opts.base && !opts.since)) throw new Error("需要指定基线或提交范围");
    if (opts.since && /^[a-zA-Z0-9_-]{1,50}$/.test(opts.since)) baseline = opts.since;
    const status = git(
      root,
      "status",
      "--porcelain=v1",
      "-z",
      "--no-renames",
      "--untracked-files=all",
    );
    if (status.status !== 0) throw new Error("无法读取工作区");
    errorCode = opts.base && status.stdout ? "dirty-checkout" : "unavailable-base";
    const scope = await changeScope(
      root,
      status.stdout.split("\0").filter(Boolean),
      opts,
      hosted && /^0+$/.test(opts.base!),
    );
    from = scope.from;
    to = scope.to;
    fileCount = scope.files.length;
    errorCode = "check-setup";
    const catalog = JSON.parse(readFileSync(join(root, "projects.json"), "utf8"));
    const graph =
      opts.related && fileCount
        ? await (await import("../workbench/server/src/modules/insights/mod.ts")).analyze(root)
        : undefined;
    const checks = buildPlan(root, catalog, scope.files, graph);
    const evidence = await taskEvidence(root, catalog, scope.files, baseline);
    const env = isolatedEnv();
    prepare(root, checks, argv.includes("--install"), env);
    const result = runChecks(root, checks, { strict: true, json: true }, process.platform, env);
    if (result.status === "planned") throw new Error("未执行检查");
    return saveCheckResult(root, {
      origin,
      source: scope.source,
      baseline,
      from,
      to,
      fileCount,
      status: result.status,
      exitCode: result.exitCode,
      checks: result.checks,
      evidence: evidence?.(result.checks),
    });
  } catch {
    return saveCheckResult(root, {
      origin,
      source: baseline ? "baseline" : "commits",
      baseline,
      from,
      to,
      fileCount,
      status: "error",
      errorCode,
      exitCode: 1,
      checks: [],
    });
  }
}

if (import.meta.main) {
  const root = resolve(import.meta.dirname, "..");
  const args = process.argv.slice(2);
  try {
    const importing = args[0] === "--import";
    if (importing && args.length !== 2) throw new Error("需要一条检查记录 ID");
    const result = importing ? importCheckResult(root, args[1]!) : await runCI(root, args);
    console.log(JSON.stringify(result));
    process.exitCode = importing ? 0 : result.exitCode;
  } catch {
    console.log(
      JSON.stringify({
        status: "error",
        exitCode: 1,
        message: "检查记录无法安全读写，请核对目录、格式和 ID",
      }),
    );
    process.exitCode = 1;
  }
}
