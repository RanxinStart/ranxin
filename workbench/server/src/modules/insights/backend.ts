import { posix } from "node:path";
import { legacyPath } from "../../../../../scripts/layout.mjs";
import type { Source } from "./files.ts";
import type { Graph } from "./graph.ts";
import { script } from "./modules.ts";
import { sqlLinks } from "./schema.ts";

function code(file: Source) {
  return file.remember("rust-code", () =>
    file.text
      .replace(/"(?:[^"\\]|\\.)*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) =>
        m.startsWith("/") ? " ".repeat(m.length) : m,
      )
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
      const scope = methods(f)
        .filter((d) => d.index < m.index)
        .at(-1);
      if (scope?.name === "api_routes") mounts.set(`${key}:api`, "yes");
    }
  }
  for (const f of files) {
    if (!f.path.endsWith("/mod.rs")) continue;
    for (const m of code(f).matchAll(/\bpub\s+use\s+(\w+)::(\w+)\s+as\s+(\w+)\s*;/g)) {
      const key = [f.project, modules(f), m[3]].join(":");
      const prefix = mounts.get(key);
      if (prefix !== undefined)
        mounts.set(
          `${posix.dirname(f.path)}/${m[1]}.rs:${m[2]}`,
          (mounts.has(`${key}:api`) ? "/api" : "") + prefix,
        );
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
    mounts.get(`${file.path}:${current?.name}`) ??
    mounts.get([project, module, current?.name ?? "routes"].join(":")) ??
    mounts.get(`${project}:${module}:routes`);
  const base = scope ?? mount ?? "";
  const hasApi = base.startsWith("/api") || path.startsWith("/api");
  const parent =
    !hasApi &&
    file.path.includes("/server/src/modules/") &&
    (legacyPath(project) === "ranxin-view" ||
      legacyPath(project) === "ranxin-agent-memory" ||
      (mounts.has(`${project}:modules:api_routes`) && !base.startsWith("/cfg")))
      ? "/api"
      : "";
  return (parent + base + path).replace(/\/+/g, "/").replace(/\/$/, "") || "/";
}

// Trace only named functions that are reachable from routes. A file-wide SQL
// edge would otherwise make every route appear to touch every table in a module.
function trace(graph: Graph, file: Source, id: string, index: number, depth = 0) {
  const defs = methods(file);
  const start = defs[index]?.index;
  if (start === undefined) return;
  const section = code(file).slice(start, defs[index + 1]?.index);
  const masked = section.replace(/r(#+)"[\s\S]*?"\1|"(?:[^"\\]|\\.)*"/g, (s) =>
    " ".repeat(s.length),
  );
  let level = 0,
    end = masked.length;
  for (let i = 0; i < masked.length; i++) {
    if (masked[i] === "{") level++;
    if (masked[i] === "}" && --level === 0) {
      end = i + 1;
      break;
    }
  }
  sqlLinks(graph, file, id, section.slice(0, end), start);
  if (depth >= 6) return;
  const calls = masked.slice(0, end);
  for (const m of calls.matchAll(
    /(?<![\w.:])(?:(?:super::|self::)?(service|repository|repo|db|dao|Self|[A-Z]\w*Service)::)?(\w+)\s*\(/g,
  )) {
    const role = m[1],
      name = m[2];
    if (!name || (name === defs[index]?.name && !role)) continue;
    const base = `${posix.dirname(file.path)}/${role?.endsWith("Service") ? "service" : role}`;
    const target =
      role && role !== "Self"
        ? (graph.files.get(`${base}.rs`) ?? graph.files.get(`${base}/mod.rs`))
        : file;
    if (!target || (role?.endsWith("Service") && !code(target).includes(`impl ${role} `))) continue;
    const matches = methods(target);
    const next = matches.findIndex((d) => d.name === name);
    const definition = matches[next];
    if (!definition || matches.findIndex((d, i) => i > next && d.name === name) !== -1) continue;
    const key = `function:${target.path}:${name}`;
    const label = `${role ?? posix.basename(file.path, ".rs")}::${name}`;
    const visited = graph.nodes.has(key);
    graph.node(
      key,
      "handler",
      label,
      target.project,
      target.at(definition.index),
      `函数定义 · ${target.path}`,
    );
    graph.edge(id, key, "call", label, file.at(start + m.index), "inferred");
    if (!visited) trace(graph, target, key, next, depth + 1);
  }
}

function handlerLink(graph: Graph, file: Source, api: string, token: string) {
  const fn = token.split("::").at(-1);
  if (!fn) return;
  const dir = token.startsWith("crate::")
    ? `${file.project}/server/src/${token.slice(7).split("::").slice(0, -2).join("/")}`
    : posix.join(posix.dirname(file.path), ...token.split("::").slice(0, -2));
  const choices = token.includes("::")
    ? [`${dir}/handler.rs`, `${dir}/handler/mod.rs`, file.path]
    : [file.path, `${dir}/handler.rs`, `${dir}/handler/mod.rs`];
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
    trace(graph, source, id, index);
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
  sqlLinks(graph, file, file.path, text);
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
  routeDocumentation(graph, files);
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
    const base = file.text.match(/\bbaseURL\s*:\s*["\x27](\/[\w/-]*)["\x27]/)?.[1];
    for (const m of file.text.matchAll(
      /\b(fetchJSON|fetch|get|post|put|patch|delete|del)\s*(?:<[^\n()]{1,100}>)?\(\s*["'\x60](\/[^"'\x60\n]{0,200})/gi,
    )) {
      const verb = m[1]?.toLowerCase().startsWith("fetch")
        ? (file.text
            .slice(m.index + m[0].length, m.index + m[0].length + 250)
            .match(
              /^["'\x60]\s*,\s*\{[^{}]*?\bmethod\s*:\s*["'](GET|POST|PATCH|PUT|DELETE)["']/i,
            )?.[1]
            ?.toUpperCase() ?? "GET")
        : m[1] === "del"
          ? "DELETE"
          : m[1]?.toUpperCase();
      const path = (m[2] ?? "").replace(/\$\{\w+\s*\?[^/]*$/, "");
      for (const url of base
        ? [base.replace(/\/$/, "") + path, path, `/api${path}`]
        : [path, `/api${path}`]) {
        const matches = apis.get([file.project, verb, normalized(url)].join(":"));
        if (matches?.length === 1) {
          graph.edge(file.path, matches[0], "api", "客户端请求", file.at(m.index), "inferred");
          break;
        }
      }
    }
  }
}

// Only compare explicit verb/path tables, never prose or example curl commands.
function routeDocumentation(graph: Graph, files: Source[]) {
  const key = (project: string, label: string) =>
    `${project}:${label.replace(/\{[\w-]+\}|:\w+/g, "{}").replace(/\/$/, "")}`;
  const declared = new Set(
    [...graph.nodes.values()].filter((n) => n.kind === "api").map((n) => key(n.project, n.label)),
  );
  for (const file of files) {
    if (!file.path.endsWith("/src/modules/mod.rs")) continue;
    for (const row of file.text.matchAll(
      /^\/\/\/\s*\|\s*(GET|POST|PUT|DELETE|PATCH)\s*\|\s*(\/[\w/{}:.-]+)\s*\|/gm,
    )) {
      const label = `${row[1]} ${row[2]}`;
      if (!declared.has(key(file.project, label)))
        graph.issue(
          file.project,
          file.at(row.index),
          "project-structure",
          "路由索引与实现可能漂移",
          `${label} · 未匹配静态注册`,
          "核对模块挂载前缀、动态路由及索引中的方法与路径",
          "warning",
          "inferred",
        );
    }
  }
}
