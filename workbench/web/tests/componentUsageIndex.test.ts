import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildComponentUsageIndex } from "../componentUsageIndex";

function withSources(files: Record<string, string>, check: (root: string, source: string) => void) {
  const root = mkdtempSync(join(tmpdir(), "workbench-component-usage-"));
  try {
    const src = join(root, "src");
    mkdirSync(src);
    for (const [name, content] of Object.entries(files)) {
      const path = join(root, name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content, "utf8");
    }
    check(root, src);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("从 Vue SFC 与 TS/JS 自动生成直接引用，跳过纯类型引用", () => {
  withSources(
    {
      "src/views/Entry.vue": [
        '<script lang="ts">',
        'import Seed from "../shared/runtime.js";',
        "</script>",
        '<script setup lang="ts">',
        'import { type OnlyType } from "@/types";',
        'import { type Foo, label } from "@/hub";',
        'import Widget from "@/widget/Widget.vue";',
        'import OtherWidget from "../widget/Widget.vue";',
        'import Raw from "../widget/Widget.vue?raw";',
        'import("./Dynamic.vue");',
        "import(`./Dynamic.vue`);",
        'import("./" + name);',
        'import.meta.glob("./*.vue");',
        'type Ignored = import("./DynamicOther.vue").Something;',
        "const comment = 'import(\"never\")';",
        '// import DynamicOther from "./DynamicOther.vue";',
        "</script>",
        "<template><Widget/></template>",
      ].join("\n"),
      "src/views/Dynamic.vue": "<template><div>动态</div></template>",
      "src/views/DynamicOther.vue": "<template><div>不应被引用</div></template>",
      "src/hub/index.ts":
        'export { label } from "../shared/name.ts"; export type { T } from "../types";',
      "src/shared/name.ts": 'export const label = "示例";',
      "src/shared/runtime.ts": 'export { default as Widget } from "@/widget/Widget.vue";',
      "src/widget/Widget.vue": "<template><div>组件</div></template>",
      "src/types.ts": "export type T = string;",
      "src/.env": "不应被扫描",
      "src/type.d.ts": 'import "./views/DynamicOther.vue";',
      "outside/device.ts": "不应被扫描",
    },
    (_root, source) => {
      const index = buildComponentUsageIndex(source);
      expect(index.files).toEqual([
        "hub/index.ts",
        "shared/name.ts",
        "shared/runtime.ts",
        "types.ts",
        "views/Dynamic.vue",
        "views/DynamicOther.vue",
        "views/Entry.vue",
        "widget/Widget.vue",
      ]);
      expect(index.edges).toEqual([
        { from: "hub/index.ts", to: "shared/name.ts" },
        { from: "shared/runtime.ts", to: "widget/Widget.vue" },
        { from: "views/Entry.vue", to: "hub/index.ts" },
        { from: "views/Entry.vue", to: "shared/runtime.ts" },
        { from: "views/Entry.vue", to: "views/Dynamic.vue" },
        { from: "views/Entry.vue", to: "widget/Widget.vue" },
      ]);
      expect(index.unresolvedDynamicImports).toBe(2);
      expect(JSON.stringify(index)).not.toContain("示例");
    },
  );
});

test("仅索引源码目录内的普通文件并随重扫反映增删", () => {
  withSources(
    {
      "src/main.ts":
        'import "./pending"; import "@/link/external.ts"; import "../outside/external.ts";',
      "outside/external.ts": 'import "../src/main";',
    },
    (root, source) => {
      symlinkSync(join(root, "outside"), join(source, "link"), "junction");
      expect(buildComponentUsageIndex(source).files).toEqual(["main.ts"]);
      expect(buildComponentUsageIndex(source).edges).toEqual([]);

      const pending = join(source, "pending.ts");
      writeFileSync(pending, 'export { named } from "./main";');
      expect(buildComponentUsageIndex(source).edges).toEqual([
        { from: "main.ts", to: "pending.ts" },
        { from: "pending.ts", to: "main.ts" },
      ]);
      rmSync(pending);
      expect(buildComponentUsageIndex(source).edges).toEqual([]);
    },
  );
});

test("只从静态路由表确认真实 App 文件和命名视图", () => {
  withSources(
    {
      "src/router.ts": [
        'import Home from "@/views/Home.vue";',
        'import { Overview as Cover } from "./views";',
        'const fake = { path: "/not-a-route", component: Home };',
        "const routes: RouteRecordRaw[] = [",
        '  { path: "/", component: Home },',
        '  { path: "/git", component: () => import("@/views/Git.vue") },',
        '  { path: "/studio", components: { catalog: Cover, sidebar: () => import("./views/Panel.vue") } },',
        '  { path: "/projects/:id", component: () => { return import("./views/Home.vue"); }, children: [',
        '    { path: "", component: Home },',
        '    { path: "files", component: Cover },',
        '    { path: "/absolute", component: Home },',
        "  ] },",
        '  { path: "/old", redirect: "/git" },',
        '  { path: "/broken", component: () => import("./Missing.vue") },',
        "  { path: computedPath, component: Home },",
        '  { path: "/dynamic", component: () => import(pathFromConfig) },',
        "];",
      ].join("\n"),
      "src/views/index.ts": "export const Overview = {};",
      "src/views/Home.vue": "<template><div>Home</div></template>",
      "src/views/Git.vue": "<template><div>Git</div></template>",
      "src/views/Panel.vue": "<template><div>Panel</div></template>",
    },
    (_root, source) => {
      const { routes, unresolvedDynamicImports } = buildComponentUsageIndex(source);
      expect(routes).toEqual([
        { path: "/", file: "views/Home.vue" },
        { path: "/git", file: "views/Git.vue" },
        { path: "/studio", file: "views/index.ts" },
        { path: "/studio", file: "views/Panel.vue" },
        { path: "/projects/:id", file: "views/Home.vue" },
        { path: "/projects/:id/files", file: "views/index.ts" },
        { path: "/absolute", file: "views/Home.vue" },
      ]);
      expect(unresolvedDynamicImports).toBe(1);
    },
  );
});
