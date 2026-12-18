import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { join } from "node:path";
import { loadConfig } from "../src/config.ts";
import { importReport } from "../src/modules/insights/archify.ts";
import { backend } from "../src/modules/insights/backend.ts";
import { architecture, commit } from "../src/modules/insights/compare.ts";
import { owner, preview, Source } from "../src/modules/insights/files.ts";
import { Graph } from "../src/modules/insights/graph.ts";
import { health } from "../src/modules/insights/health.ts";
import { infrastructure } from "../src/modules/insights/infrastructure.ts";
import { insightsRoutes } from "../src/modules/insights/mod.ts";
import { modules } from "../src/modules/insights/modules.ts";
import { schema } from "../src/modules/insights/schema.ts";
import { createRouter } from "../src/router.ts";

function fixture(data: Record<string, string>) {
  return new Graph(
    new Map(
      Object.entries(data).map(([path, text]) => [
        path,
        new Source(path, owner(path) ?? "", text, ""),
      ]),
    ),
  );
}

describe("project intelligence", () => {
  test("moving services to apps and infra preserves topology, owner, SQL links and Git architecture", () => {
    const flat = {
      "docs/standards/architecture.md": "Host Nginx",
      "docker-compose.yml": "services:\n  gateway:\n    container_name: main-gateway",
      "nginx-gateway/conf.d/main.conf":
        "server_name sample.local; set $target http://memory-entry:80; proxy_pass $target;",
      "ranxin-agent-memory/docker-compose.yaml":
        "services:\n  entry:\n    container_name: memory-entry\n  server:\n    container_name: memory-server",
      "ranxin-agent-memory/nginx/default.conf":
        "location /api { set $api http://server:80; proxy_pass $api; }",
      "ranxin-agent-memory/server/Cargo.toml": "[package]",
      "ranxin-agent-memory/server/src/modules/memory/mod.rs":
        'fn routes(){ router.route("/memories",get(list)); } fn list() { let statement = "SELECT id FROM memories"; }',
      "ranxin-data/migrations/memory/1.sql": "CREATE TABLE memories (id INT);",
      "ranxin-data/server/src/db.rs":
        'const BUSINESS_MIGRATIONS: &[(&str, &str)] = &[("memory","/migrations/memory/1.sql")];',
    };
    const nested = fixture(
      Object.fromEntries(
        Object.entries(flat).map(([path, text]) => [
          path
            .replace(/^(ranxin-agent-memory\/)/, "apps/$1")
            .replace(/^(ranxin-data\/|nginx-gateway\/)/, "infra/$1"),
          text,
        ]),
      ),
    );
    expect(architecture(nested)).toEqual(architecture(fixture(flat)));
    expect(nested.nodes.get("host")?.project).toBe("infra/nginx-gateway");
    expect(nested.edges.filter((e) => e.layer === "route")).toHaveLength(3);
    expect(nested.nodes.get("table:memory.memories")?.project).toBe("apps/ranxin-agent-memory");
    expect(nested.edges.some((e) => e.to === "table:memory.memories" && e.label === "FROM")).toBe(
      true,
    );
    expect([...nested.nodes.values()].some((n) => n.label === "GET /api/memories")).toBe(true);
    expect(nested.findings.some((f) => f.rule === "database-migrations")).toBe(false);
  });
  test("Java and Python imports resolve only inside the owning project", () => {
    const g = fixture({
      "projects/demo/src/main/java/example/Main.java":
        "import example.Util;\nimport other.Lib;\n/*\n import example.Hidden;\n*/",
      "projects/demo/src/main/java/example/Util.java": "class Util {}",
      "projects/demo/src/main/java/example/Hidden.java": "class Hidden {}",
      "projects/other/src/main/java/other/Lib.java": "class Lib {}",
      "experiments/test/main.py": "from src.helper import run\nimport missing",
      "experiments/test/src/helper.py": "def run(): pass",
    });
    modules(g);
    expect(g.edges.map((e) => e.to).sort()).toEqual([
      "experiments/test/src/helper.py",
      "projects/demo/src/main/java/example/Util.java",
    ]);
  });
  test("grouped projects stay separate and protected paths remain excluded", () => {
    expect(owner("projects/image-fill/src/main.ts")).toBe("projects/image-fill");
    expect(owner("experiments/demo/main.py")).toBe("experiments/demo");
    expect(owner("projects/demo/node_modules/vendor/a.ts")).toBeUndefined();
    expect(owner("apps/ranxin-tools/.env")).toBeUndefined();
    expect(owner("projects/../main.ts")).toBeUndefined();
    expect(owner("workbench/projects/demo/main.ts")).toBeUndefined();
  });
  test("compare excludes file bodies, ignores test routes and reports architecture declarations", () => {
    const summary = architecture(
      fixture({
        "ranxin-a/server/src/main.rs":
          'fn main(){ router.route("/ok",get(ok)); }\n#[cfg(test)]\nmod tests {\n fn demo(){ router.route("/fake",post(mock)) }\n}',
        "ranxin-a/docker-compose.yaml":
          "services:\n  web:\n    container_name: demo-web\n    environment:\n      CUSTOM: do-not-include",
      }),
    );
    expect([...summary].sort()).toEqual(["API · ranxin-a · GET /ok", "容器 · ranxin-a · demo-web"]);
  });
  test("rejects options and revision expressions before invoking Git", async () => {
    for (const ref of ["", "../HEAD", "--help", "HEAD:config", "HEAD^", "a..b", "@{0}", "HEAD\n"]) {
      await expect(commit("unused", ref)).rejects.toMatchObject({ status: 400 });
    }
  });
  test("topology matches named containers, service aliases, proxy directives and shared networks", () => {
    const g = fixture({
      "docs/standards/architecture.md": "Host Nginx",
      "docker-compose.yml": "services:\n  gateway:\n    container_name: main-gateway",
      "ranxin-a/docker-compose.yaml":
        "services:\n  nginx:\n    container_name: first-entry\n  api:\n    container_name: first-server\nnetworks:\n  default:\n    name: ranxin-network\n    external: true",
      "nginx-gateway/conf.d/main.conf":
        "server_name sample.local; set $target http://first-entry:80; proxy_pass $target;",
      "ranxin-a/nginx/default.conf":
        "location /api { set $api http://api:80; proxy_pass $api; }\n# proxy_pass http://unknown:80;",
    });
    infrastructure(g);
    expect(g.edges.filter((e) => e.layer === "route").map((e) => e.label)).toEqual([
      "域名转发 · 架构约定",
      "sample.local",
      "/api",
    ]);
    expect(g.edges.filter((e) => e.layer === "network")).toHaveLength(2);
    expect(g.findings).toEqual([]);
  });
  test("reports layer bypass, container conflicts and missing network", () => {
    const g = fixture({
      "docker-compose.yml": "services:\n  gateway:\n    container_name: main-gateway",
      "ranxin-a/docker-compose.yaml": "services:\n  api:\n    container_name: first-server",
      "ranxin-b/docker-compose.yaml": "services:\n  api:\n    container_name: first-server",
      "nginx-gateway/conf.d/main.conf": "location /api { proxy_pass http://first-server:80; }",
    });
    infrastructure(g);
    expect(g.findings.map((f) => f.title)).toEqual(
      expect.arrayContaining([
        "网关出现业务路径",
        "代理目标跨越分层边界",
        "容器名重复",
        "未声明外部共享网络",
      ]),
    );
  });
  test("separates crates, follows local Rust modules, nested routes, handlers, service calls and MCP tools", () => {
    const g = fixture({
      "ranxin-a/server/src/main.rs":
        'mod modules;\nfn main(){Router::new().nest("/api",modules::api_routes())}',
      "ranxin-a/server/src/modules/mod.rs":
        'pub mod item;\nfn api_routes(){Router::new().nest("/items",item::routes())}',
      "ranxin-a/server/src/modules/item/mod.rs":
        'pub mod handler;\nfn routes(){router.route("/{id}",get(handler::find).delete(handler::remove))}',
      "ranxin-a/server/src/modules/item/handler.rs":
        "pub fn find(){service::lookup()}\npub fn remove(){}",
      "ranxin-a/server/src/modules/item/service.rs": 'fn lookup(){query("SELECT id FROM items")}',
      "ranxin-a/mcp/src/main.rs": "mod tools;",
      "ranxin-a/mcp/src/tools.rs": "#[tool]\nasync fn list(){}",
      "ranxin-a/web/src/api.ts": "client.delete('/api/items/123')",
      "ranxin-data/migrations/a/1.sql": "CREATE TABLE items (id INT);",
    });
    modules(g);
    schema(g);
    backend(g);
    expect([...g.nodes.values()].filter((n) => n.kind === "api").map((n) => n.label)).toEqual([
      "GET /api/items/{id}",
      "DELETE /api/items/{id}",
    ]);
    expect(g.edges.map((e) => e.label)).toEqual(
      expect.arrayContaining(["module", "service::lookup", "工具声明", "客户端请求", "FROM"]),
    );
    expect(g.edges.find((e) => e.from.endsWith("mcp/src/main.rs"))?.to).toBe(
      "ranxin-a/mcp/src/tools.rs",
    );
  });
  test("Vue script and React page imports resolve with cycle evidence", () => {
    const g = fixture({
      "clients/desktop/src/router.tsx":
        "import Home from './Home.vue';\nconst routes=[{path:'/',element:<Home/>}]",
      "clients/desktop/src/Home.vue": "<script setup lang='ts'>\nimport '@/router'\n</script>",
    });
    modules(g);
    expect(g.edges.some((e) => e.layer === "page" && e.to.endsWith("Home.vue"))).toBe(true);
    expect(g.findings.some((f) => f.title === "可能的循环依赖" && f.line === 2)).toBe(true);
  });
  test("keeps TS type links and Rust module declarations without reporting runtime cycles", () => {
    const g = fixture({
      "workbench/web/src/main.ts": 'import "./Component.vue"; export type Item = number;',
      "workbench/web/src/Component.vue":
        "<script setup lang='ts'>\nconst identity = <T>(value: T) => value;\nimport { type Item } from './main';\n</script>",
      "workbench/web/src/model.ts": 'import "./types"; export type Model = string;',
      "workbench/web/src/types.ts": 'export type { Model } from "./model";',
      "workbench/web/src/entry.ts":
        'import "./mixed"; export const run = () => true; export type Input = number;',
      "workbench/web/src/mixed.ts": 'import { type Input, run } from "./entry"; run();',
      "ranxin-a/server/src/auth/mod.rs": "mod handler;\npub struct RateLimiter;",
      "ranxin-a/server/src/auth/handler.rs": "use super::RateLimiter;",
      "ranxin-a/server/src/one.rs": "use crate::two::handler;",
      "ranxin-a/server/src/two.rs": "use crate::one::handler;",
    });
    modules(g);
    expect(g.edges.filter((e) => e.label === "类型引用")).toHaveLength(2);
    expect(g.edges.some((e) => e.label === "module" && e.to.endsWith("auth/handler.rs"))).toBe(
      true,
    );
    const cycles = g.findings.filter((f) => f.title === "可能的循环依赖");
    expect(cycles).toHaveLength(2);
    expect(cycles.map((f) => f.path)).toEqual(
      expect.arrayContaining(["workbench/web/src/mixed.ts", "ranxin-a/server/src/two.rs"]),
    );
  });
  test("keeps historical Archify severity as text without merging stale graph edges", () => {
    const g = fixture({ "packages/cli/main.ts": "import './other';", "packages/cli/other.ts": "" });
    const report = {
      schema_version: 1,
      edges: [{ evidence: [{ file: "main.ts", line: 1, to: "other.ts" }] }],
      diagnostics: [
        { code: "coupling/import-cycle", severity: "error", subject: { file: "main.ts" } },
      ],
      ranxin: { at: "2026-12-13T00:10:00Z" },
    };
    expect(importReport(g, "packages/cli", report, true)).toBe(true);
    expect(g.edges).toHaveLength(0);
    expect(g.findings[0]).toMatchObject({
      title: "Archify 历史快照 · coupling/import-cycle",
      severity: "info",
      confidence: "unknown",
    });
    expect(g.findings[0]?.detail).toContain("原报错");
    expect(importReport(g, "packages/cli", report)).toBe(true);
    expect(g.findings[1]?.severity).toBe("error");
    expect(g.edges).toHaveLength(1);
  });
  test("separates databases, follows foreign keys and flags unregistered business migrations", () => {
    const g = fixture({
      "ranxin-data/migrations/a/v1.sql":
        "CREATE TABLE person (id INT, label TEXT); CREATE TABLE child(id INT, owner INT REFERENCES person(id));",
      "ranxin-data/migrations/b/v2.sql":
        "CREATE TABLE person (id UUID); ALTER TABLE person ADD COLUMN IF NOT EXISTS name TEXT;",
      "ranxin-data/server/src/db.rs":
        'const BUSINESS_MIGRATIONS: &[(&str, &str)] = &[("a","/migrations/a/v1.sql")];',
    });
    schema(g);
    expect(g.nodes.get("table:a.person")?.fields).toEqual(["id INT", "label TEXT"]);
    expect(g.nodes.get("table:b.person")?.fields).toEqual(["id UUID", "name TEXT"]);
    expect(g.edges.find((e) => e.layer === "foreign-key")?.to).toBe("table:a.person");
    expect(g.findings).toHaveLength(1);
  });
  test("dependencies and external reports do not expose arbitrary text", () => {
    const g = fixture({
      "packages/cli/package.json": '{"dependencies":{"example":"https://host.local/x"}}',
      "packages/cli/main.ts": "let a=1",
      "packages/cli/shared.ts": "export type Item = number",
    });
    health(g);
    expect(g.projects.get("packages/cli")?.dependencies[0]?.version).toBe("本地或外部引用");
    expect(
      importReport(g, "packages/cli", {
        schema_version: 1,
        edges: [
          {
            evidence: [
              { file: "main.ts", line: 1, to: "shared.ts", typeOnly: true },
              { file: "main.ts", line: 5, to: "shared.ts" },
              { file: "main.ts", line: 1, to: "../outside.ts" },
            ],
          },
        ],
        diagnostics: [
          {
            code: "architecture/boundary",
            message: "private-words",
            evidence: { imports: [{ file: "main.ts", line: 1 }] },
          },
          { code: "unknown", subject: { file: "../../elsewhere" } },
        ],
      }),
    ).toBe(true);
    expect(g.findings.filter((f) => f.title.startsWith("Archify"))).toHaveLength(1);
    expect(g.edges.filter((e) => e.label.startsWith("Archify"))).toHaveLength(1);
    expect(g.edges[0]?.to).toBe("packages/cli/shared.ts");
    expect(JSON.stringify(g.findings)).not.toContain("private-words");
    expect(importReport(g, "packages/cli", { schema_version: 9 })).toBe(false);
  });
  test("read-only source protects credentials, invalid ranges and non-catalog paths", () => {
    const path = "ranxin-tools/server/src/main.rs";
    const g = fixture({ [path]: "fn main(){}\nlet password = placeholder;" });
    expect(preview(g.files, path, 1).lines).toEqual(["fn main(){}", "••• 已隐藏敏感行"]);
    for (const line of [-1, 0, 3, NaN]) expect(() => preview(g.files, path, line)).toThrow();
    for (const p of [
      ".env",
      "ranxin-a/.env.enc",
      "ranxin-a/../../main.rs",
      "ranxin-a/private.ts",
      "ranxin-a/node_modules/demo/index.ts",
      "workbench/projects/p/index.html",
      "clients/demo/C:/hidden.rs",
    ]) {
      expect(owner(p)).toBeUndefined();
      expect(() => preview(g.files, p, 1)).toThrow();
    }
  });
});

const config = loadConfig();
test.skipIf(!existsSync(join(config.repositoryRoot, ".git")))(
  "read-only routes expose bounded project data, reject traversal and reuse analysis",
  async () => {
    const router = createRouter(insightsRoutes(config));
    const request = async (path: string) => {
      const url = new URL(path, "http://127.0.0.1");
      const match = router.match("GET", url.pathname);
      if (!match) throw new Error("missing route");
      return match.handler({
        url,
        req: new IncomingMessage(new Socket()),
        params: {},
        head: false,
        method: "GET",
      });
    };
    expect(router.match("POST", "/api/insights")).toBeNull();
    const equal = JSON.parse(
      String((await request("/api/insights/compare?base=HEAD&head=HEAD")).body),
    );
    expect(equal.added).toEqual([]);
    expect(equal.removed).toEqual([]);
    await expect(request("/api/insights/compare?base=HEAD&head=HEAD~1")).rejects.toMatchObject({
      status: 400,
    });
    const response = await request("/api/insights");
    expect(response.status).toBe(200);
    const summary = JSON.parse(String(response.body));
    expect(summary.coverage.scanned).toBeGreaterThan(0);
    expect(
      (await request("/api/insights/source?path=workbench/server/src/app.ts&line=1")).status,
    ).toBe(200);
    await expect(request("/api/insights/source?path=..%2F.env")).rejects.toMatchObject({
      status: 404,
    });
    const second = JSON.parse(String((await request("/api/insights")).body));
    expect(second.coverage.cached).toBeGreaterThan(0);
  },
  30000,
);
