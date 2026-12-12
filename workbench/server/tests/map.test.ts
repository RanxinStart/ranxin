import { expect, test } from "bun:test";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { gatewayRoute } from "../src/modules/map/service.ts";

test("static entry needs a domain, assignment and active proxy", () => {
  const conf = "server_name test.local blog.local; set $upstream_entry http://test-entry:80;";
  expect(gatewayRoute(conf + " # proxy_pass $upstream_entry;")).toBeUndefined();
  expect(gatewayRoute(conf + " proxy_pass $upstream_entry;")).toEqual({
    entry: "test-entry",
    domains: ["test.local", "blog.local"],
  });
});

test("map is read-only and rejects missing catalog without exposing paths", async () => {
  const config = loadConfig();
  const server = createWorkbenchServer({ ...config, repositoryRoot: config.root });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("listen failed");
    const url = "http://127.0.0.1:" + addr.port + "/api/project-map";
    expect((await fetch(url, { method: "POST" })).ok).toBe(false);
    const res = await fetch(url);
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain(config.root);
  } finally {
    server.close();
  }
});
