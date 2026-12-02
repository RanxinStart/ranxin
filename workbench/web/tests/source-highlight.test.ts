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
