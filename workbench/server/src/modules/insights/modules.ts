import { posix } from "node:path";
import ts from "typescript";
import type { Location } from "../../../../shared/insights.ts";
import type { Source } from "./files.ts";
import type { Graph } from "./graph.ts";

export const script = /\.(?:[mc]?[jt]sx?|vue)$/;
type Link = {
  at: number;
  request: string;
  type: "use" | "module" | "import" | "java" | "python";
  typeOnly?: boolean;
};

function typeOnlyImports(text: string, path: string, kind?: ts.ScriptKind) {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, kind);
  const offsets = new Set<number>();
  for (const node of file.statements) {
    let typeOnly = false;
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const bindings = clause?.namedBindings;
      typeOnly =
        !!clause &&
        (clause.isTypeOnly ||
          (!clause.name &&
            !!bindings &&
            ts.isNamedImports(bindings) &&
            bindings.elements.length > 0 &&
            bindings.elements.every((item) => item.isTypeOnly)));
    } else if (ts.isExportDeclaration(node)) {
      const clause = node.exportClause;
      typeOnly =
        node.isTypeOnly ||
        (!!clause &&
          ts.isNamedExports(clause) &&
          clause.elements.length > 0 &&
          clause.elements.every((item) => item.isTypeOnly));
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      node.isTypeOnly &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      const target = node.moduleReference.expression;
      if (target) offsets.add(target.getStart(file));
    }
    if (
      typeOnly &&
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier
    )
      offsets.add(node.moduleSpecifier.getStart(file));
  }
  return offsets;
}
function scriptLinks(file: Source): Link[] {
  const code = file.path.endsWith(".vue")
    ? [...file.text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map((m) => ({
        text: m[2] ?? "",
        start: m.index + m[0].indexOf(">") + 1,
        kind: /\blang\s*=\s*["'](?:tsx|jsx)["']/i.test(m[1] ?? "")
          ? ts.ScriptKind.TSX
          : ts.ScriptKind.TS,
      }))
    : [{ text: file.text, start: 0, kind: undefined }];
  return code.flatMap(({ text, start, kind }) => {
    const typeOnly = /\btype\b/.test(text)
      ? typeOnlyImports(text, file.path, kind)
      : new Set<number>();
    return ts.preProcessFile(text, true, true).importedFiles.map((m) => ({
      at: m.pos + start,
      request: m.fileName.split("?")[0] ?? "",
      type: "import" as const,
      typeOnly: typeOnly.has(m.pos),
    }));
  });
}
function rustLinks(file: Source): Link[] {
  const links: Link[] = [];
  for (const m of file.text.matchAll(
    /^\s*(?:pub(?:\([\w:]+\))?\s+)?(?:mod\s+(\w+)\s*;|use\s+((?:crate|super|self)::[\w:]+))/gm,
  )) {
    links.push({
      at: m.index + m[0].search(/\S/),
      request: m[1] ?? m[2] ?? "",
      type: m[1] ? "module" : "use",
    });
  }
  return links;
}
// Limit these imports to source roots of this project. Never inspect installed
// packages or follow an import request outside the already validated catalogue.
function projectLinks(file: Source): Link[] {
  if (file.path.endsWith(".java")) {
    const source = file.text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) =>
      m.replace(/[^\n]/g, " "),
    );
    return [...source.matchAll(/^[ \t]*import\s+(?:static\s+)?([\w$]+(?:\.[\w$]+)+)\s*;/gm)].map(
      (m) => ({ at: m.index, request: m[1] ?? "", type: "java" }),
    );
  }
  if (file.path.endsWith(".py")) {
    return [...file.text.matchAll(/^[ \t]*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/gm)].map(
      (m) => ({ at: m.index, request: m[1] ?? m[2] ?? "", type: "python" }),
    );
  }
  return file.path.endsWith(".rs") ? rustLinks(file) : scriptLinks(file);
}

function resolveLink(graph: Graph, file: Source, link: Link) {
  const { type, request } = link;
  const dir = posix.dirname(file.path);
  const root = `${dir.split("/src")[0]}/src`;
  if (type === "java") {
    const parts = request.split(".");
    while (parts.length > 1) {
      for (const source of ["src/main/java", "src/test/java", "src"]) {
        const path = `${file.project}/${source}/${parts.join("/")}.java`;
        if (graph.files.has(path)) return path;
      }
      parts.pop();
    }
    return;
  }
  if (type === "python") {
    if (!/^\.?\w+(?:\.\w+)*$/.test(request)) return;
    const local = request.startsWith(".");
    const name = request.replace(/^\./, "").replaceAll(".", "/");
    for (const source of local ? [dir] : [file.project, file.project + "/src"]) {
      for (const suffix of [".py", "/__init__.py"]) {
        const path = `${source}/${name}${suffix}`;
        if (graph.files.has(path)) return path;
      }
    }
    return;
  }
  if (type === "import") {
    if (!/^(@\/|\.\/|\.\.\/)/.test(request)) return;
    const base = request.startsWith("@/")
      ? posix.join(root, request.slice(2))
      : posix.join(dir, request);
    const direct = base.replace(/\.[cm]?js$/, "");
    for (const path of [base, direct, `${direct}/index`]) {
      for (const suffix of ["", ".ts", ".tsx", ".vue", ".js", ".jsx", ".mjs", ".mts"]) {
        if (graph.files.has(path + suffix)) return path + suffix;
      }
    }
    return;
  }
  const parent = /\/(?:main|lib|mod)\.rs$/.test(file.path) ? dir : file.path.slice(0, -3);
  const parts = request.split("::");
  let base = parent;
  if (parts[0] === "crate") {
    base = root;
    parts.shift();
  }
  while (parts[0] === "super") {
    base = posix.dirname(base);
    parts.shift();
  }
  if (parts[0] === "self") parts.shift();
  while (parts.length) {
    const path = posix.join(base, ...parts);
    for (const suffix of [".rs", "/mod.rs"])
      if (graph.files.has(path + suffix)) return path + suffix;
    parts.pop();
  }
}

function pages(graph: Graph, file: Source, links: Link[]) {
  const text = file.text;
  if (
    !/(?:createRouter|createBrowserRouter|<Route\b|\brouter[/.]|routes\s*[:=])/.test(
      `${text} ${file.path}`,
    )
  )
    return;
  for (const m of text.matchAll(/(?:\bpath\s*:\s*|<Route\s+path=)["']([^\s"']{1,160})["']/g)) {
    const label = m[1] ?? "";
    const start = m.index + m[0].length;
    const block = text.slice(start, start + 400).split(/\bpath\s*:|<Route\s+path=/)[0] ?? "";
    const component = block.match(
      /(?:component\s*:\s*|element\s*:\s*(?:\(\s*)?<|element=\{<)([A-Z]\w*)/,
    )?.[1];
    const link =
      links.find((l) => l.at >= start && l.at < start + block.length) ??
      (component
        ? links.find((l) =>
            text.slice(Math.max(0, l.at - 110), l.at).includes(`import ${component} `),
          )
        : undefined);
    const destination = link ? resolveLink(graph, file, link) : undefined;
    const loc = file.at(m.index);
    const id = graph.node(
      `page:${file.path}:${m.index}`,
      "page",
      label,
      file.project,
      loc,
      component ?? destination ?? "路由声明",
    );
    graph.edge(
      id,
      destination ?? file.path,
      "page",
      destination ? "页面组件" : "声明文件",
      loc,
      destination ? "inferred" : "declared",
    );
  }
}

export function modules(graph: Graph) {
  const imports = new Map<string, Set<string>>();
  const dependents = new Map<string, Set<string>>();
  const source = new Map<string, Location>();
  for (const file of graph.files.values()) {
    const web = script.test(file.path);
    if (!web && !/\.(?:rs|py|java)$/.test(file.path)) continue;
    const links = file.remember("imports", () => projectLinks(file));
    const deps = new Set<string>();
    imports.set(file.path, deps);
    for (const l of links) {
      const target = resolveLink(graph, file, l);
      if (!target || target === file.path) continue;
      const loc = file.at(l.at);
      graph.edge(
        file.path,
        target,
        "import",
        l.typeOnly ? "类型引用" : l.type,
        loc,
        l.type === "module" || l.typeOnly ? "declared" : "inferred",
      );
      // Rust 的 mod 声明只描述归属，TS 的纯类型边在运行时被擦除。
      if (l.type === "module" || l.typeOnly) continue;
      if (!dependents.has(target)) dependents.set(target, new Set());
      dependents.get(target)?.add(file.path);
      deps.add(target);
      source.set(`${file.path}→${target}`, loc);
    }
    if (web) pages(graph, file, links);
  }
  // Iterative DFS records witnessed back edges without recursive stack growth.
  const done = new Set<string>();
  for (const file of graph.files.values()) {
    const deps = imports.get(file.path);
    if (!deps) continue;
    const complexity = file.remember(
      "branches",
      () => 1 + (file.text.match(/\b(?:if|match|for|while|case|catch)\b|&&|\|\|/g)?.length ?? 0),
    );
    const degree = dependents.get(file.path)?.size ?? 0;
    graph.projects
      .get(file.project)
      ?.hotspots.push({ ...file.at(), complexity, imports: deps.size, dependents: degree });
    if (complexity > 120 || deps.size > 24 || degree > 25) {
      graph.issue(
        file.project,
        file.at(),
        "project-structure",
        "模块热点",
        `${posix.basename(file.path)} · 分支词 ${complexity} · 引用 ${deps.size} · 被引用 ${degree}`,
        "按责任边界检查模块，排除入口汇总文件和类型引用",
        "info",
      );
    }
    if (done.has(file.path)) continue;
    const stack = [{ id: file.path, children: deps.values() }];
    const visiting = new Set([file.path]);
    while (stack.length) {
      const last = stack.at(-1);
      if (!last) break;
      const next = last.children.next();
      if (next.done) {
        done.add(last.id);
        visiting.delete(last.id);
        stack.pop();
      } else if (visiting.has(next.value)) {
        const chain = stack
          .slice(stack.findIndex((s) => s.id === next.value))
          .map((s) => s.id)
          .concat(next.value);
        graph.issue(
          graph.files.get(last.id)?.project ?? file.project,
          source.get(`${last.id}→${next.value}`) ?? file.at(),
          "project-structure",
          "可能的循环依赖",
          chain.slice(0, 12).join(" → "),
          "核对引用是否在运行时生效，再决定是否拆分共享契约",
        );
      } else if (!done.has(next.value)) {
        stack.push({
          id: next.value,
          children: (imports.get(next.value) ?? new Set<string>()).values(),
        });
        visiting.add(next.value);
      }
    }
  }
  for (const p of graph.projects.values()) {
    p.hotspots.sort((a, b) => b.complexity - a.complexity || b.dependents - a.dependents);
  }
}
