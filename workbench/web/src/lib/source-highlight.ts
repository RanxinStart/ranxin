export type SourceLanguage = "json" | "svg" | "markdown" | "config" | "code" | "script" | "plain";
type Tone =
  | "plain"
  | "key"
  | "string"
  | "number"
  | "literal"
  | "punctuation"
  | "tag"
  | "comment"
  | "keyword"
  | "heading";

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
const MARKDOWN_PART =
  /^[ \t]{0,3}#{1,6}[ \t]+[^\r\n]*|^[ \t]{0,3}(?:\x60{3,}|~{3,})[^\r\n]*|<!--[\s\S]*?(?:-->|$)|\x60[^\x60\r\n]+\x60|\*\*[^*\r\n]+\*\*|__[^_\r\n]+__|\[[^\]\r\n]+\]\([^)\r\n]+\)|^[ \t]*(?:>|[-+*]|\d+\.)[ \t]+/gm;
const CODE_PART =
  /\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*'|\x60(?:\\[\s\S]|[^\x60\\])*\x60|\b(?:0[xX][\da-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b|\b[A-Za-z_$][\w$]*\b|[{}()[\],;:.]/g;
const SCRIPT_PART =
  /#[^\r\n]*|--[ \t][^\r\n]*|\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*'|\b(?:0[xX][\da-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b|\b[A-Za-z_$][\w$]*\b|[{}()[\],;:.]/g;
const CONFIG_PART =
  /#[^\r\n]*|^[ \t]*;[^\r\n]*|^[ \t]*\[[^\]\r\n]+\]|"(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*'|[A-Za-z_][\w.-]*(?=[ \t]*[:=])|\b(?:true|false|null|yes|no|on|off)\b|-?\b\d+(?:\.\d+)?\b|[{}[\],:=]/gm;
const KEYWORDS = new Set(
  "abstract as async await break case catch class const continue def default delete do elif else enum export extends final finally fn for from func function if impl import in interface is let match mod mut namespace new not of or package pass private protected pub public raise ref return self static struct super switch this throw trait try type typeof use using val var void while with yield sizeof select where insert update create alter drop into values dockerfile run copy env workdir cmd entrypoint".split(
    " ",
  ),
);
const LITERALS = new Set("true false null undefined none nil nan infinity".split(" "));

function basicTone(part: string, language: SourceLanguage): Tone {
  if (language === "markdown") {
    if (/^\s*#{1,6}\s/.test(part)) return "heading";
    if (part.startsWith("<!--")) return "comment";
    if (/^\s*[\x60~]{3,}/.test(part)) return "keyword";
    if (part.startsWith("\x60")) return "string";
    if (/^(?:\*\*|__)/.test(part)) return "heading";
    if (part.startsWith("[")) return "tag";
    return "punctuation";
  }
  if (/^(?:\/\/|\/\*|#|--\s)/.test(part) || (language === "config" && /^\s*;/.test(part)))
    return "comment";
  if (/^["'\x60]/.test(part)) return "string";
  if (/^-?\d/.test(part)) return "number";
  const lower = part.toLowerCase();
  if (LITERALS.has(lower)) return "literal";
  if (language === "config") {
    if (/^\s*\[.+\]$/.test(part)) return "heading";
    return /^[A-Za-z_]/.test(part) ? "key" : "punctuation";
  }
  if (KEYWORDS.has(lower)) return "keyword";
  return /^[A-Za-z_$]/.test(part) ? "plain" : "punctuation";
}

export function highlightSource(
  source: string,
  language: SourceLanguage,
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

  const pattern = {
    json: JSON_PART,
    svg: SVG_PART,
    markdown: MARKDOWN_PART,
    config: CONFIG_PART,
    code: CODE_PART,
    script: SCRIPT_PART,
    plain: null,
  }[language];
  for (const match of pattern ? source.matchAll(pattern) : []) {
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
    } else if (language !== "svg") {
      const tone = basicTone(part, language);
      if (tone !== "plain") append(part, tone, match.index);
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
