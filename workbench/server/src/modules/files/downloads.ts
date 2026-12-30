import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { link, lstat, open, readFile, realpath, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, extname, isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import { DEV_API_PORT, DEV_UI_PORT } from "../../../../shared/ports.ts";
import type { WorkbenchConfig } from "../../config.ts";
import { requestPort } from "../../desktop/port.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { loadProject } from "../../lib/manifest.ts";
import type { RequestContext, Route } from "../../router.ts";
import { type RevealFile, resolveRegisteredFile } from "./service.ts";

const MAX_BYTES = 64 * 1024 * 1024;
const textTypes = new Set([".txt", ".csv", ".json", ".tags", ".text"]);
const imageTypes = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".avif",
  ".gif",
  ".svg",
  ".bmp",
  ".ico",
]);

export async function systemDownloads() {
  if (process.platform === "win32") {
    // 用户重定向 Downloads 时遵循 Windows Shell 的 Known Folder 设置。
    const script =
      "$k=Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders'; " +
      "$p=$k.'{374DE290-123F-4565-9164-39C4925E467B}'; if($p){[Environment]::ExpandEnvironmentVariables($p)}";
    try {
      const { stdout } = await promisify(execFile)(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          "[Console]::OutputEncoding=[Text.Encoding]::UTF8; " + script,
        ],
        { windowsHide: true, encoding: "utf8", timeout: 6000 },
      );
      const path = stdout.trim();
      if (path && isAbsolute(path)) return path;
    } catch {
      // Windows 默认未配置重定向时使用用户 Downloads。
    }
  }
  return join(homedir(), "Downloads");
}

function verifySource({ req }: RequestContext) {
  const port = requestPort(req);
  const hosts = ["127.0.0.1:" + port, "localhost:" + port];
  if (port === DEV_API_PORT) hosts.push("127.0.0.1:" + DEV_UI_PORT, "localhost:" + DEV_UI_PORT);
  if (
    !hosts.includes(req.headers.host ?? "") ||
    req.headers.origin !== "http://" + req.headers.host ||
    req.headers["sec-fetch-site"] !== "same-origin" ||
    req.headers["x-ranxin-action"] !== "download-local"
  ) {
    throw new AppError(403, "仅允许可信工作台页面手动保存文件");
  }
}

export function safeDownloadName(value: string) {
  if (!value || value.length > 240 || /[\\/]/.test(value)) throw new AppError(400, "文件名不合法");
  let name = Array.from(value, (ch) => (ch.charCodeAt(0) < 32 || ':*?"<>|'.includes(ch) ? "_" : ch))
    .join("")
    .replace(/[ .]+$/u, "");
  if (!name || name === "." || name === "..") throw new AppError(400, "文件名不合法");
  if (/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)) name = "_" + name;
  const extension = extname(name).toLowerCase();
  if (!imageTypes.has(extension) && !textTypes.has(extension))
    throw new AppError(415, "不支持此文件类型");
  const stem = name.slice(0, -extension.length);
  if (!stem || stem === ".") throw new AppError(400, "文件名不合法");
  return name;
}

function validBytes(name: string, bytes: Buffer, registered: boolean) {
  const ext = extname(name).toLowerCase();
  if (!bytes.length && !textTypes.has(ext)) return false;
  if (ext === ".png")
    return (
      bytes.length >= 33 &&
      bytes.subarray(0, 16).equals(Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"))
    );
  if (!registered && ext === ".svg") return false;
  if (ext === ".bmp") return bytes.length >= 14 && bytes.toString("ascii", 0, 2) === "BM";
  if (ext === ".ico")
    return bytes.length >= 6 && bytes.subarray(0, 4).equals(Buffer.from("00000100", "hex"));
  if (ext === ".jpg" || ext === ".jpeg")
    return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (ext === ".gif") return /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString("ascii"));
  if (ext === ".webp")
    return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  if (ext === ".avif")
    return (
      bytes.toString("ascii", 4, 8) === "ftyp" && /avif|avis/.test(bytes.toString("ascii", 8, 40))
    );
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (text.includes("\0")) return false;
    if (ext === ".svg")
      return /^\s*(?:<\?xml[\s\S]*?\?>\s*|<!--[\s\S]*?-->\s*|<!DOCTYPE\s+svg[^>]*>\s*)*<svg[\s>]/i.test(
        text,
      );
    if (ext === ".json") JSON.parse(text);
    return textTypes.has(ext);
  } catch {
    return false;
  }
}

async function readBytes(ctx: RequestContext) {
  if (ctx.req.headers["content-type"] !== "application/octet-stream")
    throw new AppError(415, "请求必须使用原始文件数据");
  if (Number(ctx.req.headers["content-length"]) > MAX_BYTES)
    throw new AppError(413, "单次最多保存 64 MiB");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of ctx.req) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += data.length;
    if (size > MAX_BYTES) throw new AppError(413, "单次最多保存 64 MiB");
    chunks.push(data);
  }
  return Buffer.concat(chunks);
}

async function publish(directory: string, filename: string, data: Buffer) {
  const root = await realpath(directory).catch(() => {
    throw new AppError(400, "无法访问系统下载文件夹");
  });
  if (!(await lstat(root)).isDirectory()) throw new AppError(400, "系统下载目录无效");
  const temp = join(root, ".ranxin-download-" + randomUUID() + ".tmp");
  let created = false;
  try {
    const file = await open(temp, "wx", 0o600);
    created = true;
    try {
      await file.writeFile(data);
    } finally {
      await file.close();
    }
    const extension = extname(filename);
    const stem = filename.slice(0, -extension.length);
    for (let index = 0; index < 1000; index++) {
      const name = index ? stem + " (" + index + ")" + extension : filename;
      const path = join(root, name);
      try {
        // 原子发布完整文件；已存在（含链接）时继续编号，不覆盖。
        await link(temp, path);
        return { filename: name, path };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    throw new AppError(409, "同名文件过多，无法自动编号");
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(500, "保存失败，请检查系统下载目录权限、空间及文件系统支持");
  } finally {
    if (created) await unlink(temp).catch(() => {});
  }
}

export function downloadRoutes(
  config: WorkbenchConfig,
  reveal: RevealFile,
  directory = systemDownloads,
): Route[] {
  const saved = new Map<string, string>();
  let pending = 0;
  async function save(filename: string, read: () => Promise<Buffer>, registered: boolean) {
    if (pending >= 3) throw new AppError(429, "已有其他下载正在写入，请稍后重试");
    pending++;
    try {
      const bytes = await read();
      if (bytes.length > MAX_BYTES) throw new AppError(413, "单次最多保存 64 MiB");
      if (!validBytes(filename, bytes, registered))
        throw new AppError(415, "文件扩展名与内容不匹配");
      const result = await publish(await directory(), filename, bytes);
      const token = randomUUID();
      saved.set(token, result.path);
      if (saved.size > 64) {
        const first = saved.keys().next().value;
        if (first) saved.delete(first);
      }
      return jsonResult({ ...result, token });
    } finally {
      pending--;
    }
  }

  return [
    {
      method: "POST",
      segments: ["api", "downloads", "file"],
      handler(ctx) {
        verifySource(ctx);
        const name = safeDownloadName(ctx.url.searchParams.get("name") ?? "");
        return save(name, () => readBytes(ctx), false);
      },
    },
    {
      method: "POST",
      segments: ["api", "downloads", "artifact"],
      handler(ctx) {
        verifySource(ctx);
        const project = ctx.url.searchParams.get("project") ?? "";
        const id = ctx.url.searchParams.get("id") ?? "";
        const { manifest } = loadProject(config.root, project);
        const artifact = manifest.artifacts.find(
          (item) => item.id === id && item.storage === "saved",
        );
        if (!artifact) throw new AppError(404, "原始文件未登记或已不存在");
        const name = safeDownloadName(basename(artifact.path));
        if (
          !imageTypes.has(extname(name).toLowerCase()) &&
          !textTypes.has(extname(name).toLowerCase())
        )
          throw new AppError(415, "只允许下载已登记图片及文本数据");
        const original = resolveRegisteredFile(config.root, project, artifact.path);
        if (original.size > MAX_BYTES) throw new AppError(413, "单次最多保存 64 MiB");
        return save(name, () => readFile(original.file), true);
      },
    },
    {
      method: "POST",
      segments: ["api", "downloads", "reveal"],
      async handler(ctx) {
        verifySource(ctx);
        const path = saved.get(ctx.url.searchParams.get("token") ?? "");
        if (!path) throw new AppError(404, "下载记录已失效");
        const file = await lstat(path).catch(() => undefined);
        if (!file?.isFile() || file.isSymbolicLink()) throw new AppError(404, "已下载文件不存在");
        await reveal(path);
        return jsonResult({ requested: true });
      },
    },
  ];
}
