#!/usr/bin/env node
/**
 * Builds the Rust binary and assembles the installable skill package in dist/.
 *
 *   node build.mjs
 *
 * Steps:
 *   1. Ensure data/unified_bank.json and data/shared_detector.bin exist and match data/source.json.
 *   2. Run `cargo build --release` (toolchain pinned by rust-toolchain.toml).
 *   3. Copy SKILL.md, dubias.exe, LICENSE-dubias and data/ into a clean dist/.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const dataDir = join(root, "data");
const distDir = join(root, "dist");
const isWindows = process.platform === "win32";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const formatBytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MiB`;

async function fileMatches(path, entry) {
  try {
    const info = await stat(path);
    if (info.size !== entry.bytes) return false;
    return sha256(await readFile(path)) === entry.sha256;
  } catch {
    return false;
  }
}

async function ensureData() {
  const manifestPath = join(dataDir, "source.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  for (const [name, entry] of Object.entries(manifest.files)) {
    const destination = join(dataDir, name);
    if (await fileMatches(destination, entry)) {
      console.log(`[data] ${name} ok`);
      continue;
    }
    console.log(`[data] downloading ${name} ...`);
    const response = await fetch(entry.url, { redirect: "follow" });
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${entry.url}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const actual = sha256(bytes);
    if (bytes.byteLength !== entry.bytes || actual !== entry.sha256) {
      throw new Error(`${name} checksum mismatch: bytes=${bytes.byteLength}, sha256=${actual}`);
    }
    const temporary = `${destination}.download-${process.pid}`;
    await writeFile(temporary, bytes);
    await rm(destination, { force: true });
    await rename(temporary, destination);
    console.log(`[data] ${name} downloaded (${formatBytes(bytes.byteLength)})`);
  }
}

function buildRust() {
  console.log("[build] cargo build --release");
  const result = spawnSync("cargo", ["build", "--release"], { cwd: root, stdio: "inherit", shell: false });
  if (result.error) throw new Error(`无法启动 cargo: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`cargo build 失败，退出码 ${result.status}`);
}

async function assembleDist() {
  const candidates = [join(root, "target", "release", "dubias.exe"), join(root, "target", "release", "dubias")];
  const builtExe = candidates.find((path) => existsSync(path));
  if (!builtExe) throw new Error("找不到 cargo 构建产物 target/release/dubias(.exe)");

  await rm(distDir, { recursive: true, force: true });
  await mkdir(join(distDir, "data"), { recursive: true });

  const exeName = isWindows ? "dubias.exe" : "dubias";
  await copyFile(builtExe, join(distDir, exeName));
  await copyFile(join(root, "SKILL.md"), join(distDir, "SKILL.md"));
  await copyFile(join(root, "crates", "lmfpd", "LICENSE"), join(distDir, "LICENSE-dubias"));
  for (const name of ["source.json", "unified_bank.json", "shared_detector.bin"]) {
    await copyFile(join(dataDir, name), join(distDir, "data", name));
  }

  const exeInfo = await stat(join(distDir, exeName));
  console.log(`[dist] ${join("dist", exeName)} (${formatBytes(exeInfo.size)})`);
  console.log("[dist] SKILL.md, LICENSE-dubias, data/");

  if (isWindows) {
    const check = spawnSync(join(distDir, exeName), ["verify-data"], { cwd: distDir, stdio: "inherit", shell: false });
    if (check.status !== 0) throw new Error("dist 自检失败: dubias.exe verify-data");
  }
  console.log(`[done] ${distDir}`);
}

try {
  await ensureData();
  buildRust();
  await assembleDist();
} catch (error) {
  console.error(`构建失败: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
