import { randomUUID } from "node:crypto";
import { closeSync, existsSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { render } from "./render.ts";

const root = resolve(import.meta.dir, "../../..");
const output = join(import.meta.dir, "html", "checklist.html");
const backup = join(import.meta.dir, "attachments", "previous-checklist.html");
const lock = join(import.meta.dir, "attachments", ".live-build.lock");
const rollback = Bun.argv[2] === "--rollback";
if (Bun.argv.length > (rollback ? 3 : 2)) throw new Error("只支持直接构建或 --rollback。");

function writeAtomic(path: string, bytes: string | Uint8Array) {
  const temp = path + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temp, bytes, { flag: "wx" });
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

const handle = openSync(lock, "wx");
try {
  // 先产出并验证完整页面，失败不碰当前可用文件和登记。
  const next = rollback ? readFileSync(backup) : Buffer.from(render((await import("./app.ts")).app));
  const previous = existsSync(output) ? readFileSync(output) : undefined;
  if (previous && !previous.equals(next)) writeAtomic(backup, previous);
  writeAtomic(output, next);
  try {
    const registered = Bun.spawnSync({
      cmd: [process.execPath, join(root, "scripts", "workbench.js"), "add", "live-app-sample", "html/checklist.html"],
      cwd: root, stdout: "inherit", stderr: "inherit",
    });
    if (!registered.success) throw new Error("工作台登记失败。");
  } catch (error) {
    if (previous) writeAtomic(output, previous);
    else rmSync(output, { force: true });
    throw error;
  }
  console.log(rollback ? "已恢复上一版，只需刷新该预览。" : "样板已更新，只需刷新该预览。");
} finally {
  closeSync(handle);
  rmSync(lock);
}