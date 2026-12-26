import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { extname, isAbsolute, join, posix, relative, sep } from "node:path";
import ts from "typescript";
import type { Plugin } from "vite";
import { parse } from "vue/compiler-sfc";

export type ComponentUsageIndex = {
  files: string[];
  edges: { from: string; to: string }[];
  routes: { path: string; file: string }[];
  unresolvedDynamicImports: number;
};

const moduleId = "virtual:component-usage";
const resolvedModuleId = `\0${moduleId}`;
const scriptExtension = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const declarationFile = /\.d\.[cm]?ts$/;
const resolveExtensions = [".mjs", ".js", ".mts", ".ts", ".jsx", ".tsx"];

// 只读 workbench/web/src 中的普通源码文件，忽略隐藏条目、声明文件和链接。
function sourceFile(path: string) {
  return !declarationFile.test(path) && (path.endsWith(".vue") || scriptExtension.test(path));
}

function sourcePaths(root: string) {
  const files: string[] = [];
  function walk(directory: string, prefix = "") {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "node_modules" || entry.isSymbolicLink())
        continue;
      const file = prefix + entry.name;
      if (entry.isDirectory()) walk(join(directory, entry.name), `${file}/`);
      if (entry.isFile() && sourceFile(file)) files.push(file);
    }
  }
  if (lstatSync(root).isDirectory()) walk(root);
  return files.sort();
}

function scriptKind(language = "js") {
  if (language === "tsx") return ts.ScriptKind.TSX;
  if (language === "jsx") return ts.ScriptKind.JSX;
  return /^(?:[cm]?ts|typescript)$/.test(language) ? ts.ScriptKind.TS : ts.ScriptKind.JS;
}

function staticImport(node: ts.ImportDeclaration) {
  const clause = node.importClause;
  if (!clause) return true;
  if (clause.isTypeOnly) return false;
  const bindings = clause.namedBindings;
  return (
    !!clause.name ||
    !bindings ||
    !ts.isNamedImports(bindings) ||
    !bindings.elements.length ||
    bindings.elements.some((element) => !element.isTypeOnly)
  );
}

function staticExport(node: ts.ExportDeclaration) {
  if (node.isTypeOnly) return false;
  const clause = node.exportClause;
  return (
    !clause ||
    !ts.isNamedExports(clause) ||
    !clause.elements.length ||
    clause.elements.some((element) => !element.isTypeOnly)
  );
}

function literal(node: ts.Node | undefined) {
  return node && ts.isStringLiteralLike(node) ? node.text : undefined;
}

type RouteReference = { path: string; specifier: string };

function unwrap(expression: ts.Expression | undefined): ts.Expression | undefined {
  if (
    expression &&
    (ts.isParenthesizedExpression(expression) ||
      ts.isAsExpression(expression) ||
      ts.isSatisfiesExpression(expression))
  ) {
    return unwrap(expression.expression);
  }
  return expression;
}

function routeProperty(object: ts.ObjectLiteralExpression, name: string) {
  for (const property of object.properties) {
    if (!ts.isPropertyAssignment(property)) continue;
    const key = ts.isIdentifier(property.name) ? property.name.text : literal(property.name);
    if (key === name) return unwrap(property.initializer);
  }
}

function routeReferences(script: ts.SourceFile): RouteReference[] {
  const bindings = new Map<string, string>();
  let root: ts.ArrayLiteralExpression | undefined;
  for (const statement of script.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        const value = unwrap(declaration.initializer);
        if (ts.isIdentifier(declaration.name) && declaration.name.text === "routes") {
          if (value && ts.isArrayLiteralExpression(value)) root = value;
        }
      }
    } else if (ts.isImportDeclaration(statement) && staticImport(statement)) {
      const specifier = literal(statement.moduleSpecifier);
      if (!specifier) continue;
      const clause = statement.importClause;
      if (clause?.name) bindings.set(clause.name.text, specifier);
      if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        for (const binding of clause.namedBindings.elements) {
          if (!binding.isTypeOnly) bindings.set(binding.name.text, specifier);
        }
      }
    }
  }

  function componentSource(expression: ts.Expression | undefined) {
    let candidate = unwrap(expression);
    if (candidate && ts.isIdentifier(candidate)) return bindings.get(candidate.text);
    if (candidate && (ts.isArrowFunction(candidate) || ts.isFunctionExpression(candidate))) {
      if (ts.isBlock(candidate.body)) {
        const [statement, remaining] = candidate.body.statements;
        candidate =
          statement && !remaining && ts.isReturnStatement(statement)
            ? unwrap(statement.expression)
            : undefined;
      } else {
        candidate = unwrap(candidate.body);
      }
    }
    if (
      candidate &&
      ts.isCallExpression(candidate) &&
      candidate.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      return literal(candidate.arguments[0]);
    }
  }

  const references: RouteReference[] = [];
  function visit(records: ts.ArrayLiteralExpression, parent?: string) {
    for (const element of records.elements) {
      const record = unwrap(element);
      if (!record || !ts.isObjectLiteralExpression(record)) continue;
      const segment = literal(routeProperty(record, "path"));
      if (segment === undefined || (parent === undefined && !segment.startsWith("/"))) continue;
      const path = segment.startsWith("/")
        ? segment
        : segment
          ? `${(parent ?? "").replace(/\/$/, "")}/${segment}`
          : (parent ?? "");
      function add(expression: ts.Expression | undefined) {
        const specifier = componentSource(expression);
        if (specifier) references.push({ path, specifier });
      }
      add(routeProperty(record, "component"));
      const named = routeProperty(record, "components");
      if (named && ts.isObjectLiteralExpression(named)) {
        for (const property of named.properties) {
          if (ts.isPropertyAssignment(property)) add(property.initializer);
          if (ts.isShorthandPropertyAssignment(property)) add(property.name);
        }
      }
      const children = routeProperty(record, "children");
      if (children && ts.isArrayLiteralExpression(children)) visit(children, path);
    }
  }
  if (root) visit(root);
  return references;
}

function importsInScript(file: string, source: string, language: string | undefined) {
  const script = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    false,
    scriptKind(language),
  );
  const imports: string[] = [];
  let unresolved = 0;
  function visit(node: ts.Node) {
    let specifier: string | undefined;
    if (ts.isImportDeclaration(node) && staticImport(node)) {
      specifier = literal(node.moduleSpecifier);
    } else if (ts.isExportDeclaration(node) && staticExport(node)) {
      specifier = literal(node.moduleSpecifier);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      !node.isTypeOnly &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      specifier = literal(node.moduleReference.expression);
    } else if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        specifier = literal(node.arguments[0]);
        if (specifier === undefined) unresolved++;
      } else if (
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isMetaProperty(node.expression.expression) &&
        node.expression.expression.keywordToken === ts.SyntaxKind.ImportKeyword &&
        node.expression.name.text === "glob"
      ) {
        // 不将 glob 或运行时表达式猜测为已确认的引用。
        unresolved++;
      }
    }
    if (specifier) imports.push(specifier);
    ts.forEachChild(node, visit);
  }
  visit(script);
  const routes = file === "router.ts" ? routeReferences(script) : [];
  return { imports, unresolved, routes };
}

function importsInSource(file: string, content: string) {
  if (!file.endsWith(".vue")) return importsInScript(file, content, extname(file).slice(1));

  const { descriptor } = parse(content, { filename: file, sourceMap: false, ignoreEmpty: false });
  const imports: string[] = [];
  let unresolved = 0;
  for (const block of [descriptor.script, descriptor.scriptSetup]) {
    if (!block) continue;
    if (block.src) imports.push(block.src);
    const result = importsInScript(file, block.content, block.lang);
    imports.push(...result.imports);
    unresolved += result.unresolved;
  }
  return { imports, unresolved, routes: [] };
}

function resolveSource(from: string, specifier: string, files: ReadonlySet<string>) {
  if (specifier.includes("\\") || /[?&](?:raw|url)(?:[=&]|$)/.test(specifier)) return;
  const path = specifier.split(/[?#]/, 1)[0] ?? "";
  const alias = path.startsWith("@/")
    ? path.slice(2)
    : path.startsWith("/src/")
      ? path.slice(5)
      : "";
  const raw =
    path.startsWith("./") || path.startsWith("../") || path === "." || path === ".."
      ? posix.join(posix.dirname(from), path)
      : alias;
  if (!raw) return;
  const target = posix.normalize(raw);
  if (target === ".." || target.startsWith("../") || posix.isAbsolute(target)) return;
  if (files.has(target)) return target;
  // 与 Vite 一样允许 TS 源码通过对应的运行时 JS 扩展名导入。
  const extension = extname(target);
  const sourceExtensions =
    extension === ".js"
      ? [".ts", ".tsx"]
      : extension === ".jsx" || extension === ".mjs" || extension === ".cjs"
        ? [extension.replace("j", "t")]
        : [];
  for (const candidate of sourceExtensions) {
    const file = target.slice(0, -extension.length) + candidate;
    if (files.has(file)) return file;
  }
  for (const candidate of resolveExtensions) {
    if (files.has(target + candidate)) return target + candidate;
  }
  return resolveExtensions
    .map((candidate) => posix.join(target, `index${candidate}`))
    .find((file) => files.has(file));
}

export function buildComponentUsageIndex(
  sourceRoot: string,
  cache?: Map<string, ReturnType<typeof importsInSource>>,
): ComponentUsageIndex {
  const files = sourcePaths(sourceRoot);
  const knownFiles = new Set(files);
  if (cache) {
    for (const path of cache.keys()) if (!knownFiles.has(path)) cache.delete(path);
  }
  const edges: ComponentUsageIndex["edges"] = [];
  const routes: ComponentUsageIndex["routes"] = [];
  let unresolvedDynamicImports = 0;
  for (const from of files) {
    let parsed = cache?.get(from);
    if (!parsed) {
      parsed = importsInSource(from, readFileSync(join(sourceRoot, from), "utf8"));
      cache?.set(from, parsed);
    }
    unresolvedDynamicImports += parsed.unresolved;
    for (const route of parsed.routes) {
      const file = resolveSource(from, route.specifier, knownFiles);
      if (file && !routes.some((item) => item.path === route.path && item.file === file)) {
        routes.push({ path: route.path, file });
      }
    }
    const targets = new Set<string>();
    for (const specifier of parsed.imports) {
      const to = resolveSource(from, specifier, knownFiles);
      if (to && to !== from) targets.add(to);
    }
    for (const to of [...targets].sort()) edges.push({ from, to });
  }
  return { files, edges, routes, unresolvedDynamicImports };
}

export function componentUsageIndex(sourceRoot: string): Plugin {
  let snapshot: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cache: Map<string, ReturnType<typeof importsInSource>> | undefined;
  return {
    name: "workbench-component-usage",
    resolveId(id) {
      if (id === moduleId) return resolvedModuleId;
    },
    load(id) {
      if (id !== resolvedModuleId) return;
      const index = buildComponentUsageIndex(sourceRoot, cache);
      for (const file of index.files) this.addWatchFile(join(sourceRoot, file));
      snapshot = JSON.stringify(index);
      return `export default ${snapshot};`;
    },
    configureServer(server) {
      cache = new Map();
      const environment = server.environments.client;
      server.watcher.on("all", (event, file) => {
        if (!["add", "change", "unlink"].includes(event)) return;
        const local = relative(sourceRoot, file);
        const segments = local.split(sep);
        if (isAbsolute(local) || segments.some((entry) => entry.startsWith("."))) return;
        if (!sourceFile(local)) return;
        cache?.delete(segments.join("/"));
        clearTimeout(timer);
        timer = setTimeout(async () => {
          const module = environment.moduleGraph.getModuleById(resolvedModuleId);
          if (!module || !snapshot) return;
          try {
            const next = JSON.stringify(buildComponentUsageIndex(sourceRoot, cache));
            if (next !== snapshot) await environment.reloadModule(module);
          } catch {
            // 保存时的临时文件变动不清空最后一次有效快照，等待下一次源码事件。
            server.config.logger.warn("[组件引用索引] 暂时无法更新，等下一次源码修改重试。");
          }
        }, 100);
      });
    },
    closeBundle() {
      clearTimeout(timer);
    },
  };
}
