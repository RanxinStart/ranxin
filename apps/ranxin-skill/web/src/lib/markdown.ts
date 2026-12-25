export interface InlinePart {
  tag: "code" | "strong" | "span" | "a";
  text: string;
  attrs?: Record<string, string>;
}

export type DocBlock =
  | { kind: "heading"; level: number; text: string; id: string }
  | { kind: "paragraph"; text: string }
  | { kind: "code"; text: string; language: string }
  | { kind: "quote"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "table"; header: string[]; rows: string[][] };

export interface DocHeading {
  id: string;
  level: number;
  text: string;
}

export interface ParsedDocument {
  blocks: DocBlock[];
  headings: DocHeading[];
}

const heading = /^(#{1,6})\s+(.+)$/;
const fence = /^\s*(`{3,}|~{3,})(.*)$/;
const listItem = /^\s*(?:([-+*])|(\d+[.)]))\s+(.+)$/;
const tableDivider = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$/;

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

export function inlineParts(text: string): InlinePart[] {
  return text
    .split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]\n]+\]\([^\s)]+\))/)
    .filter(Boolean)
    .map((part): InlinePart => {
      if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
        return { tag: "code", text: part.slice(1, -1) };
      }
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return { tag: "strong", text: part.slice(2, -2) };
      }
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
      if (!link) return { tag: "span", text: part };
      const [, label = "", target = ""] = link;
      const url = URL.canParse(target) ? new URL(target) : undefined;
      if (url && ["https:", "http:"].includes(url.protocol) && !url.username && !url.password) {
        return {
          tag: "a",
          text: label,
          attrs: { href: url.href, target: "_blank", rel: "noopener noreferrer" },
        };
      }
      return { tag: "span", text: label, attrs: { title: target } };
    });
}

export function parseMarkdown(source: string): ParsedDocument {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const frontmatterEnd =
    lines[0]?.trim() === "---"
      ? lines.findIndex((line, index) => index > 0 && line.trim() === "---")
      : -1;
  const blocks: DocBlock[] = [];
  const headings: DocHeading[] = [];

  for (let index = frontmatterEnd + 1; index < lines.length; ) {
    const line = lines[index] ?? "";
    const startFence = line.match(fence);
    const title = line.match(heading);
    const item = line.match(listItem);
    index += 1;
    if (!line.trim()) continue;

    if (startFence) {
      const marker = startFence[1] ?? "```";
      const language = (startFence[2] ?? "").trim().split(/\s+/)[0] ?? "";
      const code: string[] = [];
      while (index < lines.length) {
        const next = lines[index++] ?? "";
        const close = next.match(fence);
        if (close?.[1]?.startsWith(marker) && !close[2]?.trim()) break;
        code.push(next);
      }
      blocks.push({ kind: "code", text: code.join("\n"), language });
    } else if (title) {
      const level = Math.min(6, (title[1]?.length ?? 1) + 2);
      const id = `skill-doc-heading-${headings.length}`;
      const text = title[2] ?? "";
      blocks.push({ kind: "heading", level, text, id });
      headings.push({ id, level, text });
    } else if (item) {
      const ordered = !!item[2];
      const items = [item[3] ?? ""];
      for (
        let next = lines[index]?.match(listItem);
        next && !!next[2] === ordered;
        next = lines[index]?.match(listItem)
      ) {
        items.push(next[3] ?? "");
        index += 1;
      }
      blocks.push({ kind: "list", ordered, items });
    } else if (line.trim().startsWith(">")) {
      const quote = [line.trim().replace(/^>\s?/, "")];
      while (lines[index]?.trim().startsWith(">")) {
        quote.push((lines[index++] ?? "").trim().replace(/^>\s?/, ""));
      }
      blocks.push({ kind: "quote", text: quote.join("\n") });
    } else if (line.includes("|") && tableDivider.test(lines[index] ?? "")) {
      index += 1;
      const rows: string[][] = [];
      while (lines[index]?.includes("|") && lines[index]?.trim()) {
        rows.push(cells(lines[index++] ?? ""));
      }
      blocks.push({ kind: "table", header: cells(line), rows });
    } else {
      const paragraph = [line];
      while (
        lines[index]?.trim() &&
        !heading.test(lines[index] ?? "") &&
        !fence.test(lines[index] ?? "") &&
        !listItem.test(lines[index] ?? "") &&
        !lines[index]?.trim().startsWith(">") &&
        !tableDivider.test(lines[index + 1] ?? "")
      ) {
        paragraph.push(lines[index++] ?? "");
      }
      blocks.push({ kind: "paragraph", text: paragraph.join("\n") });
    }
  }
  return { blocks, headings };
}
