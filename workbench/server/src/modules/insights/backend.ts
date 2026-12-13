import { posix } from "node:path";
import type { Source } from "./files.ts";
import type { Graph } from "./graph.ts";
import { script } from "./modules.ts";
import { sqlLinks } from "./schema.ts";

function code(file: Source) {
  return file.remember("rust-code", () =>
    file.text
      .replace(/^[ \t]*\/\/[^\n]*|\/\*[\s\S]*?\*\//gm, (m) => " ".repeat(m.length))
      .replace(/#\[cfg\(test\)\]\s*mod\s+\w+\s*\{[\s\S]*?^}/gm, (m) => " ".repeat(m.length)),
  );
}

function modules(file: Source) {
  return file.path.match(/\/src\/modules\/(\w+)/)?.[1] ?? "";
}

function methods(file: Source) {
  return file.remember("rust-methods", () =>
    [...code(file).matchAll(/\bfn\s+(\w+)\s*(?:<[^>]{0,120}>)?\s*\(/g)].map((m) => ({
      name: m[1] ?? "",
      index: m.index,
    })),
  );
}

function routePrefixes(files: Source[]) {
  const mounts = new Map<string, string>();
  for (const f of files) {
    for (const m of code(f).matchAll(
      /\.nest\(\s*"([^"]{0,150})"\s*,\s*(?:(?:crate::)?modules::)?(\w+)::(\w+)\(/g,
    )) {
      const prefix = m[1] ?? "";
      const key = [f.project, m[2], m[3]].join(":");
      if (!mounts.has(key)) mounts.set(key, prefix);
    }
  }
  return mounts;
}
function fullRoute(file: Source, mounts: Map<string, string>, at: number, path: string) {
  const project = file.project;
  const module = modules(file);
  const text = code(file).slice(0, at);
  const current = methods(file)
    .filter((m) => m.index < at)
    .at(-1);
  const scope = [...text.slice(current?.index ?? 0).matchAll(/web::scope\(\s*"([^"]*)"/g)].at(
    -1,
  )?.[1];
  const mount =
    mounts.get([project, module, current?.name ?? "routes"].join(":")) ??
    mounts.get(`${project}:${module}:routes`);
  const base = scope ?? mount ?? "";
  const hasApi = base.startsWith("/api") || path.startsWith("/api");
  const parent =
    !hasApi &&
    file.path.includes("/server/src/modules/") &&
    (project === "ranxin-view" ||
      project === "ranxin-agent-memory" ||
      (mounts.has(`${project}:modules:api_routes`) && !base.startsWith("/cfg")))
      ? "/api"
      : "";
  return (parent + base + path).replace(/\/+/g, "/").replace(/\/$/, "") || "/";
}

function handlerLink(graph: Graph, file: Source, api: string, token: string) {
  const fn = token.split("::").at(-1);
  if (!fn) return;
  const dir = token.startsWith("crate::")
    ? `${file.project}/server/src/${posix.dirname(token.replace(/^crate::/, "").replaceAll("::", "/"))}`
    : posix.dirname(file.path);
  const choices = [`${dir}/handler.rs`, `${dir}/handler/mod.rs`, file.path];
  for (const choice of choices) {
    const source = graph.files.get(choice);
    if (!source) continue;
    const defs = methods(source);
    const index = defs.findIndex((d) => d.name === fn);
    const definition = defs[index];
    if (!definition) continue;
    const loc = source.at(definition.index);
    const id = graph.node(`handler:${choice}:${fn}`, "handler", fn, file.project, loc, choice);
    graph.edge(api, id, "call", "处理函数", loc, "inferred");
    graph.edge(id, choice, "call", "定义", loc);
    const body = code(source).slice(definition.index, defs[index + 1]?.index);
    for (const m of body.matchAll(/\bservice::(\w+)\s*\(/g)) {
      const service = [`${dir}/service.rs`, `${dir}/service/mod.rs`].find((p) =>
        graph.files.has(p),
      );
      if (service)
        graph.edge(
          id,
          service,
          "call",
          `service::${m[1]}`,
          source.at(definition.index + m.index),
          "inferred",
        );
    }
    break;
  }
}

function routes(graph: Graph, file: Source, mounts: Map<string, string>) {
  const text = code(file);
  const patterns = text.matchAll(/\.route\(\s*"([^"\n]{0,160})"\s*,/g);
  for (const route of patterns) {
    const routePath = fullRoute(file, mounts, route.index, route[1] ?? "");
    const start = route.index + route[0].length;
    const expr = text.slice(start, start + 800).split(/\)\s*\)\s*[.,;}]|\.route\(/)[0] ?? "";
    for (const method of expr.matchAll(
      /\b(get|post|put|patch|delete|head|options|any)\s*\(\s*(?:\)\s*\.to\(\s*)?([\w:]+)?/g,
    )) {
      const verb = method[1]?.toUpperCase() ?? "";
      const token = method[2] ?? "";
      const loc = file.at(route.index);
      const id = graph.node(
        `api:${file.path}:${start + method.index}`,
        "api",
        `${verb} ${routePath}`,
        file.project,
        loc,
        `静态路由 · ${token || "闭包"}`,
      );
      graph.edge(file.path, id, "api", "注册", loc);
      if (token) handlerLink(graph, file, id, token);
    }
  }
  for (const m of text.matchAll(
    /#\[tool(?:\(([\s\S]{0,3500}?)\))?\]\s*(?:pub\s+)?(?:async\s+)?fn\s+(\w+)/g,
  )) {
    const label = m[1]?.match(/\bname\s*=\s*"([\w.-]+)"/)?.[1] ?? m[2] ?? "";
    const loc = file.at(m.index);
    const id = graph.node(
      `mcp:${file.path}:${m.index}`,
      "mcp",
      label,
      file.project,
      loc,
      file.path.includes("/bin/") ? "本机工具" : "MCP 工具",
    );
    graph.edge(file.path, id, "mcp", "工具声明", loc);
  }
  for (const m of text.matchAll(/\b(service|repository|db|handler)::(\w+)\s*\(/g)) {
    const base = `${posix.dirname(file.path)}/${m[1]}`;
    const target = [`${base}.rs`, `${base}/mod.rs`].find((p) => graph.files.has(p));
    if (target && target !== file.path)
      graph.edge(file.path, target, "call", `${m[1]}::${m[2]}`, file.at(m.index), "inferred");
  }
  sqlLinks(graph, file);
}

export function backend(graph: Graph) {
  const files = [...graph.files.values()].filter(
    (f) => f.path.endsWith(".rs") && !/\/tests?\/|\/tests?\.rs$/.test(f.path),
  );
  const mounts = routePrefixes(files);
  for (const file of files) routes(graph, file, mounts);
  const normalized = (url: string) =>
    url
      .split("?")[0]
      ?.replace(/\/(\$\{[^}]+\}|\{[^}]+\}|:\w+|\d+)/g, "/:id")
      .replace(/\/$/, "");
  const apis = new Map<string, string[]>();
  for (const node of graph.nodes.values()) {
    if (node.kind !== "api") continue;
    const [method, url] = node.label.split(" ");
    if (!url) continue;
    const key = [node.project, method, normalized(url)].join(":");
    const prev = apis.get(key) ?? [];
    prev.push(node.id);
    apis.set(key, prev);
  }
  for (const file of graph.files.values()) {
    if (!script.test(file.path)) continue;
    for (const m of file.text.matchAll(
      /\b(fetch|get|post|put|patch|delete)\s*(?:<[^;\n]{1,100}>)?\(\s*["'\x60](\/[^"'\x60\n]{0,200})/gi,
    )) {
      const verb = m[1] === "fetch" ? "GET" : m[1]?.toUpperCase();
      const path = m[2] ?? "";
      for (const url of [path, `/api${path}`]) {
        const matches = apis.get([file.project, verb, normalized(url)].join(":"));
        if (matches?.length === 1) {
          graph.edge(file.path, matches[0], "api", "客户端请求", file.at(m.index), "inferred");
          break;
        }
      }
    }
  }
}
