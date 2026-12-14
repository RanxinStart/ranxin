import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { createServer, normalizePath } from "vite";

test("Vite resolves the workbench shared modules and transforms the coordination board", async () => {
  const root = resolve(import.meta.dir, "..");
  const shared = resolve(root, "../shared");
  const cacheDir = mkdtempSync(resolve(tmpdir(), "rx-shared-imports-"));
  const vite = await createServer({
    root,
    cacheDir,
    envFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    logLevel: "silent",
  });
  try {
    const component = "/src/components/baselines/CoordinationBoard.vue";
    const importer = normalizePath(resolve(root, component.slice(1)));
    for (const file of readdirSync(shared).filter((name) => name.endsWith(".ts"))) {
      const target = await vite.environments.client.pluginContainer.resolveId(
        "@shared/" + file.slice(0, -3),
        importer,
      );
      expect(target?.id).toBe(normalizePath(resolve(shared, file)));
    }
    const compiled = await vite.transformRequest(component);
    expect(compiled?.code).toContain("/shared/coordination.ts");
  } finally {
    await vite.close();
    rmSync(cacheDir, { recursive: true, force: true });
  }
}, 15000);
