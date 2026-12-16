import { afterEach, beforeEach, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { projectMap } from "../../workbench/server/src/modules/map/service.ts";
import { resolveTaskContext } from "../task-context.ts";

const repo = join(import.meta.dir, "../..");
const mcp = "apps/ranxin-view/mcp-doc/src/main.rs";
const agentRules = ["docs/standards/mcp-service.md", "docs/standards/http-agent.md"];
let root: string;

function file(name: string, content = "") {
  const path = join(root, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "ranxin-rules-"));
  file("AGENTS.md", "# Root");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test("same-directory override replaces the default only inside its own subtree", () => {
  for (const path of [
    "apps/AGENTS.md",
    "apps/笔记/AGENTS.md",
    "apps/笔记/AGENTS.override.md",
    "apps/笔记/前端/AGENTS.md",
    "apps/笔记/后端/AGENTS.md",
  ])
    file(path, "# Local instructions");
  const localRules = (path: string) =>
    resolveTaskContext(root, [path]).rules.filter((rule) => rule.includes("AGENTS"));
  const expected = [
    "AGENTS.md",
    "apps/AGENTS.md",
    "apps/笔记/AGENTS.override.md",
    "apps/笔记/前端/AGENTS.md",
  ];
  expect(localRules("apps\\笔记\\前端\\删除的文件.ts")).toEqual(expected);
  expect(localRules(join(root, "apps/笔记/前端"))).toEqual(expected);
  file("AGENTS.override.md", " \n\t");
  expect(localRules("apps/其他/新文件.ts")).toEqual(["AGENTS.md", "apps/AGENTS.md"]);
  file("apps/笔记/AGENTS.override.md", "");
  expect(localRules("apps/笔记/前端/新文件.ts")).toContain("apps/笔记/AGENTS.md");
  file("apps/笔记/前端/AGENTS.md", " \r\n\t");
  expect(localRules("apps/笔记/前端/新文件.ts")).toEqual(["AGENTS.md", "apps/AGENTS.md", "apps/笔记/AGENTS.md"]);
  file("AGENTS.override.md", "# Root override");
  expect(localRules("apps/其他/新文件.ts")).toEqual(["AGENTS.override.md", "apps/AGENTS.md"]);
});

test("blank root is not treated as a nonempty default", () => {
  file("AGENTS.md", " \r\n ");
  expect(resolveTaskContext(root, ["apps/test.ts"]).rules).not.toContain("AGENTS.md");
});

test("workbench rules are local, ordered, and do not pull product domains into creative paths", () => {
  const global = "workbench/PROJECT-RULES.md";
  const first = "workbench/projects/benchmark/PROJECT-RULES.md";
  const second = "workbench/projects/home/PROJECT-RULES.md";
  const third = "workbench/projects/blank/PROJECT-RULES.md";
  const parent = "workbench/AGENTS.md";
  for (const path of [global, first, second, parent]) file(path, "# Rules");
  file(third, "  \r\n ");
  file("workbench/projects/legacy/brief.md", "# Legacy");
  const choose = (...paths: string[]) => resolveTaskContext(root, paths);
  expect(choose("workbench/projects/benchmark/html/web/login.vue").rules).toEqual([
    "AGENTS.md", parent, global, first,
  ]);
  expect(choose("workbench/projects").rules).toEqual(["AGENTS.md", parent, global]);
  expect(choose("workbench/projects/benchmarkx").rules).not.toContain(first);
  for (const name of ["legacy", "blank"]) {
    const result = choose("workbench/projects/" + name);
    expect(result.rules).toEqual(["AGENTS.md", parent, global]);
    expect(result.limitations.join(" ")).toContain("沿用工作台通用项目规则");
  }
  expect(choose("workbench/projects/home", "workbench/projects/benchmark").rules).toEqual([
    "AGENTS.md", parent, global, second, first,
  ]);
  const project = { dir: "apps/engine", stack: [] };
  const target = "apps/engine/new.ts";
  expect(resolveTaskContext(root, [target], project).rules).toEqual(["AGENTS.md", global]);
  file("apps/engine/AGENTS.md", "# Local");
  expect(resolveTaskContext(root, [target], project).rules).toEqual(["AGENTS.md", global, "apps/engine/AGENTS.md"]);
  expect(resolveTaskContext(root, ["apps/engineer/new.ts"], project).rules).not.toContain(global);
});

test("git change sets produce the union of per-file rules for every project", async () => {
  execFileSync("git", ["init", "-q"], { cwd: root });
  file(
    "projects.json",
    JSON.stringify({ "apps/view": [0, "网站"], "packages/ui": [1, "组件"], docs: [1, "文档"] }),
  );
  for (const path of [
    "apps/view/mcp-doc/src/接口.rs",
    "apps/view/server/Cargo.toml",
    "packages/ui/package.json",
    "packages/ui/web/login.vue",
    "compose.yaml",
    ...agentRules,
    "docs/standards/dependency-allowlist.md",
    "docs/standards/backend-frontend-structure.md",
    "docs/standards/docker架构标准.md",
    "docs/standards/unified-auth.md",
  ])
    file(path, "{}");
  const { nodes } = await projectMap(root);
  expect(nodes).toHaveLength(4);
  for (const node of nodes) {
    const files = node.files.map((f: { path: string }) => f.path);
    const batch = resolveTaskContext(root, files, node);
    const individual = files.flatMap(
      (path: string) => resolveTaskContext(root, [path], node).rules,
    );
    expect(new Set(batch.rules)).toEqual(new Set(individual));
    expect(Object.keys(batch.ruleReasons)).toEqual(batch.rules);
    if (node.dir === "apps/view")
      expect(batch.rules).toEqual(
        expect.arrayContaining([
          ...agentRules,
          "docs/standards/dependency-allowlist.md",
          "docs/standards/backend-frontend-structure.md",
        ]),
      );
    if (node.dir === "packages/ui") {
      expect(batch.rules).toContain("docs/standards/unified-auth.md");
      expect(batch.rules).not.toContain(agentRules[0]);
    }
    if (node.dir === ".") expect(batch.rules).toContain("docs/standards/docker架构标准.md");
  }
});

test("real MCP and HTTP agent interfaces both require the two protocols", () => {
  for (const path of [mcp, "apps/ranxin-control/server/src/modules/http_agent/mod.rs"]) {
    const context = resolveTaskContext(repo, [path]);
    expect(context.rules).toEqual(expect.arrayContaining(agentRules));
    expect(context.limitations.join(" ")).toContain("任务意图");
  }
  expect(
    resolveTaskContext(repo, ["apps/ranxin-agent-memory/server/src/db/mod.rs"]).rules,
  ).not.toContain(agentRules[0]);
});

test("concrete paths narrow domain rules while project overviews keep stack hints", () => {
  const project = { dir: "infra/ranxin-data", stack: ["Vue", "Compose"] };
  const specific = resolveTaskContext(repo, ["infra/ranxin-data/web/src/types/credentials.ts"], project);
  expect(specific.rules).toEqual(expect.arrayContaining([
    "docs/standards/secrets-management.md",
    "docs/preferences/frontend.md",
  ]));
  expect(specific.rules).not.toContain("docs/standards/docker架构标准.md");
  expect(specific.rules).not.toContain("docs/standards/unified-auth.md");
  expect(specific.rules).not.toContain("docs/troubleshooting/lessons-learned.md");
  expect(specific.ruleReasons["docs/preferences/frontend.md"]).toHaveLength(1);
  const overview = resolveTaskContext(repo, [project.dir], project);
  expect(overview.rules).toEqual(expect.arrayContaining([
    "docs/standards/architecture.md",
    "docs/standards/unified-auth.md",
    "docs/standards/database-migrations.md",
  ]));
});

test("root Compose, linked directories and escapes", () => {
  const rules = resolveTaskContext(repo, ["docker-compose.prod.yaml"]).rules;
  expect(rules).toContain("docs/standards/docker架构标准.md");
  expect(rules).toContain("docs/standards/architecture.md");
  expect(() => resolveTaskContext(root, ["../outside/file"])).toThrow("工作区");
  file("other/AGENTS.md");
  symlinkSync(
    join(root, "other"),
    join(root, "link"),
    process.platform === "win32" ? "junction" : "dir",
  );
  expect(resolveTaskContext(root, ["link/file.ts"]).rules).not.toContain("link/AGENTS.md");
});
