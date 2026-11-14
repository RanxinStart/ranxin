import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const children = [];
let stopping = false;

function start(label, args, cwd) {
  const child = spawn(process.execPath, args, { cwd, stdio: "inherit" });
  children.push(child);
  child.on("exit", (code) => {
    if (stopping) return;
    stopping = true;
    for (const other of children) {
      if (other !== child) other.kill();
    }
    process.exit(code ?? 0);
  });
  child.on("error", (error) => {
    console.error(`[dev] ${label} 启动失败：${error.message}`);
  });
}

function stop() {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);

start("server", ["server/src/index.ts"], root);
start("web", ["run", "dev"], join(root, "web"));
