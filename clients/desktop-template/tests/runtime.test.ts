import { expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const sample = { version: "1.0.0", platform: "windows", architecture: "x86_64" };
let native = false;
const invoke = mock(async (_name: string): Promise<unknown> => sample);
mock.module("@tauri-apps/api/core", () => ({ invoke, isTauri: () => native }));
const { readRuntimeInfo } = await import("../src/api.ts");

test("browser previews do not invoke native commands", async () => {
  native = false;
  await expect(readRuntimeInfo()).rejects.toThrow("桌面");
  expect(invoke).not.toHaveBeenCalled();
});
test("the native bridge reads only the typed runtime response", async () => {
  native = true;
  expect(await readRuntimeInfo()).toEqual(sample);
  expect(invoke).toHaveBeenCalledWith("runtime_info");
  invoke.mockResolvedValueOnce({ version: 0 });
  await expect(readRuntimeInfo()).rejects.toThrow("格式");
});
test("default desktop permissions remain local and minimal", () => {
  const read = (relative: string) =>
    JSON.parse(readFileSync(join(import.meta.dir, "..", "src-tauri", relative), "utf8"));
  expect(read("capabilities/main.json").permissions).toEqual([]);
  expect(read("capabilities/main.json").remote).toBeUndefined();
  expect(read("tauri.conf.json").app.security.csp).toContain("default-src 'self'");
});
