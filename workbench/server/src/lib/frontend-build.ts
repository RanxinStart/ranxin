import { spawn } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { sourceFingerprint } from "../../../shared/runtime-version.ts";
import type { WorkbenchConfig } from "../config.ts";
import { requestPort } from "../desktop/port.ts";
import { AppError } from "../error.ts";
import { jsonResult } from "../http/response.ts";
import type { Route } from "../router.ts";
import { builtFrontend } from "./runtime-version.ts";

type Build = (out: string) => Promise<void>;

function runBuild(config: WorkbenchConfig, signal: AbortSignal): Build {
  return (out) =>
    new Promise((resolveBuild, reject) => {
      const child = spawn(
        process.execPath,
        ["run", "--cwd", join(config.root, "web"), "build", "--outDir", out],
        {
          cwd: config.root,
          shell: false,
          windowsHide: true,
          stdio: "ignore",
          signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
        },
      );
      child.once("error", reject);
      child.once("close", (code) => (code === 0 ? resolveBuild() : reject(Error("前端构建失败"))));
    });
}

// 入口最后替换。先保留存量哈希资源并补齐新版资源，构建失败不触碰旧入口。
export async function buildFrontend(config: WorkbenchConfig, build: Build) {
  const dist = config.webDist;
  const source = () => sourceFingerprint(config.root, config.repositoryRoot, "frontend");
  const before = source();
  if (!before) throw new AppError(409, "无法核验前端源码版本，未更新");
  const current = builtFrontend(dist);
  if (current?.source === before) return current;
  const stage = mkdtempSync(join(dirname(dist), ".refresh-build-"));
  try {
    await build(stage);
    const candidate = builtFrontend(stage);
    if (!candidate || candidate.source !== before || source() !== before)
      throw new AppError(409, "构建产物与当前源码不一致，请重试");
    mkdirSync(dist, { recursive: true });
    function publish(directory: string, target: string) {
      if (!lstatSync(target).isDirectory() || lstatSync(target).isSymbolicLink())
        throw Error("无效的构建目标");
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        if (directory === stage && entry.name === "index.html") continue;
        const from = join(directory, entry.name);
        const to = join(target, entry.name);
        if (entry.isDirectory()) {
          if (!existsSync(to)) mkdirSync(to);
          publish(from, to);
        } else if (entry.isFile()) {
          // 避免以截断写入方式覆盖仍在读取的资源，临时文件位于同一磁盘。
          const pending = join(stage, ".publish-file");
          copyFileSync(from, pending);
          renameSync(pending, to);
        } else {
          throw Error("无效的构建资源");
        }
      }
    }
    publish(stage, dist);
    if (source() !== before) throw new AppError(409, "构建期间源码发生变化，请重试");
    renameSync(join(stage, "index.html"), join(dist, "index.html"));
    return candidate;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(503, "前端构建失败，旧版入口已保留，请检查代码后重试");
  } finally {
    // stage 由 mkdtemp 在固定 dist 父目录创建，仅清理本次临时输出。
    if (dirname(resolve(stage)) === resolve(dirname(dist))) {
      try {
        rmSync(stage, { recursive: true, force: true });
      } catch {
        // 不把成功发布误报为失败；下次构建使用新的临时目录。
      }
    }
  }
}

export function frontendBuildRoutes(
  config: WorkbenchConfig,
  signal: AbortSignal,
  build = runBuild(config, signal),
): Route[] {
  if (
    config.desktopLaunch?.mode !== "built" ||
    resolve(config.root) !== resolve(config.repositoryRoot, "workbench") ||
    resolve(config.webDist) !== resolve(config.root, "web/dist")
  )
    return [];
  let building = false;
  return [
    {
      method: "POST",
      segments: ["api", "desktop", "build-frontend"],
      async handler({ req, url }) {
        const host = `127.0.0.1:${requestPort(req)}`;
        if (
          req.headers.host !== host ||
          req.headers.origin !== `http://${host}` ||
          req.headers["sec-fetch-site"] !== "same-origin" ||
          req.headers["sec-fetch-dest"] !== "empty" ||
          req.headers["x-ranxin-action"] !== "build-frontend"
        )
          throw new AppError(403, "仅工作台设置可构建前端");
        if (
          req.url !== url.pathname ||
          req.headers["transfer-encoding"] ||
          Number(req.headers["content-length"] ?? 0) !== 0
        )
          throw new AppError(400, "构建不接受参数、路径或命令");
        if (building) throw new AppError(409, "前端正在构建，请等待完成");
        building = true;
        try {
          return jsonResult({ ok: true, built: await buildFrontend(config, build) });
        } finally {
          building = false;
        }
      },
    },
  ];
}
