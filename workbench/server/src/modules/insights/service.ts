import { setImmediate as yieldTask } from "node:timers/promises";
import type { Insights } from "../../../../shared/insights.ts";
import { archify } from "./archify.ts";
import { backend } from "./backend.ts";
import { discover, preview, type Source } from "./files.ts";
import { Graph } from "./graph.ts";
import { health } from "./health.ts";
import { infrastructure } from "./infrastructure.ts";
import { modules } from "./modules.ts";
import { schema } from "./schema.ts";

export interface AnalysisProvider {
  name: string;
  merge(root: string, graph: Graph): Promise<number>;
}

// Providers are selected in local code. A report or HTTP parameter cannot register one.
export async function addReports(
  root: string,
  graph: Graph,
  provider: AnalysisProvider = { name: "Archify", merge: archify },
) {
  const extension = new Graph(graph.files);
  try {
    const count = await provider.merge(root, extension);
    for (const e of extension.edges)
      graph.edge(e.from, e.to, e.layer, e.label, { path: e.path, line: e.line }, e.confidence);
    for (const f of extension.findings) graph.findings.push(f);
    graph.limits.push(...extension.limits);
    return count ? `本地分析 + ${provider.name} · ${count} 份报告` : "本地静态分析";
  } catch {
    graph.limits.push(`${provider.name} 暂不可用，仅展示本地静态分析。`);
    return "本地静态分析";
  }
}

interface Scan {
  files: Map<string, Source>;
  output: Insights;
}
let last: { root: string; scan: Scan } | undefined;
const pending = new Map<string, Promise<Scan>>();

async function collect(root: string): Promise<Scan> {
  const previous = last?.root === root ? last.scan.files : new Map<string, Source>();
  const { files, cached, skipped } = await discover(root, previous);
  const graph = new Graph(files);
  for (const processor of [infrastructure, health, schema, modules, backend]) {
    await yieldTask();
    processor(graph);
  }
  const engine = await addReports(root, graph);
  const output: Insights = {
    nodes: [...graph.nodes.values()],
    edges: graph.edges.filter((e) => graph.nodes.has(e.from) && graph.nodes.has(e.to)),
    findings: graph.findings,
    projects: [...graph.projects.values()],
    coverage: {
      generatedAt: new Date().toISOString(),
      scanned: files.size,
      cached,
      skipped,
      engine,
      limits: [
        "仅扫描 Git 可见的白名单源码与清单，跳过生成目录、素材、凭证、链接及超过 512 KiB 的文件。上限 7000 个文件、64 Mi 字符。",
        "网关与容器取自静态配置。认证、数据库及服务请求由源码推断，无法核实运行状态和密钥一致性。",
        "Rust 按各 crate 路径识别显式模块、路由及调用。Vue、TS 与 React 识别显式导入；纯类型引用和 Rust 模块归属不计入循环告警。Java 与 Python 仅匹配项目源码目录内部分显式导入。宏、动态路径与别名可能遗漏。",
        "调用链从路由静态追踪至多六层函数，按同模块命名、显式调用与 SQL 关键字推断。动态派发、跨模块别名与拼接 SQL 可能遗漏。",
        "表结构汇总 CREATE 和 ADD 声明，未执行迁移。分支词计数仅用于筛选热点，不是圈复杂度。",
        engine !== "本地静态分析"
          ? "Archify 使用上次扫描快照。修改代码后请在工程任务中重新分析，页面刷新仅更新本地关系。"
          : "未找到 Archify 报告。请在根目录运行 bun run archify:install 和 bun run archify:scan。",
        ...graph.limits,
      ],
    },
  };
  const scan = { files, output };
  last = { root, scan };
  return scan;
}
function scan(root: string) {
  const request = pending.get(root);
  if (request) return request;
  const task = collect(root).finally(() => pending.delete(root));
  pending.set(root, task);
  return task;
}
export async function analyze(root: string) {
  return (await scan(root)).output;
}
export async function source(root: string, path: string, line: number) {
  const snapshot = last?.root === root ? last.scan : await scan(root);
  return preview(snapshot.files, path, line);
}
