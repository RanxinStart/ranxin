import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkDependencyCatalog } from "../check-dependency-catalog";

function fixture(run: (root: string, write: (path: string, value: unknown) => void) => void) {
  const root = mkdtempSync(join(tmpdir(), "ranxin-deps-"));
  const write = (path: string, value: unknown) =>
    writeFileSync(join(root, path), JSON.stringify(value));
  try {
    mkdirSync(join(root, "apps/web"), { recursive: true });
    const catalog = { vue: "3.5.48" };
    const web = { name: "tools", dependencies: { vue: "catalog:" } };
    write("package.json", { workspaces: { packages: ["apps/web"], catalog } });
    write("apps/web/package.json", web);
    write("bun.lock", {
      catalog,
      workspaces: { "apps/web": web },
      packages: { vue: ["vue@3.5.48"], "other/vue": ["vue@2.7.16"] },
    });
    run(root, write);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("统一直接版本，同时允许第三方包使用不兼容的间接版本", () => {
  fixture((root) => {
    expect(checkDependencyCatalog(root)).toEqual({ errors: [], workspaces: 1, dependencies: 1 });
  });
});

test("发现工具清单仍使用旧锁记录，即使目录声明完全正确", () => {
  fixture((root, write) => {
    write("bun.lock", {
      catalog: { vue: "3.5.48" },
      workspaces: { "apps/web": { name: "tools", dependencies: { vue: "^3.5.38" } } },
      packages: { vue: ["vue@3.5.48"], "tools/vue": ["vue@3.5.38"] },
    });
    const message = checkDependencyCatalog(root).errors.join("\n");
    expect(message).toContain("工作区依赖不一致");
    expect(message).toContain("未锁定到目录版本");
  });
});

test("阻止子锁文件及宽松版本再次引入版本分叉", () => {
  fixture((root, write) => {
    write("apps/web/bun.lock", {});
    write("package.json", { workspaces: { packages: ["apps/web"], catalog: { vue: "^3.5.48" } } });
    const message = checkDependencyCatalog(root).errors.join("\n");
    expect(message).toContain("apps/web/bun.lock");
    expect(message).toContain("精确版本");
    expect(message).toContain("依赖目录版本不一致");
  });
});
