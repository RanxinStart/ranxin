import { lstatSync } from "node:fs";
import { isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { legacyPath } from "./layout.mjs";

const architecture = "docs/standards/architecture.md";
const docker = "docs/standards/docker架构标准.md";
const migrations = "docs/standards/database-migrations.md";
const auth = "docs/standards/unified-auth.md";
const frontend = "docs/preferences/frontend.md";

// Domain selection only needs path metadata. Never read the changed files.
const domains: [RegExp, string, ...string[]][] = [
  [
    /(^|\/)((docker-)?compose([.-][^/]*)?\.ya?ml|Dockerfile([.-][^/]*)?|\.dockerignore)$/i,
    "容器或编排配置",
    architecture,
    docker,
  ],
  [/(^|\/)(nginx-gateway|gateway|entry|lifecycle)([./_-]|$)/i, "路由或生命周期", architecture],
  [/(^|\/)migrations?(\/|$)|\.sql$/i, "数据库迁移或 SQL", migrations],
  [/(^|[/._-])(auth|login|jwt|users?|accounts?)([/._-]|$)/i, "鉴权或账号", auth],
  [
    /(^|[/._-])(env|credentials?|secrets?)([/._-]|$)/i,
    "环境配置或凭证",
    "docs/standards/secrets-management.md",
  ],
  [
    /(^|[/._-])mcp([/._-]|$)|(^|\/)(http[-_])?agent([./]|$)|[-_]agent\.[^/]+$/i,
    "MCP 或 Agent 接口",
    "docs/standards/mcp-service.md",
    "docs/standards/http-agent.md",
  ],
  [
    /(^|\/)(package\.json|Cargo\.toml|pyproject\.toml|requirements[^/]*\.txt|build\.gradle(\.kts)?|pom\.xml|go\.mod)$/i,
    "依赖清单",
    "docs/standards/dependency-allowlist.md",
  ],
  [
    /(^|\/)(web|server|api|frontend|backend)(\/|$)/i,
    "前后端或 API 模块",
    "docs/standards/backend-frontend-structure.md",
  ],
  [/(^|\/)(web|frontend)(\/|$)|\.(vue|jsx|tsx)$/i, "前端路径", frontend],
  [
    /(^|\/)(deploy|release|build|rollback)([./_-]|$)/i,
    "构建或发布",
    "docs/guides/build-release.md",
  ],
  [
    /(^|\/)AGENTS(\.override)?\.md$|^docs\/(rules\/|.*\.md$)/i,
    "规则或文档展示",
    "docs/guides/how-to-write-ai-rules.md",
    "docs/guides/rule-visualization.md",
  ],
];

export function resolveTaskContext(
  root: string,
  paths: readonly string[],
  project?: { dir: string; stack: readonly string[] },
) {
  const selected = new Map<string, Set<string>>();
  const limitations = new Set([
    "路径与技术栈只能推断部分规则。请结合任务意图补查跨系统设计、新增依赖、部署及视觉选型等要求。",
    "局部规则仅适用于所在子树。历史经验仅供参考。",
  ]);
  const directories = new Map<string, boolean>([[".", true]]);
  const visited = new Set<string>();
  function directory(dir: string): boolean {
    const known = directories.get(dir);
    if (known !== undefined) return known;
    const stat = directory(posix.dirname(dir))
      ? lstatSync(join(root, dir), { throwIfNoEntry: false })
      : undefined;
    if (stat?.isSymbolicLink()) limitations.add("目标路径含链接，已跳过链接内的规则。");
    const valid = !!stat?.isDirectory();
    directories.set(dir, valid);
    return valid;
  }
  function regular(file: string) {
    if (!directory(posix.dirname(file))) return false;
    const stat = lstatSync(join(root, file), { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) limitations.add(`规则为链接，需人工核对 ${file}`);
    return stat?.isFile();
  }
  function add(file: string, reason: string) {
    const existing = selected.get(file);
    if (existing) existing.add(reason);
    else if (regular(file)) selected.set(file, new Set([reason]));
    else {
      limitations.add(`规则缺失或路径含链接，需人工核对 ${file}`);
    }
  }
  function ancestors(dir: string) {
    if (visited.has(dir)) return;
    if (dir !== ".") ancestors(posix.dirname(dir));
    visited.add(dir);
    const override = posix.join(dir, "AGENTS.override.md");
    const base = posix.join(dir, "AGENTS.md");
    if (regular(override)) add(override, "同目录 override 优先");
    else if (dir === "." || regular(base))
      add(base, dir === "." ? "仓库根规则" : "目标路径的局部规则");
  }

  ancestors(".");
  const files = paths.map((path) => {
    const file = relative(root, resolve(root, path.replaceAll("\\", "/")))
      .split(sep)
      .join("/");
    if (isAbsolute(file) || file === ".." || file.startsWith("../"))
      throw new Error("目标路径必须位于工作区内");
    return file || ".";
  });
  for (const file of files) ancestors(directory(file) ? file : posix.dirname(file));
  if (project?.stack.includes("Compose"))
    for (const rule of [architecture, docker, auth]) add(rule, "项目使用 Compose");
  if (project?.stack.some((tech) => ["Vue", "React", "Preact", "Tauri"].includes(tech)))
    add(frontend, "项目前端技术栈");
  if (project && legacyPath(project.dir) === "ranxin-data") add(migrations, "数据基础设施项目");
  for (const file of files)
    for (const [pattern, reason, ...rules] of domains)
      if (pattern.test(file)) for (const rule of rules) add(rule, reason);
  add("docs/guides/ai-workflows.md", "通用工程流程");
  add("docs/troubleshooting/lessons-learned.md", "历史经验参考");
  return {
    rules: [...selected.keys()],
    ruleReasons: Object.fromEntries([...selected].map(([file, reasons]) => [file, [...reasons]])),
    limitations: [...limitations],
  };
}
