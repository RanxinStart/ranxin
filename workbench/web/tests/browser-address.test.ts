import { expect, test } from "bun:test";
import { browserAddress, browserRect, browserSites } from "../src/lib/browserAddress";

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

test("内嵌浏览器使用物理像素，裁切越界区域，隐藏折叠窗口", () => {
  expect(browserRect({ left: 30.5, top: 80.5, right: 320, bottom: 480 }, 1280, 800, 1.25)).toEqual([
    39, 101, 361, 499,
  ]);
  expect(browserRect({ left: -3, top: 30, right: 1001, bottom: 901 }, 800, 600, 2)).toEqual([
    0, 60, 1600, 1140,
  ]);
  expect(browserRect({ left: 0, top: 0, right: 0, bottom: 0 }, 800, 600, 1)).toBeUndefined();
});

test("限制在状态栏与 Dock 之间，出屏时隐藏网页", () => {
  expect(browserRect({ left: 5, top: 10, right: 980, bottom: 930 }, 1280, 800, 1.5, 32)).toEqual([
    8, 48, 1462, 1152,
  ]);
  expect(
    browserRect({ left: 5, top: 810, right: 980, bottom: 900 }, 1280, 800, 1, 32),
  ).toBeUndefined();
});
