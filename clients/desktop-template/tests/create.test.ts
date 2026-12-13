import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "../create.mjs";

test("new clients have isolated names, ports, local configuration and frozen manifests", () => {
  const cache = join(import.meta.dir, "..", ".cache");
  mkdirSync(cache, { recursive: true });
  const base = mkdtempSync(join(cache, "create-"));
  try {
    for (const slug of [
      "",
      "../outside",
      "a/b",
      "a\\b",
      "CON",
      "nul",
      "lpt1",
      "desktop-template",
      "a--b",
    ]) {
      expect(() => createClient(slug, "测试", undefined, base)).toThrow();
    }
    expect(() => createClient("new-app", "测试", "1430", base)).toThrow();
    expect(() => createClient("new-app", "<script>", undefined, base)).toThrow();
    const first = createClient("new-app", "新工具", undefined, base);
    expect(() => createClient("new-app", "覆盖", undefined, base)).toThrow("已存在");
    expect(() => createClient("another", "其他", String(first.port), base)).toThrow();
    const second = createClient("another", "其他", undefined, base);
    expect(first.port).not.toEqual(second.port);
    const text = (file: string) => readFileSync(join(first.destination, file), "utf8");
    const config = JSON.parse(text("src-tauri/tauri.conf.json"));
    expect(config.identifier).toBe("cc.ranxin.new-app");
    expect(config.app.windows[0].title).toBe("新工具");
    expect(config.build.devUrl).toBe(`http://127.0.0.1:${first.port}`);
    for (const file of [
      "src-tauri/Cargo.toml",
      "src-tauri/Cargo.lock",
      "package.json",
      "bun.lock",
    ]) {
      expect(text(file)).toContain('"new-app"');
      expect(text(file)).not.toContain('"desktop-template"');
    }
    for (const file of [
      ".git",
      "node_modules",
      "dist",
      "src-tauri/target",
      "src-tauri/gen",
      ".env",
      "create.mjs",
    ]) {
      expect(existsSync(join(first.destination, file))).toBe(false);
    }
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
