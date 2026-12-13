import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { canonicalPath } from "../../../../../scripts/layout.mjs";
import { AppError } from "../../error.ts";
import { backend } from "./backend.ts";
import { owner, Source } from "./files.ts";
import { Graph } from "./graph.ts";
import { infrastructure } from "./infrastructure.ts";
import { schema } from "./schema.ts";

const git = promisify(execFile);
const options = (cwd: string) => ({
  cwd,
  windowsHide: true,
  timeout: 12000,
  maxBuffer: 12 * 1024 * 1024,
  env: {
    ...process.env,
    GIT_NO_LAZY_FETCH: "1",
    GIT_NO_REPLACE_OBJECTS: "1",
    GIT_TERMINAL_PROMPT: "0",
  },
});
export async function commit(root: string, value: string) {
  if (!/^[A-Za-z0-9_][\w./-]{0,159}$/.test(value) || value.includes("..") || value.endsWith("/"))
    throw new AppError(400, "请指定分支、标签或提交 ID");
  try {
    const { stdout } = await git(
      "git",
      ["rev-parse", "--verify", "--end-of-options", `${value}^{commit}`],
      options(root),
    );
    const id = stdout.trim();
    if (/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(id)) return id;
  } catch {
    /* avoid returning raw git errors */
  }
  throw new AppError(404, "本地找不到指定版本");
}

interface BlobEntry {
  path: string;
  id: string;
  size: number;
}

// Only validated object IDs reach cat-file. Never check out, run filters or parse a user pathspec.
async function blobs(root: string, entries: BlobEntry[]) {
  if (!entries.length) return Buffer.alloc(0);
  return new Promise<Buffer>((resolve, reject) => {
    const process = spawn("git", ["cat-file", "--batch"], {
      ...options(root),
      stdio: ["pipe", "pipe", "ignore"],
    });
    const chunks: Buffer[] = [];
    let total = 0;
    process.on("error", reject);
    process.stdin.on("error", reject);
    process.stdout.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > 32 * 1024 * 1024) {
        process.kill();
        reject(new AppError(413, "版本源码超出分析上限"));
        return;
      }
      chunks.push(chunk);
    });
    process.on("close", (code) =>
      code === 0 ? resolve(Buffer.concat(chunks)) : reject(new AppError(503, "历史对象不完整")),
    );
    process.stdin.end(entries.map((e) => `${e.id}\n`).join(""));
  });
}

async function snapshot(root: string, id: string) {
  const { stdout } = await git("git", ["ls-tree", "-rlz", id], options(root));
  const entries: BlobEntry[] = [];
  let bytes = 0;
  for (const row of stdout.split("\0")) {
    const m = row.match(/^100(?:644|755) blob ([a-f0-9]{40,64})\s+(\d+)\t(.+)$/);
    if (!m?.[1] || !m[2] || !m[3]) continue;
    const path = m[3];
    if (
      !owner(path) ||
      !/(?:\.rs|\.sql|\.conf|docker-compose\.ya?ml|package\.json|Cargo\.toml|docs\/standards\/architecture\.md)$/.test(
        path,
      )
    )
      continue;
    const size = Number(m[2]);
    bytes += size;
    if (size > 512 * 1024 || bytes > 30 * 1024 * 1024 || entries.length >= 4000)
      throw new AppError(413, "历史版本超出静态对比上限");
    entries.push({ path, id: m[1], size });
  }
  const data = await blobs(root, entries);
  const files = new Map<string, Source>();
  let cursor = 0;
  for (const item of entries) {
    const stop = data.indexOf(10, cursor);
    if (
      stop < 0 ||
      data.toString("ascii", cursor, stop) !== `${item.id} blob ${item.size}` ||
      data[stop + 1 + item.size] !== 10
    )
      throw new AppError(503, "历史对象校验失败");
    const content = data.toString("utf8", stop + 1, stop + 1 + item.size);
    cursor = stop + 2 + item.size;
    if (!content.includes("\0"))
      files.set(item.path, new Source(item.path, owner(item.path) ?? "", content, item.id));
  }
  return architecture(new Graph(files));
}

export function architecture(graph: Graph) {
  infrastructure(graph);
  schema(graph);
  backend(graph);
  if (graph.findings.some((f) => f.title === "Compose 无法解析"))
    throw new AppError(422, "历史 Compose 无法解析，已停止比较");
  const summary = new Set<string>();
  for (const file of graph.files.values()) {
    if (/\/(?:package\.json|Cargo\.toml)$/.test(file.path) && /^[\w./-]+$/.test(file.path)) {
      summary.add("工程清单 · " + canonicalPath(file.path));
    }
  }
  const labels: Record<string, string> = {
    gateway: "网关",
    entry: "入口",
    service: "容器",
    database: "数据库",
    api: "API",
    mcp: "工具",
    migration: "迁移",
    table: "表",
  };
  for (const n of graph.nodes.values()) {
    const kind = labels[n.kind];
    if (!kind) continue;
    const scope =
      n.kind === "table" || n.kind === "migration" ? n.detail : canonicalPath(n.project);
    if (/^[\w./{}:@*+-]+(?: [\w./{}:@*+-]+)?$/.test(n.label) && n.label.length <= 150)
      summary.add(`${kind} · ${scope} · ${n.label}`);
  }
  const layers: Record<string, string> = {
    route: "路由",
    network: "网络",
    auth: "认证",
    api: "服务调用",
    mcp: "MCP",
    database: "数据库连接",
    "foreign-key": "外键",
  };
  for (const edge of graph.edges) {
    const from = graph.nodes.get(edge.from),
      to = graph.nodes.get(edge.to);
    const layer = layers[edge.layer];
    if (
      !from ||
      !to ||
      !layer ||
      from.kind === "file" ||
      from.kind === "migration" ||
      from.kind === "handler"
    )
      continue;
    const detail = edge.layer === "route" || edge.layer === "foreign-key" ? ` · ${edge.label}` : "";
    if (detail.length > 120 || /[\n\r@?=]/.test(detail)) continue;
    summary.add(`${layer} · ${canonicalPath(from.project)} · ${from.label} → ${to.label}${detail}`);
  }
  return summary;
}
export async function compare(root: string, base: string, head: string) {
  const before = await commit(root, base);
  const after = await commit(root, head);
  const left = await snapshot(root, before);
  const right = before === after ? left : await snapshot(root, after);
  const difference = (a: Set<string>, b: Set<string>) => [...a].filter((s) => !b.has(s)).sort();
  return {
    added: difference(right, left),
    removed: difference(left, right),
    limits: [
      `${before.slice(0, 12)} → ${after.slice(0, 12)} · 仅比较本地已提交快照。已将旧目录映射到当前路径，纯目录迁移不计为架构变化。`,
      "覆盖工程清单路径、Compose、静态网关与入口、服务配置、Rust 路由、MCP 工具和迁移声明。动态关系、运行状态和字段细节不参与对比。",
    ],
  };
}
