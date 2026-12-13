import { expect, test } from "bun:test";
import { commands, validCwd } from "../../../scripts/engineering.mts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { parseFiles, stats } from "../src/modules/git/mod.ts";

test("git -z rename direction, non-ASCII names and binary statistics", () => {
  expect(parseFiles("R  新 文件\0old\0?? a\0", true)).toEqual([
    { status: "R ", path: "新 文件", oldPath: "old" },
    { status: "??", path: "a" },
  ]);
  expect(parseFiles("R090\0old\0新\0", false)).toEqual([
    { status: "R", path: "新", oldPath: "old" },
  ]);
  const data = stats("3\t4\t\0old\0新\0-\t-\tx\0");
  expect(data.get("新")).toEqual({ added: 3, removed: 4, binary: false });
  expect(data.get("x")?.binary).toBe(true);
});
test("command plans stay scoped and independent", () => {
  const { repositoryRoot: root } = loadConfig();
  expect(commands(root, "../outside")).toEqual({});
  expect(() => validCwd(root, "../outside")).toThrow();
  const plan = commands(root, "infra/ranxin-data");
  expect(plan.build?.every((step) => !step.args.includes("check"))).toBe(true);
  expect(plan.check?.some((step) => step.args.includes("check"))).toBe(true);
});
test("read-only Git and local task boundaries", async () => {
  const server = createWorkbenchServer(loadConfig());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("listen failed");
    const origin = "http://127.0.0.1:" + addr.port;
    const get = (path: string) => fetch(origin + "/api/" + path);
    expect((await get("git?base=--help")).status).toBe(400);
    expect((await get("git?project=../outside")).status).toBe(400);
    expect((await get("git?file=../.env")).status).toBe(404);
    expect((await get("git?base=HEAD&head=HEAD")).status).toBe(200);
    const rootOnly = (await (await get("git?project=.")).json()) as { files: { path: string }[] };
    expect(rootOnly.files.every((f) => !f.path.includes("/"))).toBe(true);
    expect((await get("jobs")).status).toBe(200);
    const post = (from: string, action: string) =>
      fetch(origin + "/api/jobs", {
        method: "POST",
        headers: { "content-type": "application/json", origin: from, "x-ranxin-action": "run" },
        body: JSON.stringify({ dir: "scripts", action }),
      });
    expect((await post("https://example.org", "test")).status).toBe(403);
    expect((await post(origin, "deploy")).status).toBe(400);
  } finally {
    server.close();
  }
});
