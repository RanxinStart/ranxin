import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import type { GitPushResult, GitPushState } from "../../../../shared/git-push.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { assertLocalOrigin, type Route, readJsonBody } from "../../router.ts";

const exec = promisify(execFile);
const safeName = (name: string) => /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(name);
const sha = (value: string) => /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);

export function gitPushRoutes(root: string): Route[] {
  let busy = false;
  const git = async (args: string[], push = false) =>
    (
      await exec("git", args, {
        cwd: root,
        windowsHide: true,
        timeout: push ? 120000 : 15000,
        maxBuffer: 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" },
      })
    ).stdout.trim();

  async function state(): Promise<GitPushState> {
    const [branch, commit, names] = await Promise.all([
      git(["symbolic-ref", "--quiet", "HEAD"])
        .then((ref) => (ref.startsWith("refs/heads/") ? ref.slice(11) : ""))
        .catch(() => ""),
      git(["rev-parse", "--verify", "HEAD"]).catch(() => ""),
      git(["remote"]),
    ]);
    const rows = await Promise.all(
      names
        .split(/\r?\n/)
        .filter(Boolean)
        .map(async (name) => {
          // Keep URLs and config private; their fingerprint detects destination changes while confirming.
          if (!safeName(name)) return { name, available: false, fingerprint: "" };
          try {
            const urls = await git(["remote", "get-url", "--push", "--all", name]);
            const mirror = await git([
              "config",
              "--bool",
              "--get",
              "remote." + name + ".mirror",
            ]).catch((error: { code?: unknown }) => {
              if (error.code === 1) return "false";
              throw error;
            });
            return {
              name,
              available: !!urls && mirror !== "true",
              fingerprint: createHash("sha256")
                .update(JSON.stringify([urls, mirror]))
                .digest("hex"),
            };
          } catch {
            return { name, available: false, fingerprint: "" };
          }
        }),
    );
    const revision = createHash("sha256")
      .update(JSON.stringify([branch, commit, rows]))
      .digest("hex");
    return {
      branch: branch || null,
      commit: sha(commit) ? commit : null,
      remotes: rows.map(({ name, available }) => ({ name, available })),
      revision,
      busy,
    };
  }
  return [
    {
      method: "GET",
      segments: ["api", "git", "push"],
      handler: async () => {
        try {
          return jsonResult(await state());
        } catch {
          throw new AppError(503, "无法读取当前仓库的推送目标");
        }
      },
    },
    {
      method: "POST",
      segments: ["api", "git", "push"],
      handler: async ({ req }) => {
        assertLocalOrigin(req);
        if (
          req.headers.origin !== "http://" + req.headers.host ||
          req.headers["x-ranxin-action"] !== "git-push" ||
          (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")
        )
          throw new AppError(403, "仅允许用户从同源工作台确认推送");
        const body = await readJsonBody(req, 4096);
        if (
          !body ||
          typeof body !== "object" ||
          !("revision" in body) ||
          !("remote" in body) ||
          Object.keys(body).length !== 2 ||
          typeof body.revision !== "string" ||
          !/^[a-f0-9]{64}$/.test(body.revision) ||
          !(body.remote === null || (typeof body.remote === "string" && safeName(body.remote)))
        )
          throw new AppError(400, "无效的推送确认");
        if (busy) throw new AppError(409, "已有推送执行中");
        busy = true;
        try {
          const selected = await state();
          if (selected.revision !== body.revision)
            throw new AppError(409, "分支、提交或远端已改变，请刷新后重新确认");
          if (!selected.branch || !selected.commit)
            throw new AppError(409, "当前没有可推送的本地分支提交");
          const targets =
            body.remote === null
              ? selected.remotes
              : selected.remotes.filter((row) => row.name === body.remote);
          if (!targets.length) throw new AppError(400, "没有对应的已配置 remote");
          const results: GitPushResult[] = [];
          for (const target of targets) {
            let result: GitPushResult;
            if (!target.available) {
              result = {
                remote: target.name,
                status: "unavailable",
                message: "未配置有效推送地址或使用镜像模式",
              };
            } else if ((await state()).revision !== selected.revision) {
              result = {
                remote: target.name,
                status: "unavailable",
                message: "本地分支或远端配置已改变，需重新确认",
              };
            } else {
              // Explicit commit and full destination ref: no tags, other branches, force, or submodule recursion.
              const ref = "refs/heads/" + selected.branch;
              console.info(
                JSON.stringify({
                  action: "git-push",
                  phase: "start",
                  remote: target.name,
                  branch: selected.branch,
                  commit: selected.commit,
                }),
              );
              try {
                await git(
                  [
                    "push",
                    "--porcelain",
                    "--no-force",
                    "--no-follow-tags",
                    "--recurse-submodules=no",
                    "--",
                    target.name,
                    selected.commit + ":" + ref,
                  ],
                  true,
                );
                result = { remote: target.name, status: "success", message: "推送成功或已是最新" };
              } catch (error) {
                const exit = error as { code?: unknown; killed?: boolean };
                result =
                  typeof exit.code === "number" && !exit.killed
                    ? {
                        remote: target.name,
                        status: "rejected",
                        message:
                          "Git 返回失败，请检查远端权限、分支状态或网络；若有多个推送地址可能部分成功",
                      }
                    : {
                        remote: target.name,
                        status: "unconfirmed",
                        message: "推送超时或连接中断，结果未知，请先检查远端",
                      };
              }
            }
            console.info(
              JSON.stringify({
                action: "git-push",
                phase: "result",
                remote: result.remote,
                branch: selected.branch,
                commit: selected.commit,
                status: result.status,
              }),
            );
            results.push(result);
          }
          return jsonResult({ results });
        } finally {
          busy = false;
        }
      },
    },
  ];
}
