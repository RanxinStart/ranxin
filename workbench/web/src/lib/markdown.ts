import type { BlockToken, InlineToken } from "@/types/markdown";

function parseLink(source: string, start: number): { token: InlineToken; next: number } | null {
  let closeBracket = -1;
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    const char = source.charAt(index);
    if (char === "\\") {
      index += 1;
      continue;
    }
    if (char === "[") depth += 1;
    if (char === "]") {
      depth -= 1;
      if (depth === 0) {
        closeBracket = index;
        break;
      }
    }
  }
  if (closeBracket < 0 || source.charAt(closeBracket + 1) !== "(") return null;
  let level = 1;
  let cursor = closeBracket + 2;
  for (; cursor < source.length; cursor += 1) {
    const char = source.charAt(cursor);
    if (char === "\\") {
      cursor += 1;
      continue;
    }
    if (char === "(") level += 1;
    if (char === ")") {
      level -= 1;
      if (level === 0) break;
    }
  }
  if (level !== 0) return null;
  const href = source.slice(closeBracket + 2, cursor).trim();
  if (!href) return null;
  const label = source.slice(start + 1, closeBracket);
  return {
    token: { type: "link", href, children: parseInline(label) },
    next: cursor + 1,
  };
}

export function parseInline(source: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let buffer = "";
  let index = 0;
  const flush = () => {
    if (buffer) {
      tokens.push({ type: "text", value: buffer });
      buffer = "";
    }
  };
  while (index < source.length) {
    const char = source.charAt(index);
    if (char === "\\" && index + 1 < source.length) {
      buffer += source.charAt(index + 1);
      index += 2;
      continue;
    }
    if (char === "`") {
      const end = source.indexOf("`", index + 1);
      if (end > index + 1) {
        flush();
        tokens.push({ type: "code", value: source.slice(index + 1, end) });
        index = end + 1;
        continue;
      }
    }
    if (source.startsWith("**", index)) {
      const end = source.indexOf("**", index + 2);
      if (end > index + 2) {
        flush();
        tokens.push({
          type: "strong",
          children: parseInline(source.slice(index + 2, end)),
        });
        index = end + 2;
        continue;
      }
    }
    if (char === "*" && !source.startsWith("**", index)) {
      const end = source.indexOf("*", index + 1);
      if (end > index + 1) {
        flush();
        tokens.push({ type: "em", children: parseInline(source.slice(index + 1, end)) });
        index = end + 1;
        continue;
      }
    }
    if (char === "[") {
      const link = parseLink(source, index);
      if (link) {
        flush();
        tokens.push(link.token);
        index = link.next;
        continue;
      }
    }
    buffer += char;
    index += 1;
  }
  flush();
  return tokens;
}

function splitRow(line: string): string[] {
  let value = line.trim();
  if (value.startsWith("|")) value = value.slice(1);
  if (value.endsWith("|")) value = value.slice(0, -1);
  return value.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  if (!line.includes("-") || !line.includes("|")) return false;
  const cells = splitRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function isTableStart(lines: string[], index: number): boolean {
  const line = lines[index] ?? "";
  const next = lines[index + 1] ?? "";
  return line.includes("|") && isTableSeparator(next);
}

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index] ?? "";
  if (!line.trim()) return true;
  if (/^```|^~~~/.test(line)) return true;
  if (/^#{1,6}\s+/.test(line)) return true;
  if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(line)) return true;
  if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) return true;
  return isTableStart(lines, index);
}

export function parseMarkdown(source: string): BlockToken[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: BlockToken[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (!line.trim()) {
      index += 1;
      continue;
    }
    const fence = /^(```|~~~)\s*([^\s`]*)\s*$/.exec(line);
    if (fence) {
      const marker = fence[1] ?? "```";
      const lang = fence[2] ?? "";
      const content: string[] = [];
      index += 1;
      while (index < lines.length && !(lines[index] ?? "").startsWith(marker)) {
        content.push(lines[index] ?? "");
        index += 1;
      }
      const closed = index < lines.length;
      if (closed) index += 1;
      blocks.push({
        type: "code",
        lang,
        value: content.join("\n"),
        ...(closed ? {} : { unclosed: true }),
      });
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({
        type: "heading",
        level: (heading[1] ?? "#").length,
        children: parseInline((heading[2] ?? "").trim()),
      });
      index += 1;
      continue;
    }
    if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) {
      blocks.push({ type: "hr" });
      index += 1;
      continue;
    }
    if (isTableStart(lines, index)) {
      const header = splitRow(line).map(parseInline);
      const rows: InlineToken[][][] = [];
      index += 2;
      while (index < lines.length) {
        const row = lines[index] ?? "";
        if (!row.trim() || !row.includes("|")) break;
        rows.push(splitRow(row).map(parseInline));
        index += 1;
      }
      blocks.push({ type: "table", header, rows });
      continue;
    }
    const list = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (list) {
      const ordered = /^\d/.test(list[2] ?? "");
      const items: string[] = [];
      while (index < lines.length) {
        const current = lines[index] ?? "";
        const match = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(current);
        if (!match || /^\d/.test(match[2] ?? "") !== ordered) break;
        items.push(match[3] ?? "");
        index += 1;
        while (
          index < lines.length &&
          /^\s{2,}\S/.test(lines[index] ?? "") &&
          !/^(\s*)([-*+]|\d+[.)])\s+/.test(lines[index] ?? "")
        ) {
          const continuation = (lines[index] ?? "").trim();
          items[items.length - 1] = `${items[items.length - 1] ?? ""} ${continuation}`;
          index += 1;
        }
      }
      blocks.push({ type: "list", ordered, items: items.map(parseInline) });
      continue;
    }
    const paragraph: string[] = [line];
    index += 1;
    while (index < lines.length && !isBlockStart(lines, index)) {
      paragraph.push(lines[index] ?? "");
      index += 1;
    }
    blocks.push({ type: "paragraph", children: parseInline(paragraph.join("\n")) });
  }
  return blocks;
}

export function resolveMarkdownHref(href: string, projectId: string): string | null {
  const value = href.trim();
  if (!value) return null;
  if (/^(?:https?:|mailto:)/i.test(value)) return value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
  if (value.startsWith("//") || value.startsWith("#")) return null;
  const pathPart = value.split(/[?#]/)[0] ?? "";
  const clean = pathPart.replace(/^\.\//, "").replace(/^\/+/, "");
  if (!clean) return null;
  const segments = clean.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) return null;
  const encoded = segments.map((segment) => encodeURIComponent(segment)).join("/");
  return `/files/projects/${encodeURIComponent(projectId)}/${encoded}`;
}
