import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { catalog } from "../src/modules/jobs/catalog.ts";
import { devServices } from "../src/modules/jobs/dev.ts";

test("automatic Ranxin projects and manual external registrations stay separate", () => {
  const base = mkdtempSync(join(tmpdir(), "rx-catalog-"));
  try {
    const repo = join(base, "ranxin"),
      other = join(base, "ranxin-next"),
      own = join(repo, "apps", "demo");
    mkdirSync(own, { recursive: true });
    mkdirSync(other);
    writeFileSync(
      join(repo, "projects.json"),
      JSON.stringify({ "apps/old": [0, "old", "", "archived"] }),
    );
    mkdirSync(join(repo, "apps", "old"));
    const registry = catalog(repo, base);
    expect(registry.mine().map((p) => p.dir)).toEqual(["apps/demo"]);
    expect(registry.read()).toEqual([]);
    const input = { name: "test", path: other, kind: "watch", port: 5132 };
    for (const port of [23600, 23601, 23602, 23611, 23612, 23613, 23614, 23615, 23616])
      expect(() => registry.add({ ...input, port })).toThrow("保留端口");
    expect(() => registry.add({ ...input, path: own })).toThrow();
    expect(() => registry.add({ ...input, project: "apps/demo" })).toThrow();
    const saved = registry.add(input);
    expect(() => registry.add(input)).toThrow();
    expect(catalog(repo, base).read()).toEqual([saved]);
    const linked = registry.add({ ...input, externalId: saved.externalId, port: 5133 });
    expect(linked.externalId).toBe(saved.id);
    expect(linked.externalName).toBe(saved.name);
    expect(() => registry.add({ ...input, externalId: "not-a-group", port: 5134 })).toThrow();
    registry.remove(linked.id);
    registry.remove(saved.id);
    expect(registry.read()).toEqual([]);
    expect(registry.add({ ...input, path: own, project: "apps/demo" }).project).toBe("apps/demo");
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
test("stopping all cancels a start while the port probe is pending", async () => {
  const manager = devServices("unused", async () => ({ busy: false }));
  const start = manager.start("apps/ranxin-tools", () => true);
  manager.stopAll();
  await expect(start).rejects.toMatchObject({ status: 409 });
  expect(manager.active()).toEqual([]);
});
