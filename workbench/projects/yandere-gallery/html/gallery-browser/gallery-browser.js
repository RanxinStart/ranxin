import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const address = "127.0.0.1:4389";
const page = Bun.file(join(import.meta.dir, "Yande图集浏览器-浏览器查询版.html"));
const chrome = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]
  .map(key => process.env[key])
  .filter(Boolean)
  .map(root => join(root, "Google/Chrome/Application/chrome.exe"))
  .find(existsSync) ?? Bun.which("chrome.exe");

export function queryURL(params) {
  const url = new URL("https://yande.re/post.json");
  function number(key, fallback, max) {
    const n = Number(params.get(key));
    return String(Number.isInteger(n) && n > 0 ? Math.min(n, max) : fallback);
  }
  url.searchParams.set("tags", (params.get("tags") ?? "").trim().slice(0, 300));
  url.searchParams.set("limit", number("limit", 20, 100));
  url.searchParams.set("page", number("page", 1, 10000));
  return url;
}

// Chrome 将 JSON 显示在 pre 中。只解析纯文本数组，不执行返回页面中的脚本。
export function readPosts(html) {
  const text = /<pre\b[^>]*>([^<]*)<\/pre>/i.exec(html)?.[1];
  if (!text) throw new Error("没有收到图集数据，请检查 Chrome 是否能打开 yande.re/post.json。");
  let posts;
  try {
    posts = JSON.parse(text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"));
  } catch {}
  if (!Array.isArray(posts) || !posts.every(p => Number.isSafeInteger(p?.id))) {
    throw new Error("图集接口返回的内容无法解析，请稍后重试。");
  }
  return posts;
}

async function load(url) {
  if (!chrome) throw new Error("找不到 Google Chrome，请确认本机已安装。");
  const dir = await mkdtemp(join(tmpdir(), "yande-session-"));
  try {
    const child = Bun.spawn([
      chrome, "--headless", "--disable-extensions", "--no-first-run", "--no-default-browser-check",
      "--disable-background-networking", "--user-data-dir=" + dir, "--dump-dom", url.href,
    ], { stdin: "ignore", stdout: "pipe", stderr: "ignore", windowsHide: true });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, 30000);
    try {
      const [html, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
      if (timedOut) throw new Error("Chrome 查询超过 30 秒，请重试。");
      if (code !== 0) throw new Error("Chrome 会话退出，请重试。");
      return readPosts(html);
    } finally {
      clearTimeout(timer);
    }
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 })
      .catch(() => console.warn("临时浏览器目录被占用，未能清理。"));
  }
}

const pending = new Map();
const cache = new Map();
async function posts(url) {
  const key = url.href;
  const cached = cache.get(key);
  if (cached?.expires > Date.now()) return cached.data;
  if (pending.has(key)) return pending.get(key);
  if (pending.size >= 2) return null;
  const work = load(url).then(data => {
    if (cache.size >= 12) cache.delete(cache.keys().next().value);
    cache.set(key, { data, expires: Date.now() + 120000 });
    return data;
  }).finally(() => pending.delete(key));
  pending.set(key, work);
  return work;
}

export async function handle(req) {
  const url = new URL(req.url);
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  const error = (status, message) => Response.json({ error: message }, { status, headers });
  if (req.headers.get("host") !== address) return error(403, "仅限本机使用。");
  if (req.method !== "GET" && req.method !== "HEAD") return error(405, "仅支持读取。");
  if (url.pathname === "/" || url.pathname === "/index.html") {
    return new Response(page, { headers: { ...headers, "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src https:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" } });
  }
  if (url.pathname !== "/api/posts") return error(404, "路径不存在。");
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  if ((origin && origin !== "http://" + address) || (site && !["none", "same-origin"].includes(site))) {
    return error(403, "请从图集页面查询。");
  }
  if (req.method === "HEAD") return new Response(null, { headers });
  try {
    const data = await posts(queryURL(url.searchParams));
    if (!data) return error(429, "已有两次查询正在运行，请稍后重试。");
    return Response.json(data, { headers });
  } catch (e) {
    return error(502, /^(Chrome|图集|没有收到|找不到)/.test(e.message) ? e.message : "无法启动 Chrome 查询，请重试。");
  }
}

if (import.meta.main) {
  Bun.serve({ hostname: "127.0.0.1", port: 4389, idleTimeout: 50, fetch: handle });
  console.log("Yande 图集浏览器 http://" + address);
}
