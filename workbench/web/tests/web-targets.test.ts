import { expect, test } from "bun:test";
import { dockApps, findApp, findWindowApp, validPins } from "../src/components/desktop/desktopApps";
import { filePreview, forgetPreview, previewByPath, requestPreview } from "../src/lib/webTargets";

const origin = "http://127.0.0.1:23600";
const a = new URL("/files/projects/alpha-2/html/sub/样稿%201.HTM", origin);

test("项目 HTML 入口不接受外站、非预览文件、越界路径或调用者指定的预览参数", () => {
  expect(filePreview(a, origin)).toBe(true);
  expect(filePreview(new URL("b.html#part", a), origin)).toBe(true);
  for (const path of [
    "http://localhost:23600/files/projects/alpha-2/html/a.html",
    "http://user@127.0.0.1:23600/files/projects/alpha-2/html/a.html",
    "/api/a.html",
    "/files/projects/alpha-2/metadata/a.html",
    "a.css",
    "a.htm?preview=desktop",
    "..%2Fother.htm",
    "..%5Cother.html",
  ]) {
    expect(requestPreview(new URL(path, a), origin)).toBeUndefined();
  }
});

test("同一页面复用内置窗口，独立出现在 Dock，不进入正式应用和固定项，关闭即失效", () => {
  const first = requestPreview(a, origin);
  const other = requestPreview(new URL("b.html", a), origin);
  if (!first || !other) throw new Error("未分配预览");
  try {
    expect(first.id).toMatch(/^preview-[0-9a-f]{32}$/);
    expect(first.label).toBe("样稿 1.HTM");
    expect(requestPreview(new URL(a.href), origin)).toBe(first);
    expect(first.id).not.toEqual(other.id);
    expect(first.path).not.toContain("alpha-2");
    expect(findWindowApp(first.path)?.label).toBe(first.label);
    expect(findApp(first.path)).toBeUndefined();
    expect(validPins([first.path])).toEqual([]);
    expect(
      dockApps(
        [first, other].map(({ path, label }) => ({
          path,
          label,
          id: path,
          active: false,
          minimized: true,
        })),
      ).size,
    ).toBe(2);
  } finally {
    forgetPreview(first.path);
    forgetPreview(other.path);
  }
  expect(previewByPath(first.path)).toBeUndefined();
  expect(findWindowApp(first.path)).toBeUndefined();
});
