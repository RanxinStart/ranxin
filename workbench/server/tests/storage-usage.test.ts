import { describe, expect, test } from "bun:test";
import type { IncomingMessage } from "node:http";
import { localModelRoutes } from "../src/modules/local-models/mod.ts";
import {
  createStorageSampler,
  parseLinuxVolumes,
  parseWindowsVolumes,
} from "../src/modules/local-models/storage.ts";

const windowsVolume = { id: "C:", label: "C:", totalBytes: 1000, freeBytes: 400 };

describe("local volume usage", () => {
  test("only accepts fixed-volume results with valid byte counters and stable drive letters", () => {
    const parsed = parseWindowsVolumes(
      JSON.stringify({
        volumes: [
          { id: "d:", totalBytes: 2000, freeBytes: 0 },
          { id: "c:", totalBytes: 1000, freeBytes: 400 },
          { id: "bad", totalBytes: 1000, freeBytes: 400 },
          { id: "X:", totalBytes: 0, freeBytes: 0 },
          { id: "T:", totalBytes: 20, freeBytes: 40 },
          { id: "Z:", totalBytes: 40, freeBytes: -1 },
        ],
      }),
    );
    expect(parsed).toEqual({
      volumes: [windowsVolume, { id: "D:", label: "D:", totalBytes: 2000, freeBytes: 0 }],
      partial: true,
    });
    expect(parseWindowsVolumes('{"volumes":[]}')).toEqual({ volumes: [], partial: false });
    expect(() => parseWindowsVolumes('{"volumes":null}')).toThrow();
  });

  test("Linux mounts retain local block filesystems once, not loops, remote or temp mounts", () => {
    const raw = String.raw`11 3 8:1 /home /home rw - ext4 /dev/sda1 rw
12 3 8:1 / / rw - ext4 /dev/sda1 rw
13 3 8:2 / /mnt/scratch\040disk rw - xfs /dev/sdb2 rw
14 3 8:3 / /tmp/usb rw - vfat /dev/sdc3 rw
15 3 0:44 / /network rw - nfs server:/export rw
16 3 0:77 / /run rw - tmpfs tmpfs rw
17 3 7:0 / /snap/a rw - squashfs /dev/loop0 ro
18 3 252:1 / /fake-ram rw - ext4 /dev/ram1 rw
19 3 0:51 / /work rw - overlay overlay rw
20 3 8:4 /tree /other rw - btrfs /dev/sdd1 rw
21 3 8:4 /base /data rw - btrfs /dev/sdd1 rw
22 3 8:5 / /not-readable\012folder rw - ext4 /dev/sde1 rw`;
    expect(parseLinuxVolumes(raw)).toEqual([
      { id: "8:1", root: "/", path: "/" },
      { id: "8:4", root: "/base", path: "/data" },
      { id: "8:2", root: "/", path: "/mnt/scratch disk" },
    ]);
  });

  test("refresh is lazy, bounded to one in flight, and failure retains the last sample", async () => {
    let clock = 100;
    let calls = 0;
    let outcome: "slow" | "failure" | "no-results" | "success" = "slow";
    let finish: () => void = () => {};
    const sampler = createStorageSampler(
      async () => {
        calls++;
        if (outcome === "failure") throw Error("test failed volume I/O");
        if (outcome === "slow")
          await new Promise<void>((resolve) => {
            finish = resolve;
          });
        return { volumes: outcome === "no-results" ? [] : [windowsVolume], partial: false };
      },
      () => clock,
    );
    expect(calls).toBe(0);
    expect(sampler()).toEqual({ state: "loading" });
    await Bun.sleep(0);
    clock += 31_000;
    expect(sampler()).toEqual({ state: "unavailable" });
    expect(calls).toBe(1);
    finish();
    await Bun.sleep(0);
    const firstAt = clock;
    outcome = "failure";
    expect(sampler()).toEqual({
      state: "ready",
      at: firstAt,
      volumes: [windowsVolume],
      partial: false,
    });
    await Bun.sleep(0);
    expect(sampler()).toEqual({
      state: "stale",
      at: firstAt,
      volumes: [windowsVolume],
      partial: false,
    });
    expect(calls).toBe(2);
    expect(sampler().state).toBe("stale");
    expect(calls).toBe(2);
    clock += 30_000;
    outcome = "no-results";
    expect(sampler().state).toBe("stale");
    await Bun.sleep(0);
    expect(sampler()).toEqual({ state: "ready", at: clock, volumes: [], partial: false });
    expect(calls).toBe(3);
  });

  test("first probe failure is isolated from consumers and can recover with cached volumes", async () => {
    let clock = 0;
    let fail = true;
    const sampler = createStorageSampler(
      async () => {
        if (fail) throw Error("test error");
        return { volumes: [windowsVolume], partial: true };
      },
      () => clock,
    );
    expect(sampler().state).toBe("loading");
    await Bun.sleep(0);
    expect(sampler().state).toBe("unavailable");
    clock += 30_000;
    fail = false;
    expect(sampler().state).toBe("unavailable");
    await Bun.sleep(0);
    expect(sampler()).toMatchObject({ state: "ready", partial: true });
  });

  test("the existing resource route provides disk status separately and rejects foreign origins", async () => {
    const route = localModelRoutes(process.cwd()).find(
      (entry) => entry.method === "GET" && entry.segments.at(-1) === "resources",
    );
    if (!route) throw Error("Resource route missing");
    const request = (origin: string) =>
      route.handler({
        req: { headers: { origin } } as IncomingMessage,
        method: "GET",
        head: false,
        params: {},
        url: new URL("http://127.0.0.1/api/local-models/resources"),
      });
    await expect(request("https://example.invalid")).rejects.toThrow();
    const res = await request("http://127.0.0.1");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    const report = JSON.parse(String(res.body));
    expect(report.at).toBeGreaterThan(0);
    expect(typeof report.ram).toBe("number");
    expect(report.cpuDetails.loads).toHaveLength(report.cores);
    expect(Array.isArray(report.gpus)).toBe(true);
    expect(report).toHaveProperty("hostActivity");
    expect(report.waiting).toEqual([]);
    expect(["loading", "ready", "unavailable", "unsupported"]).toContain(report.storage.state);
  });
});
