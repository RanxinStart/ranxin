import { describe, expect, test } from "bun:test";
import type { IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import {
  createMemoryCleanup,
  memoryCleanupCSharp,
  memoryCleanupRoute,
} from "../src/modules/local-models/memory-cleanup.ts";

describe("confirmed memory working-set cleanup", () => {
  test("uses current-account, interactive window scope without process termination or elevation", () => {
    expect(memoryCleanupCSharp).toContain("candidate.MainWindowHandle == IntPtr.Zero");
    expect(memoryCleanupCSharp).toContain("candidate.SessionId != session");
    expect(memoryCleanupCSharp).toContain("SameUser(query, owner)");
    expect(memoryCleanupCSharp).toContain("candidate.Id == workbenchPid");
    expect(memoryCleanupCSharp).toContain('"msedgewebview2"');
    expect(memoryCleanupCSharp).toContain("if (EmptyWorkingSet(writable)) trimmed++");
    expect(memoryCleanupCSharp).not.toMatch(
      /TerminateProcess|PROCESS_ALL_ACCESS|SetProcessWorkingSetSize|AdjustTokenPrivileges/i,
    );
  });

  test("the POST action needs exact same origin, an action marker and an affirmative body", async () => {
    let calls = 0;
    let blocked = false;
    let sample = 0;
    const cleanup = createMemoryCleanup({
      platform: "win32",
      trim: async () => {
        calls++;
        return { attempted: 3, trimmed: 2 };
      },
      readFree: () => [2000, 1900][sample++] ?? 1900,
      audit: () => {},
    });
    const route = memoryCleanupRoute(cleanup, () => blocked);
    const headers = {
      host: "127.0.0.1:23600",
      origin: "http://127.0.0.1:23600",
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
      "x-ranxin-action": "resource-memory-cleanup",
    };
    const request = (requestBody: unknown, extra = {}) =>
      route.handler({
        req: Object.assign(Readable.from([Buffer.from(JSON.stringify(requestBody))]), {
          headers: { ...headers, ...extra },
        }) as unknown as IncomingMessage,
        method: "POST",
        head: false,
        params: {},
        url: new URL("http://127.0.0.1:23600/api/local-models/resources/memory-cleanup"),
      });
    await expect(
      request({ confirmed: true }, { origin: "http://127.0.0.1:23601" }),
    ).rejects.toThrow();
    await expect(
      request({ confirmed: true }, { "sec-fetch-site": "cross-site" }),
    ).rejects.toThrow();
    await expect(request({ confirmed: true }, { "x-ranxin-action": "" })).rejects.toThrow();
    await expect(request({ confirmed: true }, { origin: "" })).rejects.toThrow();
    await expect(request({ confirmed: true }, { host: "example.invalid" })).rejects.toThrow();
    await expect(request({ confirmed: false })).rejects.toThrow();
    await expect(request({ confirmed: true, pid: 100 })).rejects.toThrow();
    blocked = true;
    await expect(request({ confirmed: true })).rejects.toThrow("托管模型");
    expect(calls).toBe(0);
    blocked = false;
    const result = await request({ confirmed: true });
    expect(result.status).toBe(200);
    expect(result.headers["cache-control"]).toBe("no-store");
    expect(JSON.parse(String(result.body))).toEqual({
      attempted: 3,
      trimmed: 2,
      beforeBytes: 2000,
      afterBytes: 1900,
    });
    expect(calls).toBe(1);
  });

  test("does not run on an unsupported system or concurrently, and applies a cooldown", async () => {
    let now = 0;
    let count = 0;
    let finish: () => void = () => {};
    const trim = async () => {
      count++;
      if (count === 1)
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
      return { attempted: 0, trimmed: 0 };
    };
    const unsupported = createMemoryCleanup({ platform: "linux", trim, audit: () => {} });
    expect(unsupported.supported).toBe(false);
    await expect(unsupported.clean()).rejects.toThrow("不支持");
    expect(count).toBe(0);
    const cleanup = createMemoryCleanup({
      platform: "win32",
      trim,
      clock: () => now,
      audit: () => {},
    });
    const first = cleanup.clean();
    expect(cleanup.busy()).toBe(true);
    await expect(cleanup.clean()).rejects.toThrow("等待");
    finish();
    expect(await first).toMatchObject({ attempted: 0, trimmed: 0 });
    expect(cleanup.busy()).toBe(false);
    await expect(cleanup.clean()).rejects.toThrow("稍后");
    now += 10001;
    expect(await cleanup.clean()).toMatchObject({ attempted: 0, trimmed: 0 });
    expect(count).toBe(2);
  });

  test("failed native calls are not claimed as completed; audit and errors omit internal details", async () => {
    const events: object[] = [];
    const cleanup = createMemoryCleanup({
      platform: "win32",
      trim: async () => {
        throw Error("Do not publish this command diagnostic");
      },
      audit: (event) => events.push(event),
    });
    await expect(cleanup.clean()).rejects.toThrow("系统策略、进程权限或超时");
    expect(events).toEqual([{ status: "failed" }]);
  });
});
