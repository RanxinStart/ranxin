import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { referenceCaseRoutes } from "../src/modules/reference-cases/mod.ts";
import { createRouter } from "../src/router.ts";

test("案例 API 仅读取固定清单，允许实时更新并拒绝畸形数据", async () => {
  const root = mkdtempSync(join(tmpdir(), "ranxin-cases-"));
  try {
    const router = createRouter(referenceCaseRoutes(root));
    const match = router.match("GET", "/api/reference-cases");
    if (!match) throw new Error("Missing route");
    const context = {
      req: new IncomingMessage(new Socket()),
      url: new URL("http://127.0.0.1/api/reference-cases"),
      method: "GET",
      params: {},
      head: false,
    };
    expect(JSON.parse((await match.handler(context)).body as string)).toEqual([]);
    mkdirSync(join(root, "cases"));
    const catalog = join(root, "cases", "catalog.json");
    const sample = {
      id: "demo",
      title: "标题",
      category: "开发参考",
      tags: ["页面级", "布局类"],
      summary: "简介",
      sources: ["workbench/a.vue"],
      qualities: ["保持稳定"],
      render: { kind: "demo", demo: "layout" },
    };
    writeFileSync(catalog, JSON.stringify([sample]));
    expect(JSON.parse((await match.handler(context)).body as string)).toEqual([sample]);
    writeFileSync(catalog, JSON.stringify([{ ...sample, title: "更新" }]));
    expect(JSON.parse((await match.handler(context)).body as string)[0].title).toBe("更新");
    writeFileSync(catalog, JSON.stringify([{ ...sample, sources: ["../secret"] }]));
    await expect(match.handler(context)).rejects.toMatchObject({ status: 422 });
    expect(router.match("POST", "/api/reference-cases")).toBeNull();
  } finally {
    // 此测试只创建固定目录名和单个已知文件。
    rmSync(join(root, "cases", "catalog.json"), { force: true });
    if (existsSync(join(root, "cases"))) rmdirSync(join(root, "cases"));
    rmdirSync(root);
  }
});
