const { test, expect, afterEach } = require("bun:test");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { inventory } = require("../projects");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ranxin-projects-"));
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

test("client and package folders stay separate and archived projects remain visible", () => {
  for (const dir of ["clients/desk", "packages/tool", "clients/new"])
    fs.mkdirSync(path.join(root, dir), { recursive: true });
  const result = inventory(
    root,
    {
      "clients/desk": [1, "客户端", "桌面", "archived"],
      "packages/tool": [2, "工具"],
    },
    " M clients/desk/a.ts\0?? packages/tool/a.ts\0?? clients/new/b.ts\0",
    true,
  );
  expect(result.rows.map((r) => [r.dir, r.state, r.changes])).toEqual([
    [".", "active", 0],
    ["clients/desk", "archived", 1],
    ["packages/tool", "active", 1],
    ["clients/new", "discovered", 1],
  ]);
  expect(result.errors).toEqual(["未登记目录 clients/new"]);
});

test("group files by directory and sort by priority", () => {
  for (const dir of ["app", "core"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
  const { rows, errors } = inventory(
    root,
    { app: [1, "应用"], core: [0, "共享"] },
    " M README.md\0D  app/旧名\0A  core/new name\0?? app/新文件\0",
  );
  expect(errors).toEqual([]);
  expect(rows.map((r) => [r.dir, r.changes])).toEqual([
    [".", 1],
    ["core", 1],
    ["app", 2],
  ]);
});

test("report missing, malformed, nested Git and unregistered directories", () => {
  fs.mkdirSync(path.join(root, "extra", ".git"), { recursive: true });
  const result = inventory(root, { missing: [1, "应用"], "../outside": [0, "错误"] }, "");
  expect(result.errors).toHaveLength(4);
  expect(result.rows.find((r) => r.dir === "extra").name).toBe("待登记");
});
test("detect duplicate package names and inner Git files without scanning build output", () => {
  for (const dir of ["clients/a", "clients/b"]) {
    fs.mkdirSync(path.join(root, dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(root, dir, "package.json"), JSON.stringify({ name: "same" }));
  }
  fs.writeFileSync(path.join(root, "clients/a/src/.git"), "");
  fs.mkdirSync(path.join(root, "clients/b/target/.git"), { recursive: true });
  expect(
    inventory(root, { "clients/a": [1, "A"], "clients/b": [1, "B"] }, "").errors.sort(),
  ).toEqual(["发现独立 Git clients/a/src", "重复包名 clients/a / clients/b"].sort());
});

test("workspace groups retain metadata and map changes to exact child projects", () => {
  const dirs = ["apps/a", "infra/b", "experiments/c", "projects/d"];
  for (const dir of dirs) fs.mkdirSync(path.join(root, dir), { recursive: true });
  fs.mkdirSync(path.join(root, "docs/archive/v4"), { recursive: true });
  dirs.push("docs");
  const meta = { description: "本机项目", domain: "", deployable: false, todos: ["检查"] };
  const catalog = Object.fromEntries(dirs.map((d) => [d, [1, d, "工具", "active", meta]]));
  const result = inventory(root, catalog, " M apps/a/a.ts\0?? projects/d/file.txt\0", true);
  expect(result.errors).toEqual([]);
  expect(
    result.rows
      .filter((r) => r.changes)
      .map((r) => r.dir)
      .sort(),
  ).toEqual(["apps/a", "projects/d"]);
  expect(result.rows.find((r) => r.dir === "experiments/c").metadata).toEqual(meta);
  expect(inventory(root, { "apps/a": [1, "A", "工具", "active", {}] }, "").errors).toContain(
    "登记格式错误 apps/a",
  );
});
