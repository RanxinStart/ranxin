import { expect, test } from "bun:test";
import { highlightSource } from "../src/lib/source-highlight";

test("highlights JSON without altering escapes, precision, or whitespace", () => {
  const source = '{\r\n  "key": "a\\"<>", "id": 9007199254740993, "n": -1.25e+3, "ok": true\r\n}';
  const { tokens } = highlightSource(source, "json");
  expect(tokens.map((token) => token.text).join("")).toBe(source);
  expect(tokens.filter((token) => token.tone === "key").map((token) => token.text)).toEqual([
    '"key"',
    '"id"',
    '"n"',
    '"ok"',
  ]);
  expect(tokens.filter((token) => token.tone === "number").map((token) => token.text)).toEqual([
    "9007199254740993",
    "-1.25e+3",
  ]);
});

test("highlights SVG tags, attributes, comments, and embedded source as text", () => {
  const source =
    '<?xml version="1.0"?>\n<svg aria-label="a > b"><!-- x\ny --><text>&amp;</text><script>Hello</script></svg>';
  const { tokens } = highlightSource(source, "svg");
  expect(tokens.map((token) => token.text).join("")).toBe(source);
  expect(tokens).toContainEqual(expect.objectContaining({ text: "<svg", tone: "tag" }));
  expect(tokens).toContainEqual(expect.objectContaining({ text: " aria-label", tone: "key" }));
  expect(tokens).toContainEqual(expect.objectContaining({ text: '"a > b"', tone: "string" }));
  expect(tokens).toContainEqual(
    expect.objectContaining({ text: "<!-- x\ny -->", tone: "comment" }),
  );
  expect(tokens).toContainEqual(expect.objectContaining({ text: "&amp;", tone: "literal" }));
});

test("keeps the rest of large source after reaching the highlight limit", () => {
  const source = `[${'"x",'.repeat(30000)}null]`;
  const { tokens, limited } = highlightSource(source, "json");
  expect(limited).toBe(true);
  expect(tokens.at(-1)?.tone).toBe("plain");
  expect(tokens.map((token) => token.text).join("")).toBe(source);
});

test("Markdown headings, links and inline code remain literal and code syntax is readable", () => {
  const markdown =
    "# 标题\r\n**强调** [链接](https://example.invalid) " +
    String.fromCharCode(96) +
    "func" +
    String.fromCharCode(96) +
    "\n<script>none</script>";
  const md = highlightSource(markdown, "markdown").tokens;
  expect(md.map((token) => token.text).join("")).toBe(markdown);
  expect(md).toContainEqual(expect.objectContaining({ text: "# 标题", tone: "heading" }));
  expect(md).toContainEqual(
    expect.objectContaining({ text: "[链接](https://example.invalid)", tone: "tag" }),
  );
  const code = 'export const foo = "中文"; // comment\nreturn 123;';
  const tokens = highlightSource(code, "code").tokens;
  expect(tokens.map((token) => token.text).join("")).toBe(code);
  for (const [text, tone] of [
    ["export", "keyword"],
    ['"中文"', "string"],
    ["// comment", "comment"],
    ["123", "number"],
  ])
    expect(tokens).toContainEqual(expect.objectContaining({ text, tone }));
});
test("configuration, script and plain text preserve indentation and content", () => {
  const yaml = 'name: "测试"\ncount: 5 # 注释\nflag: true';
  const tokens = highlightSource(yaml, "config").tokens;
  expect(tokens.map((token) => token.text).join("")).toBe(yaml);
  expect(tokens).toContainEqual(expect.objectContaining({ text: "name", tone: "key" }));
  expect(tokens).toContainEqual(expect.objectContaining({ text: "# 注释", tone: "comment" }));
  const python = "def hello():\n    return 2 # hi";
  const script = highlightSource(python, "script").tokens;
  expect(script.map((token) => token.text).join("")).toBe(python);
  expect(script).toContainEqual(expect.objectContaining({ text: "def", tone: "keyword" }));
  expect(highlightSource("<svg> text", "plain").tokens).toEqual([
    { text: "<svg> text", offset: 0, tone: "plain" },
  ]);
});
