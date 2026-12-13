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
  const reports = await archify(root, graph);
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
      engine: reports ? `本地分析 + Archify · ${reports} 份报告` : "本地静态分析",
      limits: [
        "仅扫描 Git 可见的白名单源码与清单，跳过生成目录、素材、凭证、链接及超过 512 KiB 的文件。上限 7000 个文件、64 Mi 字符。",
        "网关与容器取自静态配置。认证、数据库及服务请求由源码推断，无法核实运行状态和密钥一致性。",
        "Rust 按各 crate 路径识别显式模块、路由及调用。Vue、TS 与 React 识别静态导入。宏、动态路径与别名可能遗漏。",
        "表结构汇总 CREATE 和 ADD 声明，未执行迁移。分支词计数仅用于筛选热点，不是圈复杂度。",
        reports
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
