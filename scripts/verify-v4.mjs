import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { createWorkbenchServer } from "../workbench/server/src/app.ts";
import { loadConfig } from "../workbench/server/src/config.ts";

// Integration checks against the local V4 checkout. No writes to the user's workspace.
const config = loadConfig();
const server = createWorkbenchServer(config);
try {
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const origin = "http://127.0.0.1:" + server.address().port;
  async function get(path, status = 200) {
    const res = await fetch(origin + "/api/" + path, { signal: AbortSignal.timeout(90000) });
    assert.equal(res.status, status, path);
    if (status === 200) return res.json();
  }
  const catalog = JSON.parse(await readFile(join(config.rulesRoot, "catalog.json"), "utf8"));
  const source = catalog.documents.find((d) => d.id === "v4-checklist")?.source;
  assert.equal(source, "docs/archive/v4/V4-CHECKLIST.md");
  const checklist = await readFile(join(config.repositoryRoot, source), "utf8");
  assert.equal(checklist.match(/^- \[[ x]\]/gm)?.length, 165, "确认范围应保留全部 165 项");
  assert.equal(checklist.match(/^- \[x\]/gm)?.length, 165, "仍有未验收项目");
  const links = [...checklist.matchAll(/^- \[x\].*\]\(([^)]+)\)$/gm)];
  assert.equal(links.length, 165, "缺少验收依据");
  const known = new Set(
    (await import("node:child_process"))
      .execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
        cwd: config.repositoryRoot,
        encoding: "utf8",
      })
      .split("\0"),
  );
  for (const [, file] of links)
    assert(known.has(posix.join(posix.dirname(source), file)), "验收依据文件缺失 " + file);
  const map = await get("project-map");
  assert.deepEqual(map.errors, []);
  const registry = JSON.parse(await readFile(join(config.repositoryRoot, "projects.json"), "utf8"));
  for (const key of Object.keys(registry))
    assert(
      map.nodes.some((n) => n.dir === key),
      key,
    );
  const { entries } = await get("registry");
  assert.equal(entries.length, Object.keys(registry).length);
  for (const entry of entries) assert.equal(entry.name, registry[entry.dir][1]);
  const data = await get("insights");
  const ids = new Set(data.nodes.map((n) => n.id));
  assert(
    data.edges.every((e) => ids.has(e.from) && ids.has(e.to)),
    "存在悬空关系",
  );
  for (const layer of [
    "network",
    "route",
    "api",
    "auth",
    "mcp",
    "database",
    "foreign-key",
    "import",
    "page",
    "call",
  ])
    assert(
      data.edges.some((e) => e.layer === layer),
      layer,
    );
  const chain = (start, steps) => {
    let current = data.nodes.filter(start);
    for (const step of steps) {
      const next = new Set(
        data.edges.filter((e) => current.some((n) => n.id === e.from)).map((e) => e.to),
      );
      current = data.nodes.filter((n) => next.has(n.id) && step(n));
      assert(current.length, "链路中断 " + step);
    }
  };
  chain(
    (n) => n.kind === "host",
    [(n) => n.kind === "gateway", (n) => n.kind === "entry", (n) => n.kind === "service"],
  );
  chain(
    (n) => n.label === "GET /api/memories",
    [
      (n) => n.kind === "handler",
      (n) => n.id.startsWith("function:"),
      (n) => n.id.endsWith(":list_rows"),
      (n) => n.id === "table:memory.memories",
    ],
  );
  const evidence = data.edges.find(
    (e) => e.from.endsWith(":list_rows") && e.to === "table:memory.memories",
  );
  assert(evidence);
  await get(
    "insights/source?" + new URLSearchParams({ path: evidence.path, line: String(evidence.line) }),
  );
  await get("baselines?base=..%2Fbad", 400);
  assert((await get("insights")).coverage.cached > 0);
  if (process.argv.includes("--archify")) {
    assert(data.coverage.engine.includes("Archify"));
    assert(data.edges.some((e) => e.label.startsWith("Archify")));
    const counts = data.coverage.limits.join(" ").match(/Archify 已载入 (\d+)\/(\d+)/);
    assert(counts && Number(counts[1]) > 0 && counts[1] === counts[2], "Archify 报告不完整");
  }
  const git = await get("git?base=v3&head=v4");
  assert(git.files.length && !git.local && git.tips.length);
  const delta = await get("insights/compare?base=v3&head=v4");
  assert(delta.added.length > 0);
  const options = (await get("jobs")).options;
  for (const [dir, action] of [
    ["apps/ranxin-tools", "dev"],
    ["apps/ranxin-control", "build"],
    ["apps/ranxin-agent-memory", "test"],
  ]) {
    assert(
      options.some((o) => o.dir === dir && o.actions.includes(action)),
      dir + " " + action,
    );
  }
  assert((await get("rules")).documents.length);
  assert(Array.isArray((await get("projects")).projects));
  console.log(
    "V4 真实工作区验收通过",
    map.nodes.length,
    "个目录",
    data.edges.length,
    "条关系",
    delta.added.length,
    "条新增架构记录",
    data.coverage.engine,
  );
} finally {
  server.close();
}
