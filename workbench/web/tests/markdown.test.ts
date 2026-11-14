import { describe, expect, test } from "bun:test";
import { parseInline, parseMarkdown, resolveMarkdownHref } from "../src/lib/markdown.ts";

describe("parseInline", () => {
  test("parses emphasis, code and escaped characters", () => {
    const tokens = parseInline("**粗体**与*斜体*和`code`，转义 \\*星号\\*");
    expect(tokens[0]).toEqual({ type: "strong", children: [{ type: "text", value: "粗体" }] });
    expect(tokens[1]).toEqual({ type: "text", value: "与" });
    expect(tokens[2]).toEqual({ type: "em", children: [{ type: "text", value: "斜体" }] });
    expect(tokens[3]).toEqual({ type: "text", value: "和" });
    expect(tokens[4]).toEqual({ type: "code", value: "code" });
    expect(tokens[5]).toEqual({ type: "text", value: "，转义 *星号*" });
  });

  test("keeps balanced parentheses and nested brackets inside links", () => {
    const tokens = parseInline("[外层 [内层] 文本](https://example.com/a_(b))");
    expect(tokens).toHaveLength(1);
    const link = tokens[0];
    expect(link?.type).toBe("link");
    if (link?.type !== "link") throw new Error("期望链接");
    expect(link.href).toBe("https://example.com/a_(b)");
    expect(link.children).toEqual([{ type: "text", value: "外层 [内层] 文本" }]);
  });

  test("leaves unterminated markers as text", () => {
    expect(parseInline("**未闭合")).toEqual([{ type: "text", value: "**未闭合" }]);
    expect(parseInline("[没有目标]")).toEqual([{ type: "text", value: "[没有目标]" }]);
  });
});

describe("parseMarkdown", () => {
  test("keeps headings, lists, tables, code fences and rules in order", () => {
    const blocks = parseMarkdown(
      [
        "# 标题",
        "",
        "第一段 **重点**。",
        "",
        "- 一项",
        "- 二项",
        "",
        "1. 第一",
        "2. 第二",
        "",
        "| 名称 | 说明 |",
        "| --- | --- |",
        "| A | B |",
        "",
        "```ts",
        "const x = 1;",
        "```",
        "",
        "---",
      ].join("\n"),
    );
    expect(blocks.map((block) => block.type)).toEqual([
      "heading",
      "paragraph",
      "list",
      "list",
      "table",
      "code",
      "hr",
    ]);
    const heading = blocks[0];
    expect(heading).toEqual({
      type: "heading",
      level: 1,
      children: [{ type: "text", value: "标题" }],
    });
    const paragraph = blocks[1];
    expect(paragraph?.type).toBe("paragraph");
    if (paragraph?.type === "paragraph") {
      expect(paragraph.children[0]).toEqual({ type: "text", value: "第一段 " });
      expect(paragraph.children[1]).toEqual({
        type: "strong",
        children: [{ type: "text", value: "重点" }],
      });
    }
    const unordered = blocks[2];
    expect(unordered?.type === "list" && unordered.ordered).toBe(false);
    const ordered = blocks[3];
    expect(ordered?.type === "list" && ordered.ordered).toBe(true);
    const table = blocks[4];
    expect(table?.type).toBe("table");
    if (table?.type === "table") {
      expect(table.header).toHaveLength(2);
      expect(table.rows).toEqual([
        [[{ type: "text", value: "A" }], [{ type: "text", value: "B" }]],
      ]);
    }
    expect(blocks[5]).toEqual({ type: "code", lang: "ts", value: "const x = 1;" });
  });

  test("joins indented continuation lines into the same list item", () => {
    const blocks = parseMarkdown("- 第一行\n  继续说明\n- 第二项");
    expect(blocks).toHaveLength(1);
    const list = blocks[0];
    expect(list?.type === "list" && list.items[0]).toEqual([
      { type: "text", value: "第一行 继续说明" },
    ]);
  });
});

describe("resolveMarkdownHref", () => {
  test("keeps absolute links and anchors out of the file route", () => {
    expect(resolveMarkdownHref("https://example.com/a?b=1#c", "home")).toBe(
      "https://example.com/a?b=1#c",
    );
    expect(resolveMarkdownHref("mailto:a@example.com", "home")).toBe("mailto:a@example.com");
    expect(resolveMarkdownHref("#section", "home")).toBeNull();
  });

  test("rejects script, data, file and parent traversal targets", () => {
    expect(resolveMarkdownHref("javascript:alert(1)", "home")).toBeNull();
    expect(resolveMarkdownHref("data:text/html,<b>x</b>", "home")).toBeNull();
    expect(resolveMarkdownHref("file:///etc/passwd", "home")).toBeNull();
    expect(resolveMarkdownHref("//evil.example/x", "home")).toBeNull();
    expect(resolveMarkdownHref("../secret.md", "home")).toBeNull();
    expect(resolveMarkdownHref("images/../../manifest.json", "home")).toBeNull();
  });

  test("maps project-relative paths into the registered file route", () => {
    expect(resolveMarkdownHref("./images/cover-v1.png", "home")).toBe(
      "/files/projects/home/images/cover-v1.png",
    );
    expect(resolveMarkdownHref("html/v1/index.html#top", "home")).toBe(
      "/files/projects/home/html/v1/index.html",
    );
    expect(resolveMarkdownHref("images/封面 1.png", "home")).toBe(
      "/files/projects/home/images/%E5%B0%81%E9%9D%A2%201.png",
    );
  });
});
