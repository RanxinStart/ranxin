import { expect, test } from "bun:test";
import {
  counterRates,
  parseLinuxDiskCounters,
  parseLinuxNetworkCounters,
} from "../src/modules/local-models/host-activity.ts";

test("counter rates use elapsed time and skip new, reset and stale devices", () => {
  const counter = (id: string, values: number[]) => ({ id, name: id, values });
  const before = { at: 1000, counters: [counter("active", [400, 100]), counter("reset", [10, 1])] };
  const now = {
    at: 5000,
    counters: [counter("active", [600, 100]), counter("reset", [1, 1]), counter("new", [30, 30])],
  };
  expect(counterRates(now)).toBeNull();
  expect(counterRates(now, before)).toEqual([{ name: "active", delta: [50, 0] }]);
  expect(counterRates({ ...now, at: 10000 }, before)).toBeNull();
});

test("Linux disk counters keep whole devices and convert sectors to bytes", () => {
  const raw = [
    "8 0 sda 5 2 12 9 6 1 16 2 0 0 0",
    "8 1 sda1 5 2 12 9 6 1 16 2 0 0 0",
    "253 0 dm-0 5 2 12 9 6 1 16 2 0 0 0",
    "7 0 loop0 5 2 12 9 6 1 16 2 0 0 0",
    "8 16 sdb 5 2 incomplete",
  ].join("\n");
  expect(parseLinuxDiskCounters(raw, new Set(["sda", "sdb", "dm-0", "loop0"]))).toEqual([
    { id: "sda", name: "sda", values: [6144, 8192, 5, 6] },
  ]);
});

test("Linux network counters omit loopback and retain both directions", () => {
  const raw = [
    "Inter-| Receive | Transmit",
    " face | bytes   | bytes",
    "   lo: 2 1 0 0 0 0 0 0 2 1 0 0 0 0 0 0",
    " eth0: 0 3 0 0 0 0 0 0 1250 1 0 0 0 0 0 0",
  ].join("\n");
  expect(parseLinuxNetworkCounters(raw)).toEqual([{ id: "eth0", name: "eth0", values: [0, 1250] }]);
});
