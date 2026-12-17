import { expect, test } from "bun:test";
import { browserAddress, browserMask, browserRect, browserSites } from "../src/lib/browserAddress";

test("accepts explicit web URLs, bare hosts and local development ports", () => {
  expect(browserAddress("example.org")?.href).toBe("https://example.org/");
  expect(browserAddress("localhost:5173")?.href).toBe("http://localhost:5173/");
  expect(browserAddress("127.0.0.1:8080/demo")?.href).toBe("http://127.0.0.1:8080/demo");
  expect(browserAddress("[::1]:5000")?.href).toBe("http://[::1]:5000/");
  expect(browserAddress("https://example.org/a#b")?.hash).toBe("#b");
});

test("rejects other schemes, whitespace and credentials, and stores only origins", () => {
  for (const value of [
    "javascript:alert(1)",
    "file:///x",
    "http://user:pass@example.org",
    "search words",
    "",
  ]) {
    expect(browserAddress(value)).toBeUndefined();
  }
  expect(
    browserSites([
      "https://example.org",
      "https://example.org/?private=1",
      "http://localhost:5173",
      "https://example.org",
      {},
    ]),
  ).toEqual(["https://example.org", "http://localhost:5173"]);
});

test("内嵌视图按物理像素布局，拖出左右下边界不缩短网页", () => {
  expect(browserRect({ left: 30.5, top: 80.5, right: 320, bottom: 480 }, 1280, 800, 1.25)).toEqual([
    39, 101, 361, 499,
  ]);
  expect(browserRect({ left: -3, top: 30, right: 1001, bottom: 901 }, 800, 600, 2)).toEqual([
    -6, 60, 2008, 1742,
  ]);
  expect(browserRect({ left: 0, top: 0, right: 0, bottom: 0 }, 800, 600, 1)).toBeUndefined();
});

test("穿过 Dock、移出底边保持 viewport；完全出屏才隐藏", () => {
  for (const y of [5, 55.5, 300]) {
    expect(
      browserRect({ left: 5, top: y, right: 980, bottom: y + 760 }, 1280, 800, 1.5)?.slice(2),
    ).toEqual([1462, 1140]);
  }
  for (const left of [1280, -980]) {
    expect(
      browserRect({ left, top: 10, right: left + 980, bottom: 500 }, 1280, 800, 1),
    ).toBeUndefined();
  }
  expect(browserRect({ left: 5, top: 810, right: 980, bottom: 900 }, 1280, 800, 1)).toBeUndefined();
});

test("仅对重叠的浮岛取子视图相对坐标，保留圆角和高 DPI；不留整行空白", () => {
  const island = { left: 400, top: 730, right: 860, bottom: 778 };
  expect(browserMask([150, 300, 1500, 900], island, 1.5, 24)).toEqual([[450, 795, 1140, 867, 36]]);
  expect(browserMask([0, 0, 400, 800], island, 1, 24)).toEqual([]);
  expect(browserMask([0, 0, 1200, 730], island, 1, 24)).toEqual([]);
  expect(browserMask([600, 750, 600, 500], island, 1, 24)).toEqual([[-200, -20, 260, 28, 24]]);
});
