import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
} from "node:fs";
import { createConnection } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DESKTOP_PORT } from "../shared/ports.ts";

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

// 只从双击入口旁读取本机选择；配置不能提供 URL、命令、端口或任意脚本。
export function desktopProfile(base) {
  const file = join(base, ".local", "desktop.json");
  const bad = new Error(
    "请检查 .local/desktop.json：仅允许 mode (built/live) 和 root (可信的工作台目录)。",
  );
  let config = {};
  if (existsSync(file)) {
    try {
      if (!lstatSync(file).isFile()) throw bad;
      config = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    } catch {
      throw bad;
    }
  }
  if (
    !config ||
    typeof config !== "object" ||
    Array.isArray(config) ||
    Object.keys(config).some((key) => !["root", "mode"].includes(key))
  )
    throw bad;
  const { root: source = ".", mode = "built" } = config;
  if (
    typeof source !== "string" ||
    !source.trim() ||
    !["built", "live"].includes(mode) ||
    /^(?:[\\/]|[a-z]:[^\\/]|[a-z]:$)/i.test(source) ||
    source.replace(/^[a-z]:[\\/]/i, "").includes(":")
  )
    throw bad;
  const candidate = resolve(base, source);
  if (!existsSync(candidate)) throw new Error("所选工作台目录不存在，请检查 .local/desktop.json。");
  const directory = realpathSync.native(candidate);
  if (directory.startsWith("\\\\")) throw bad;
  const entry = join(directory, "server/src/index.ts");
  if (!existsSync(entry) || !lstatSync(entry).isFile() || realpathSync.native(entry) !== entry) {
    throw new Error("请选择具有 server/src/index.ts 的可信本机工作台目录。");
  }
  const page = mode === "live" ? "web/index.html" : "web/dist/index.html";
  if (!existsSync(join(directory, page))) {
    throw new Error(`缺少 ${page}，请检查所选目录或只构建网页 (bun run build)。`);
  }
  return { directory, entry, mode };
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
