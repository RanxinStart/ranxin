export type InlineToken =
  | { type: "text"; value: string }
  | { type: "code"; value: string }
  | { type: "strong"; children: InlineToken[] }
  | { type: "em"; children: InlineToken[] }
  | { type: "link"; href: string; children: InlineToken[] };

export type BlockToken =
  | { type: "heading"; level: number; children: InlineToken[] }
  | { type: "paragraph"; children: InlineToken[] }
  | { type: "code"; lang: string; value: string; unclosed?: true }
  | { type: "list"; ordered: boolean; items: InlineToken[][] }
  | { type: "table"; header: InlineToken[][]; rows: InlineToken[][][] }
  | { type: "hr" };
