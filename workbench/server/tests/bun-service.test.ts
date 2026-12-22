import { expect, test } from "bun:test";
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { manage } from "../../scripts/manage.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { catalog } from "../src/modules/jobs/catalog.ts";

function fixture() {
  const temp = realpathSync.native(tmpdir());
  const base = mkdtempSync(join(temp, "rx-bun-"));
  const root = join(base, "repo");
  const path = join(root, "workbench/projects/demo/service");
  const entry = join(path, "index.ts");
  mkdirSync(path, { recursive: true });
  writeFileSync(join(root, "projects.json"), JSON.stringify({ workbench: [1, "workbench"] }));
  const clean = () => {
    if (dirname(realpathSync.native(base)) !== temp) throw Error("unexpected fixture path");
    rmSync(base, { recursive: true, force: true });
  };
  const input = {
    project: "workbench",
    name: "demo",
    kind: "bun",
    path,
    entry: "index.ts",
    port: 5102,
  };
  return { base, root, path, entry, input, clean };
}

test("Bun registration is explicit and restricted to the owner's trusted service entry", () => {
  const { base, root, path, entry, input, clean } = fixture();
  try {
    const db = catalog(root, base);
    expect(() => db.add(input)).toThrow();
    writeFileSync(entry, "export default {}");
    const outside = join(base, "external");
    mkdirSync(outside);
    writeFileSync(join(outside, "index.ts"), "export default {}");
    const html = join(path, "../html");
    mkdirSync(html);
    writeFileSync(join(html, "index.ts"), "export default {}");
    for (const change of [
      { path: outside, project: "" },
      { path: html },
      { entry: "../html/index.ts" },
      { entry },
      { entry: "index.ts --watch" },
      { entry: "app.ts" },
      { port: 23602 },
      { url: "http://127.0.0.1" },
      { command: "unused" },
      { env: {} },
    ])
      expect(() => db.add({ ...input, ...change })).toThrow();
    const row = db.add(input);
    const archived = { workbench: [1, "workbench", "", "archived"] };
    writeFileSync(join(root, "projects.json"), JSON.stringify(archived));
    expect(() => db.check(row)).toThrow();
    const source = join(root, "projects/demo/service");
    mkdirSync(source, { recursive: true });
    writeFileSync(join(source, "index.js"), "export default {}");
    db.add({ ...input, project: "projects/demo", path: source, entry: "index.js", port: 5103 });
  } finally {
    clean();
  }
});

test("AI registers a Bun app; workbench alone owns start, restart and stop", async () => {
  const { base, root, path, entry, input, clean } = fixture();
  const api = createWorkbenchServer({ ...loadConfig(), repositoryRoot: root, servicesBase: base });
  const other = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("other") });
  const marker = "private-fixture-text";
  const source = (version: number) => `
    console.log("${marker}");
    export default {
      fetch(req: Request) {
        if (new URL(req.url).pathname === "/error") throw Error("${marker}");
        return Response.json({
          version:${version}, pid:process.pid, exe:process.execPath,
          host:process.env.HOST, port:process.env.PORT, risk:process.env.RX_ENV_FIXTURE,
        });
      },
    };
  `;
  try {
    writeFileSync(entry, source(1));
    writeFileSync(join(path, ".env"), "RX_ENV_FIXTURE=" + marker);
    writeFileSync(join(path, "bunfig.toml"), 'preload = ["./missing.ts"]');
    await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
    const address = api.address();
    if (!address || typeof address === "string") throw Error("no port");
    const origin = "http://127.0.0.1:" + address.port;
    const command = async (action: string, id: string, instance?: string, from = origin) => {
      const res = await fetch(origin + "/api/services", {
        method: "POST",
        headers: { origin: from, "content-type": "application/json", "x-ranxin-action": "run" },
        body: JSON.stringify({ action, id, instance }),
      });
      await res.text();
      return res.status;
    };
    const register = async (port: number) => {
      const result = (await manage("service-add", { ...input, port }, address.port)) as {
        id: string;
      };
      expect(JSON.stringify(result)).not.toContain(base);
      expect(result).toMatchObject({ kind: "bun", project: "workbench", port });
      return result.id;
    };
    const busy = await register(other.port);
    expect(await command("start", busy)).toBe(409);
    expect(await command("stop", busy)).toBe(409);
    const temp = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
    const port = temp.port;
    await temp.stop(true);
    const id = await register(port);
    const url = "http://127.0.0.1:" + port;
    const status = async (expected: string) => {
      for (let i = 0; i < 100; i++) {
        const data = await (await fetch(origin + "/api/services")).json();
        expect(JSON.stringify(data)).not.toContain(marker);
        const row = data.services.find((s: { dir: string }) => s.dir === id);
        if (row.state === expected) return row;
        if (row.state === "failed") throw Error(row.issue);
        await Bun.sleep(40);
      }
      throw Error("did not reach " + expected);
    };
    await status("idle");
    expect(await command("start", id, undefined, "https://example.invalid")).toBe(403);
    expect(await command("start", id)).toBe(200);
    const first = await status("running");
    expect(first.busy).toBe(true);
    const actual = await (await fetch(url)).json();
    expect(actual).toMatchObject({
      version: 1,
      exe: process.execPath,
      host: "127.0.0.1",
      port: String(port),
    });
    expect(actual.pid).not.toBe(process.pid);
    expect(actual.risk).toBeUndefined();
    const error = await fetch(url + "/error");
    expect(error.status).toBe(500);
    expect(await error.text()).not.toContain(marker);
    for (const source of ["null", "https://example.invalid"])
      expect((await fetch(url, { headers: { origin: source } })).status).toBe(403);
    const headers = {
      "sec-fetch-site": "same-site",
      "sec-fetch-mode": "navigate",
      "sec-fetch-dest": "document",
    };
    expect((await fetch(url, { headers })).status).toBe(200);
    expect((await fetch(url, { headers: { ...headers, "sec-fetch-dest": "iframe" } })).status).toBe(
      403,
    );
    expect(
      (await fetch(url, { headers: { ...headers, "sec-fetch-mode": "no-cors" } })).status,
    ).toBe(403);
    expect((await fetch(url, { headers: { host: "example.invalid" } })).status).toBe(403);
    expect((await fetch(url, { method: "POST", headers: { origin: url } })).status).toBe(200);
    writeFileSync(entry, source(2));
    expect(await command("restart", id, first.instance)).toBe(200);
    const second = await status("running");
    expect(second.instance).not.toBe(first.instance);
    expect((await (await fetch(url)).json()).version).toBe(2);
    expect(await command("stop", id, first.instance)).toBe(409);
    expect(await command("stop", id, second.instance)).toBe(200);
    expect((await status("idle")).busy).toBe(false);
    writeFileSync(entry, 'console.log("RANXIN_READY"); throw Error("private-fixture-text");');
    expect(await command("start", id)).toBe(200);
    expect((await status("failed")).busy).toBe(false);
    renameSync(entry, join(path, "previous.ts"));
    linkSync(join(path, "previous.ts"), entry);
    expect(await command("start", id)).toBe(400);
    expect(await (await fetch(other.url)).text()).toBe("other");
  } finally {
    api.close();
    await other.stop(true);
    clean();
  }
}, 20000);
