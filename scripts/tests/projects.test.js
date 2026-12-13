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
    { "clients/desk": [1, "客户端", "桌面", "archived"], "packages/tool": [2, "工具"] },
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
