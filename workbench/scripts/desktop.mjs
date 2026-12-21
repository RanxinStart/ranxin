import { spawnSync } from "node:child_process";
import { copyFileSync, renameSync, rmSync } from "node:fs";
import { createConnection } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { desktopProfile } from "../shared/desktop-profile.ts";

import { DESKTOP_PORT } from "../shared/ports.ts";

export { desktopProfile };

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const target = join(root, "src-tauri", "target");

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: root,
    env: { ...process.env, RANXIN_BUN_EXE: process.execPath },
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args[0]} 失败，已停止构建`);
}

function listening(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ port, host: "127.0.0.1", timeout: 500 });
    const done = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.once("timeout", () => done(false));
  });
}

export async function checkDesktopPorts(...ports) {
  if (process.platform !== "win32") throw new Error("桌面版目前只支持 Windows");
  for (const port of ports) {
    if (await listening(port)) {
      throw new Error(`本机端口 ${port} 已被占用，请先关闭对应实例。不会接管或关闭现有服务。`);
    }
  }
}

export function buildNative(profile) {
  const args = [
    "build",
    "--locked",
    "--manifest-path",
    "src-tauri/Cargo.toml",
    "--target-dir",
    target,
  ];
  if (profile === "release") args.push("--release", "--features", "custom-protocol");
  run("cargo", args);
  return join(target, profile, "ranxin-workbench.exe");
}

async function publish() {
  if (process.argv.length > 2) throw new Error("desktop:build 仅构建正式版；调试请用 desktop:dev");
  await checkDesktopPorts(DESKTOP_PORT);
  run(process.execPath, ["run", "build"]);
  const source = buildNative("release");
  const destination = join(root, "workbench.exe");
  // 暂存和替换在同一目录，复制中断时保留已有的双击入口。
  const stage = `${destination}.${process.pid}.tmp`;
  try {
    copyFileSync(source, stage);
    renameSync(stage, destination);
  } finally {
    rmSync(stage, { force: true });
  }
  console.log(`[desktop] 双击启动：${destination}`);
}

async function serve() {
  let profile;
  try {
    profile = desktopProfile(root);
  } catch (error) {
    console.log(`WORKBENCH_ERROR ${error.message.split(/\r?\n/)[0]}`);
    process.exitCode = 1;
    return;
  }
  const { directory, entry, mode } = profile;
  process.chdir(directory);
  Object.assign(process.env, {
    WORKBENCH_ROOT: directory,
    WORKBENCH_WEB_DIST: join(directory, "web/dist"),
    WORKBENCH_DESKTOP_MODE: mode,
    WORKBENCH_DESKTOP_LAUNCH_ROOT: root,
    NODE_ENV: mode === "live" ? "development" : "production",
  });
  await import(pathToFileURL(entry).href);
}

if (import.meta.main && process.argv[2] === "--desktop") {
  await serve();
} else if (import.meta.main) {
  await publish().catch((error) => {
    console.error(`[desktop] ${error.message}`);
    process.exitCode = 1;
  });
}
