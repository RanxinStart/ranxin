import { expect, test } from "bun:test";
import { app } from "./app.ts";
import { render } from "./render.ts";

test("生成可独立打开的清单，保留版本并支持逐条勾选", () => {
  const result = render(app);
  expect(result).toContain('<html lang="zh-CN">');
  expect(result).toContain(app.revision);
  expect(result.match(/type="checkbox"/g)).toHaveLength(app.steps.length);
  expect(result).not.toContain("<script");
});

test("转义源码文本，不把标记直接插到预览", () => {
  const result = render({ ...app, steps: ["<b>&\u0022"] });
  expect(result).toContain("&lt;b&gt;&amp;&quot;");
  expect(result).not.toContain("<b>");
});

test("缺标题、清单为空或含空行时拒绝构建", () => {
  expect(() => render({ ...app, title: " " })).toThrow();
  expect(() => render({ ...app, steps: [] })).toThrow();
  expect(() => render({ ...app, steps: [""] })).toThrow();
});