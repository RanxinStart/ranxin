import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { automation } from "../../scripts/automation.ts";
import { defaultAutomationParam } from "../../shared/automation.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { resolveExecutables } from "../src/modules/automation/executors.ts";

test("AI 登记与执行分离，按版本执行，只输出选中的脱敏字段", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-automation-cli-"));
  const server = createWorkbenchServer({
    ...loadConfig(),
    root,
    automationBase: join(root, "automation"),
  });
  try {
    for (let port = 23950; port < 24000; port++) {
      const bound = await new Promise<boolean>((resolve, reject) => {
        const handle = (error: NodeJS.ErrnoException) =>
          error.code === "EADDRINUSE" ? resolve(false) : reject(error);
        server.once("error", handle);
        server.listen(port, "127.0.0.1", () => {
          server.removeListener("error", handle);
          resolve(true);
        });
      });
      if (bound) break;
    }
    const address = server.address();
    if (!address || typeof address === "string") throw Error("缺少测试端口");
    const call = (op: string, body: unknown = {}) => automation(op, body, address.port);
    const bins = resolveExecutables();
    const ps = !!bins.powershell;
    const draft = {
      name: "验证步骤",
      kind: ps ? "local-powershell" : "local-bash",
      description: "",
      params: [defaultAutomationParam("testSecret"), defaultAutomationParam("env")],
      timeoutSec: 30,
      steps: [
        {
          name: "获取",
          body: ps
            ? `Write-Output '{"payload":{"number":17}}'`
            : `echo '{"payload":{"number":17}}'`,
          extract: [{ name: "number", path: "payload.number", show: false }],
        },
        {
          name: "识别",
          body: ps
            ? 'Write-Output "{{env}}-$env:RX_number-{{testSecret}}"'
            : 'echo "{{env}}-$RX_number-{{testSecret}}"',
          extract: [{ name: "label", path: "", show: true }],
        },
      ],
    };
    const saved = (await call("register", draft)) as { id: string; revision: number };
    expect(saved.id.startsWith("s-")).toBe(true);
    const state = (await call("list")) as { runs: unknown[] };
    expect(state.runs).toEqual([]);
    expect(JSON.stringify(state)).not.toContain("payload");
    const req = { id: saved.id, revision: saved.revision };
    await expect(call("run", { ...req, useCachedEnv: true })).rejects.toThrow("无可用标签");
    await expect(call("run", { ...req, useCachedEnv: "true" })).rejects.toThrow("布尔值");
    await expect(call("run", { ...req, revision: 99 })).rejects.toThrow("版本");
    await expect(
      call("run", { ...req, values: { testSecret: "unexpected-inline" } }),
    ).rejects.toThrow("敏感参数");
    await expect(call("run", { ...req, command: "extra" })).rejects.toThrow("不支持");
    if (ps || bins.bash) {
      const origin = "http://127.0.0.1:" + address.port;
      const response = await fetch(origin + "/api/automation/env-cache", {
        method: "PUT",
        headers: {
          origin,
          "x-ranxin-action": "automation-write",
          "content-type": "application/json",
        },
        body: JSON.stringify({ scriptId: saved.id, value: "staging" }),
      });
      expect(response.status).toBe(200);
      await expect(
        call("run", { ...req, useCachedEnv: true, values: { env: "other" } }),
      ).rejects.toThrow("重复提供");
      const marker = crypto.randomUUID();
      const proc = Bun.spawn(
        [process.execPath, join(import.meta.dir, "../../scripts/automation.ts"), "run"],
        {
          stdin: new TextEncoder().encode(JSON.stringify({ ...req, useCachedEnv: true })),
          stdout: "pipe",
          stderr: "pipe",
          env: {
            ...process.env,
            WORKBENCH_PORT: String(address.port),
            RX_INPUT_testSecret: marker,
          },
        },
      );
      expect(await proc.exited).toBe(0);
      const output = await new Response(proc.stdout).text();
      expect(output.includes(marker)).toBe(false);
      const { id } = JSON.parse(output);
      const status = async () =>
        (await call("result", { id })) as { state: string; results: unknown[] };
      let result = await status();
      for (let n = 0; n < 150 && result.state === "running"; n++) {
        await Bun.sleep(100);
        result = await status();
      }
      expect(result.state).toBe("succeeded");
      expect(JSON.stringify(result).includes(marker)).toBe(false);
      expect(result.results).toEqual([{ step: "识别", name: "label", value: "staging-17-******" }]);
    }
    await call("delete", req);
    expect(((await call("list")) as { scripts: unknown[] }).scripts).toHaveLength(0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(root, { recursive: true, force: true });
  }
}, 30000);
