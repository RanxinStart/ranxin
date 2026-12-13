import { expect, test } from "bun:test";
import { backend } from "../src/modules/insights/backend.ts";
import { owner, Source } from "../src/modules/insights/files.ts";
import { Graph } from "../src/modules/insights/graph.ts";
import { health } from "../src/modules/insights/health.ts";
import { infrastructure } from "../src/modules/insights/infrastructure.ts";
import { schema } from "../src/modules/insights/schema.ts";
import { addReports } from "../src/modules/insights/service.ts";

function sample(input: Record<string, string>) {
  return new Graph(
    new Map(Object.entries(input).map(([p, t]) => [p, new Source(p, owner(p) ?? "", t, "")])),
  );
}
const dir = "ranxin-a/server/src/modules/item";
test("trace pins SQL to individual service functions and follows Rust struct and repository calls", () => {
  const g = sample({
    [`${dir}/mod.rs`]: 'fn routes(){router.route("/items",post(handler::create))}',
    [`${dir}/handler.rs`]: "fn create(){ItemService::write()}",
    [`${dir}/service.rs`]:
      'impl ItemService { fn write(){repository::save()} fn read(){query("SELECT * FROM unrelated")} }',
    [`${dir}/repository.rs`]:
      'fn save(){\nquery("INSERT INTO items VALUES (1)"); // FROM unrelated\n}\nconst Q:&str="SELECT * FROM unrelated";',
    "ranxin-a/web/src/api.ts": 'fetchJSON<Created>("/items", {method:"POST"})',
    "ranxin-data/migrations/a/v1.sql": "CREATE TABLE items(id INT);CREATE TABLE unrelated(id INT);",
  });
  schema(g);
  backend(g);
  let id = "ranxin-a/web/src/api.ts";
  for (const label of [
    "客户端请求",
    "处理函数",
    "ItemService::write",
    "repository::save",
    "INTO",
  ]) {
    const e = g.edges.find((x) => x.from === id && x.label === label);
    expect(e).toBeDefined();
    expect(e?.confidence).toBe("inferred");
    id = e?.to ?? "";
  }
  expect(id).toBe("table:a.items");
  const sql = g.edges.filter((e) => e.from.startsWith("function:") && e.layer === "database");
  expect(sql).toHaveLength(1);
  expect(sql[0]?.line).toBe(2);
});
test("alias mount and literal API base resolve while stale route documentation is flagged", () => {
  const g = sample({
    "ranxin-a/server/src/main.rs": 'fn main(){router.nest("/api",modules::api_routes())}',
    "ranxin-a/server/src/modules/mod.rs":
      '/// | GET | /api/cfg/items/{name} | ok |\n/// | POST | /api/deleted | stale |\nfn api_routes(){router.nest("/cfg",item::admin_routes())}',
    [`${dir}/mod.rs`]: "pub use handler::routes as admin_routes;",
    [`${dir}/handler.rs`]: 'fn routes(){router.route("/items/{id}",get(one))} fn one(){}',
    "ranxin-a/web/src/api.ts": 'const client={baseURL:"/api/cfg"};client.get("/items/10")',
  });
  backend(g);
  expect(g.edges.some((e) => e.label === "客户端请求")).toBe(true);
  expect(g.findings).toHaveLength(1);
  expect(g.findings[0]).toMatchObject({ line: 2, confidence: "inferred" });
});
test("health distinguishes policy conflicts, unknown config and disabled health checks without returning a URL", () => {
  const g = sample({
    "ranxin-a/auth-policy.toml": 'exempt_paths=["/api/admin/*"]\nsecured_paths=["/api/admin/a"]',
    "ranxin-a/docker-compose.yaml":
      "services:\n  server:\n    container_name: a-server\n    depends_on:\n      missing: {}\n      postgres:\n        condition: service_healthy\n  postgres:\n    container_name: a-postgres\n    healthcheck:\n      disable: true",
    "ranxin-a/server/src/config.rs": 'let control=var("CONTROL_URL", "http://unknown.local:90");',
  });
  health(g);
  infrastructure(g);
  expect(g.findings.map((f) => f.title)).toEqual(
    expect.arrayContaining([
      "认证豁免覆盖受保护路径",
      "依赖未在本项目声明",
      "健康依赖未找到有效检查定义",
      "统一认证默认地址与规范不一致",
      "未识别共享签名配置",
    ]),
  );
  expect(JSON.stringify(g.findings)).not.toContain("unknown.local");
});
test("failed provider cannot leak partial findings or errors into the base map", async () => {
  const g = sample({ "ranxin-a/server/src/main.rs": "fn main(){}" });
  const result = await addReports(".", g, {
    name: "mock",
    async merge(_, graph) {
      graph.issue(".", { path: "demo", line: 1 }, "test", "partial", "partial", "partial");
      throw Error("private error");
    },
  });
  expect(result).toBe("本地静态分析");
  expect(g.nodes.size).toBe(1);
  expect(g.findings).toHaveLength(0);
  expect(g.limits.join()).not.toContain("private error");
});
