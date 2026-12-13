import type { HighlightSegment } from "../types";

/**
 * 把提示词切成结构化片段，供模板用 <span> 渲染。
 * 不使用 v-html：用户输入全程作为纯文本，避免注入。
 */
export function highlightSegments(text: string): HighlightSegment[] {
  const tokenRe = /(【[^】\n]*】|图1|图2|^- )/gm;
  const segments: HighlightSegment[] = [];
  let last = 0;

  for (const match of text.matchAll(tokenRe)) {
    const index = match.index ?? 0;
    if (index > last) segments.push({ type: "plain", text: text.slice(last, index) });

    const token = match[0];
    let type: HighlightSegment["type"] = "plain";
    if (token.startsWith("【")) type = "head";
    else if (token === "图1") type = "src1";
    else if (token === "图2") type = "src2";
    else if (token === "- ") type = "list";

    segments.push({ type, text: token });
    last = index + token.length;
  }

  if (last < text.length) segments.push({ type: "plain", text: text.slice(last) });
  return segments;
}
