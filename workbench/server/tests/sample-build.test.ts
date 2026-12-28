import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createWorkbenchServer } from "../src/app.ts";

test("only a successful registered sample build changes its preview status; rollback restores bytes", async () => {
  const temp = mkdtempSync(join(tmpdir(), "ranxin-sample-build-"));
  const root = join(temp, "workbench");
  const sample = join(root, "projects/live-app-sample");
  const repo = resolve(import.meta.dir, "../../..");
  mkdirSync(join(temp, "scripts"), { recursive: true });
  mkdirSync(root);
  copyFileSync(join(repo, "scripts/workbench.js"), join(temp, "scripts/workbench.js"));
  const run = (...args: string[]) =>
    Bun.spawnSync({ cmd: [process.execPath, ...args], cwd: temp, stdout: "pipe", stderr: "pipe" });
  const cli = (...args: string[]) => {
    const result = run("scripts/workbench.js", ...args);
    if (!result.success) throw new Error(result.stderr.toString());
  };
  const server = createWorkbenchServer({
    root,
    repositoryRoot: temp,
    rulesRoot: join(temp, "rules"),
    webDist: join(root, "dist"),
    host: "127.0.0.1",
    port: 0,
  });
  try {
    cli("new", "live-app-sample", "--title", "样板");
    cli("new", "other-app", "--title", "另一扇窗口");
    const otherPath = "projects/other-app/html/other.html";
    writeFileSync(join(root, otherPath), "<!doctype html><main>other app</main>");
    cli("add", "other-app", "html/other.html");
    for (const file of ["render.ts", "build.ts", "app.ts"]) {
      copyFileSync(join(repo, "workbench/projects/live-app-sample", file), join(sample, file));
    }
    const build = (...args: string[]) => run(join(sample, "build.ts"), ...args);
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const info = server.address();
    if (!info || typeof info === "string") throw Error("missing fixture port");
    const origin = `http://127.0.0.1:${info.port}`;
    const read = async () => {
      const r = await fetch(origin + "/api/previews/live-app-sample/build");
      expect(r.status).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
      return (await r.json()).build;
    };
    const preview = async (path: string) => {
      const r = await fetch(origin + "/files/" + path + "?preview=desktop");
      expect(r.status).toBe(200);
      expect(r.headers.get("content-security-policy")).toContain(
        "connect-src http: https: ws: wss:",
      );
      return r.text();
    };
    expect(await read()).toBeNull();
    expect(build().success).toBe(true);
    const first = await read();
    const other = await preview(otherPath);
    const firstHtml = await preview("projects/live-app-sample/html/checklist.html");
    const fingerprint = (html: string) => createHash("sha256").update(html).digest("hex");
    expect(first).toEqual({
      version: "v1",
      builtAt: expect.any(String),
      fingerprint: fingerprint(firstHtml),
    });
    const app = join(sample, "app.ts");
    const original = await Bun.file(app).text();
    writeFileSync(app, original.replace('revision: "v1"', 'revision: "v2"'));
    expect(build().success).toBe(true);
    const second = await read();
    expect(second.version).toBe("v2");
    expect(second.fingerprint).not.toBe(first.fingerprint);
    expect(second.fingerprint).toBe(
      fingerprint(await preview("projects/live-app-sample/html/checklist.html")),
    );
    writeFileSync(app, "export const = invalid;");
    expect(build().success).toBe(false);
    expect(await read()).toEqual(second);
    expect(build("--rollback").success).toBe(true);
    expect(await read()).toMatchObject({ version: "v1", fingerprint: first.fingerprint });
    expect(await preview("projects/live-app-sample/html/checklist.html")).toBe(firstHtml);
    expect(await preview(otherPath)).toBe(other);
    expect((await fetch(origin + "/api/previews/other-app/build")).status).toBe(404);
    writeFileSync(join(sample, "html/checklist.html"), firstHtml.replace("v1", "v9"));
    expect(await read()).toBeNull();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
    rmSync(temp, { recursive: true, force: true });
  }
});
