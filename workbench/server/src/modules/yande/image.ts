import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { AppError } from "../../error.ts";
import { withGalleryChrome } from "./service.ts";

const limit = 100 * 1024 * 1024;

export function imageAddress(raw: unknown) {
  if (typeof raw === "string" && raw.length <= 4096) {
    const thumbnail =
      /^https:\/\/assets\.yande\.re\/data\/preview\/[\da-f]{2}\/[\da-f]{2}\/[\da-f]{32}\.\w+$/i;
    const file =
      /^https:\/\/files\.yande\.re\/(?:image|sample|jpeg)\/[\da-f]{32}\/[^/?#\\\s]+\.(?:png|jpe?g|gif|avif|webp|bmp)$/i;
    if ((thumbnail.test(raw) || file.test(raw)) && !/%(?:2f|5c|00)/i.test(raw)) return raw;
  }
  throw new AppError(400, "请选择图集中的有效图片");
}

export function imageType(bytes: Buffer) {
  const sig = bytes.subarray(0, 12).toString("hex");
  if (sig.startsWith("ffd8ff")) return "image/jpeg";
  if (sig.startsWith("89504e470d0a1a0a")) return "image/png";
  if (sig.startsWith("474946383761") || sig.startsWith("474946383961")) return "image/gif";
  if (sig.startsWith("52494646") && sig.endsWith("57454250")) return "image/webp";
  if (sig.startsWith("424d")) return "image/bmp";
  if (sig.startsWith("00000100")) return "image/x-icon";
  if (/^.{8}66747970617669(?:66|73)/.test(sig)) return "image/avif";
  throw new AppError(502, "收到的内容不是支持的图片格式");
}

// 只连接本次创建的隔离空白页，不接入用户浏览器，也不接受客户端传入的调试地址或命令。
async function connect(profile: string, signal: AbortSignal) {
  let port = "";
  for (let attempt = 0; attempt < 80; attempt++) {
    signal.throwIfAborted();
    const file = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => "");
    port = file.split(/\r?\n/)[0] ?? "";
    if (/^\d+$/.test(port)) break;
    await delay(100, undefined, { signal });
  }
  if (!/^\d+$/.test(port)) throw new AppError(503, "Chrome 启动超时");
  const host = `127.0.0.1:${port}`;
  const targets = (await (
    await fetch(`http://${host}/json/list`, { signal, redirect: "error" })
  ).json()) as { type: string; url: string; webSocketDebuggerUrl: string }[];
  const page = targets.find((t) => t.type === "page" && t.url === "about:blank");
  if (!page?.webSocketDebuggerUrl.startsWith(`ws://${host}/devtools/page/`))
    throw new AppError(502, "临时图片会话不可用");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  const close = () => socket.close();
  signal.addEventListener("abort", close, { once: true });
  await new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve();
    socket.onclose = socket.onerror = () => reject(new Error("Chrome closed"));
  });
  let id = 0;
  // 请求顺序执行，同一时刻只有一条待处理指令。
  function call<T>(method: string, params: object): Promise<T> {
    const current = ++id;
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      socket.onclose = socket.onerror = () => reject(new Error("Chrome closed"));
      socket.onmessage = (event) => {
        const answer = JSON.parse(String(event.data));
        if (answer.id !== current) return;
        if (answer.error) reject(new AppError(502, "Chrome 读取图片失败"));
        else resolve(answer.result);
      };
      socket.send(JSON.stringify({ method, params, id: current }));
    });
  }
  return {
    call,
    close: () => {
      signal.removeEventListener("abort", close);
      close();
    },
  };
}

export async function downloadImage(raw: unknown, lifetime: AbortSignal) {
  const url = imageAddress(raw);
  const signal = AbortSignal.any([lifetime, AbortSignal.timeout(60000)]);
  return withGalleryChrome(async (chrome, dir) => {
    const child = spawn(
      chrome,
      [
        "--headless",
        "--disable-extensions",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-background-networking",
        `--user-data-dir=${dir}`,
        "--remote-debugging-port=0",
        "about:blank",
      ],
      { windowsHide: true, stdio: "ignore" },
    );
    const stopped = new Promise<void>((resolve) => {
      child.once("error", () => resolve());
      child.once("exit", () => resolve());
    });
    try {
      const session = await connect(dir, signal);
      try {
        const { call } = session;
        const { frameTree } = await call<{ frameTree: { frame: { id: string } } }>(
          "Page.getFrameTree",
          {},
        );
        const { resource } = await call<{
          resource: { success: boolean; httpStatusCode?: number; stream?: string };
        }>("Network.loadNetworkResource", {
          frameId: frameTree.frame.id,
          url,
          options: { disableCache: false, includeCredentials: false },
        });
        if (!resource.success || resource.httpStatusCode !== 200 || !resource.stream)
          throw new AppError(
            502,
            `图片获取失败${resource.httpStatusCode ? ` HTTP ${resource.httpStatusCode}` : ""}`,
          );
        const chunks: Buffer[] = [];
        let total = 0;
        while (true) {
          const chunk = await call<{ data: string; base64Encoded: boolean; eof: boolean }>(
            "IO.read",
            { handle: resource.stream, size: 524288 },
          );
          const part = Buffer.from(chunk.data, chunk.base64Encoded ? "base64" : "utf8");
          total += part.length;
          if (total > limit) throw new AppError(413, "单张图片超过 100 MiB");
          chunks.push(part);
          if (chunk.eof) break;
        }
        const body = Buffer.concat(chunks, total);
        return { body, type: imageType(body) };
      } finally {
        await session.call("Browser.close", {}).catch(() => {});
        session.close();
        await Promise.race([stopped, delay(1200)]);
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(502, signal.aborted ? "图片读取超时" : "未能从 Chrome 读取图片");
    } finally {
      if (child.exitCode === null) child.kill();
      await stopped;
    }
  });
}
