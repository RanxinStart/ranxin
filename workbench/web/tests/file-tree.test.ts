import { describe, expect, test } from "bun:test";
import { fileTreeRows } from "../src/lib/fileTree";

describe("项目文件树", () => {
  const paths = ["src/nested/z.ts", "README.md", "src/a.ts", "src/nested/z.ts"];

  test("目录优先，折叠时保留根文件，按层展开", () => {
    expect(fileTreeRows(paths, new Set()).map((row) => row.path)).toEqual(["src", "README.md"]);
    expect(fileTreeRows(paths, new Set(["src"])).map((row) => row.path)).toEqual([
      "src",
      "src/nested",
      "src/a.ts",
      "README.md",
    ]);
  });

  test("搜索可展开匹配目录且文件不重复", () => {
    const result = fileTreeRows(paths, new Set(), true);
    expect(result.filter((row) => row.path === "src/nested/z.ts")).toEqual([
      { folder: false, path: "src/nested/z.ts", label: "z.ts", depth: 2 },
    ]);
    expect(result.filter((row) => !row.folder)).toHaveLength(3);
  });

  test("版本差异里的同名旧文件和新目录都显示", () => {
    const result = fileTreeRows(["src/item", "src/item/index.ts"], new Set(), true);
    expect(result.filter((row) => row.path === "src/item").map((row) => row.folder)).toEqual([
      true,
      false,
    ]);
  });
});
