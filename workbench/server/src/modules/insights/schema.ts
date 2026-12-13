import { posix } from "node:path";
import { legacyPath } from "../../../../../scripts/layout.mjs";
import type { Source } from "./files.ts";
import type { Graph } from "./graph.ts";

function databaseKey(dir: string) {
  const project = legacyPath(dir);
  if (project === "ranxin-agent-memory") return "memory";
  if (project === "ranxin-data") return "admin";
  return project.replace(/^ranxin-/, "");
}

function owner(database: string, graph: Graph) {
  const project = database === "memory" ? "ranxin-agent-memory" : `ranxin-${database}`;
  const dir = graph.directory(project);
  return graph.projects.has(dir) ? dir : graph.directory("ranxin-data");
}

function statements(file: Source) {
  return file.remember("migration", () => {
    const sql = file.text.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'/g, (m) =>
      " ".repeat(m.length),
    );
    return [
      ...sql.matchAll(
        /\b(CREATE\s+TABLE|ALTER\s+TABLE)\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?(?:public\.)?"?(\w+)"?\s*([^;]*);/gi,
      ),
    ].map((m) => ({
      create: /^create/i.test(m[1] ?? ""),
      table: m[2]?.toLowerCase() ?? "",
      body: m[3] ?? "",
      at: m.index,
      bodyAt: m.index + m[0].length - (m[3]?.length ?? 0) - 1,
    }));
  });
}

export function schema(graph: Graph) {
  const data = graph.directory("ranxin-data");
  const registry = graph.files
    .get(`${data}/server/src/db.rs`)
    ?.text.match(/const\s+BUSINESS_MIGRATIONS\b[^=]*=\s*&\[([\s\S]*?)\];/)?.[1]
    ?.replace(/\/\/[^\n]*/g, "");
  const migrations = [...graph.files.values()]
    .filter((f) => /^ranxin-data\/migrations\/[\w-]+\/[^/]+\.sql$/.test(legacyPath(f.path)))
    .sort((a, b) => a.path.localeCompare(b.path, "en", { numeric: true }));
  for (const file of migrations) {
    const db = file.path.split("/").at(-2) ?? "";
    const project = owner(db, graph);
    const id = graph.node(
      `migration:${file.path}`,
      "migration",
      posix.basename(file.path),
      project,
      file.at(),
      db,
    );
    const relative = file.path.slice(data.length);
    if (db !== "admin" && registry && !registry.includes(relative)) {
      graph.issue(
        data,
        file.at(),
        "database-migrations",
        "迁移未匹配注册清单",
        relative,
        "核对 BUSINESS_MIGRATIONS 中的注册与顺序",
        "error",
      );
    }
    for (const statement of statements(file)) {
      const { table, create, body, bodyAt, at } = statement;
      const key = `table:${db}.${table}`;
      if (create) graph.node(key, "table", table, project, file.at(at), db, []);
      graph.edge(id, key, "database", create ? "建表" : "变更", file.at(at));
      const fields = graph.nodes.get(key)?.fields;
      for (const m of body.matchAll(
        /(?:^|[,(])\s*(?:(ADD\s+(?:COLUMN\s+)?)(?:IF\s+NOT\s+EXISTS\s+)?)?"?([a-z_]\w*)"?\s+([a-z_]\w*(?:\(\d+(?:,\s*\d+)?\))?(?:\[\])?)/gi,
      )) {
        const name = m[2] ?? "";
        if (
          !fields ||
          (!create && !m[1]) ||
          /^(constraint|primary|foreign|check|unique|exclude|references)$/i.test(name)
        )
          continue;
        if (!fields.some((f) => f.startsWith(`${name} `))) fields.push(`${name} ${m[3]}`);
      }
      for (const ref of body.matchAll(
        /\bREFERENCES\s+(?:public\.)?"?(\w+)"?\s*(?:\(([\w,\s]+)\))?/gi,
      )) {
        const column = body
          .slice(0, ref.index)
          .split(/[,(]/)
          .at(-1)
          ?.trim()
          .replace(/^ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?/i, "")
          .match(/^"?(\w+)/)?.[1];
        graph.edge(
          key,
          `table:${db}.${ref[1]?.toLowerCase()}`,
          "foreign-key",
          `${column ?? "FK"} → ${ref[1]}.${ref[2] ?? "PK"}`,
          file.at(bodyAt + ref.index),
        );
      }
    }
  }
  if (migrations.length && !registry)
    graph.issue(
      data,
      migrations[0]?.at() ?? { path: "", line: 1 },
      "database-migrations",
      "无法读取迁移注册清单",
      "未识别 BUSINESS_MIGRATIONS",
      "核对注册方式",
      "info",
      "unknown",
    );
}

export function sqlLinks(
  graph: Graph,
  file: Source,
  from = file.path,
  body = file.text,
  offset = 0,
) {
  const db = databaseKey(file.project);
  for (const m of body.matchAll(/\b(FROM|JOIN|INTO|UPDATE)\s+(?:public\.)?"?([a-z_]\w*)/gi)) {
    const id = `table:${db}.${m[2]?.toLowerCase()}`;
    if (graph.nodes.has(id))
      graph.edge(
        from,
        id,
        "database",
        m[1]?.toUpperCase() ?? "SQL",
        file.at(offset + m.index),
        "inferred",
      );
  }
}
