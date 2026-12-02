type Tone = "plain" | "key" | "string" | "number" | "literal" | "punctuation" | "tag" | "comment";

interface Token {
  text: string;
  tone: Tone;
  offset: number;
}

const JSON_PART =
  /"(?:\\[^\r\n]|[^"\\\r\n])*"|\b(?:true|false|null)\b|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}[\],:]/g;
const SVG_PART =
  /<!--.*?(?:-->|$)|<!\[CDATA\[.*?(?:\]\]>|$)|<\?.*?(?:\?>|$)|<![^>]*>|<\/?[A-Za-z_][\w:.-]*(?:[^<>"']|"[^"]*"|'[^']*')*>|&(?:[\w:.#-]+);/gs;
const TAG_PART = /<\/?[A-Za-z_][\w:.-]*|\/?>|\s+[A-Za-z_][\w:.-]*(?=\s*=)|"[^"]*"|'[^']*'|=/g;
const KEY_SUFFIX = /\s*:/y;
const TOKEN_LIMIT = 48000;

export function highlightSource(
  source: string,
  language: "json" | "svg",
): {
  tokens: Token[];
  limited: boolean;
} {
  const tokens: Token[] = [];
  let offset = 0;

  function append(text: string, tone: Tone, start: number): void {
    if (start > offset) tokens.push({ text: source.slice(offset, start), tone: "plain", offset });
    tokens.push({ text, tone, offset: start });
    offset = start + text.length;
  }

  for (const match of source.matchAll(language === "json" ? JSON_PART : SVG_PART)) {
    if (tokens.length >= TOKEN_LIMIT) break;
    const [part] = match;
    if (language === "json") {
      if (part.startsWith('"')) {
        KEY_SUFFIX.lastIndex = match.index + part.length;
        append(part, KEY_SUFFIX.test(source) ? "key" : "string", match.index);
      } else if (/^[a-z]/.test(part)) {
        append(part, "literal", match.index);
      } else {
        append(part, /^[-\d]/.test(part) ? "number" : "punctuation", match.index);
      }
    } else if (/^<\/?[A-Za-z_]/.test(part)) {
      for (const attr of part.matchAll(TAG_PART)) {
        if (tokens.length >= TOKEN_LIMIT) break;
        const [text] = attr;
        const tone = /^["']/.test(text) ? "string" : /^\s/.test(text) ? "key" : "tag";
        append(text, tone, match.index + attr.index);
      }
    } else {
      append(part, part.startsWith("&") ? "literal" : "comment", match.index);
    }
  }
  const limited = tokens.length >= TOKEN_LIMIT && offset < source.length;
  if (offset < source.length) tokens.push({ text: source.slice(offset), tone: "plain", offset });
  return { tokens, limited };
}
