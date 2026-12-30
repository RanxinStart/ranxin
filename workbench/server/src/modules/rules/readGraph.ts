import { posix } from "node:path";
import type { RuleReadEdgeDto, RuleReadEdgeKind } from "./model.ts";

type Document = { id: string; source: string; categoryId?: string };

// 只识别有明确依据的阅读入口；其他 Markdown 链接不推断为必读依赖。
const referenceCategories = new Set([
  "visual-design",
  "rule-research",
  "product-plans",
  "reviews-lessons",
  "engineering-archive",
]);

function referenceKind(
  document: Document,
  target: Document,
  heading: string,
  tableIsReadingEntry: boolean,
  line: string,
  start: number,
  end: number,
): RuleReadEdgeKind {
  // 历史验收中引用 AGENTS 仍是历史证据，不是当前任务的导航。
  if (
    ["product-plans", "reviews-lessons", "engineering-archive"].includes(document.categoryId ?? "")
  )
    return "reference";
  if (target.source === "AGENTS.md" || /子系统导航/.test(heading)) return "navigation";
  if (referenceCategories.has(target.categoryId ?? "")) return "reference";
  if (tableIsReadingEntry) return "conditional";
  const before = line.slice(0, start);
  const after = line.slice(end);
  if (/例如|比如|示例|范例/.test(before)) return "reference";
  if (/(?:必须(?:先)?(?:阅读|读取|读)|先(?:阅读|读取|读)|读取|阅读)\s*$/.test(before)) {
    return /(?:时[，,：:]?|若|如果|涉及|需要|修改|新增|采用前|使用前|变更)/.test(before)
      ? "conditional"
      : "required";
  }
  if (/\*\*\[ALWAYS\]\*\*/.test(before) && /按\s*$/.test(before) && /^\s*(?:执行|实施)/.test(after))
    return "required";
  return "link";
}

export function ruleReadGraph(
  documents: readonly Document[],
  read: (source: string) => string,
): RuleReadEdgeDto[] {
  const registered = new Map(
    documents.map((document) => [document.source.replaceAll("\\", "/"), document]),
  );
  const edges: RuleReadEdgeDto[] = [];
  for (const document of documents) {
    const source = document.source.replaceAll("\\", "/");
    let fence: string | undefined;
    let heading = "";
    let tableIsReadingEntry = false;
    const seen = new Set<string>();
    for (const line of read(document.source).split(/\r?\n/)) {
      const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (marker?.[1]) {
        if (!fence) fence = marker[1];
        else if (
          marker[1][0] === fence[0] &&
          marker[1].length >= fence.length &&
          !marker[2]?.trim()
        )
          fence = undefined;
        continue;
      }
      if (fence || /^(?: {4}|\t)/.test(line)) continue;
      const title = /^ {0,3}#{1,6}\s+(.+)$/.exec(line)?.[1];
      if (title) heading = title.trim();
      const tableContext = /^\s*\|\s*([^|]+)\|/.exec(line)?.[1]?.trim();
      if (!tableContext) tableIsReadingEntry = false;
      else if (/^\s*\|\s*(?:触发条件|工作|Condition)\s*\|\s*(?:阅读入口|必须先读|Rule)/.test(line))
        tableIsReadingEntry = true;
      // 保持源行字位，跳过行内代码中的示意链接。
      const prose = line.replace(/(`+).*?\1/g, (code) => " ".repeat(code.length));
      for (const match of prose.matchAll(
        /(!?)\[([^\]\r\n]+)\]\((<[^>\r\n]+>|[^\s)]+)(?:\s+"[^"]*")?\)/g,
      )) {
        const [, image, maskedLabel, destination] = match;
        if (image || !destination || !maskedLabel) continue;
        const label = line.slice(match.index + 1, match.index + 1 + maskedLabel.length);
        const link = destination.replace(/^<|>$/g, "");
        if (/^(?:[a-z][a-z0-9+.-]*:|[/\\#])/i.test(link)) continue;
        const [path = "", fragment = ""] = link.split("#", 2);
        try {
          const target = registered.get(
            posix.join(posix.dirname(source), decodeURIComponent(path.split("?")[0] ?? "")),
          );
          if (!target || target.id === document.id) continue;
          const anchor = decodeURIComponent(fragment);
          const context = tableContext || heading;
          const kind = referenceKind(
            document,
            target,
            heading,
            tableIsReadingEntry,
            line,
            match.index,
            match.index + match[0].length,
          );
          const key = JSON.stringify([target.id, anchor, context, label, kind, line.trim()]);
          if (seen.has(key)) continue;
          seen.add(key);
          edges.push({
            from: document.id,
            to: target.id,
            label,
            anchor,
            context,
            kind,
            excerpt: line.trim(),
          });
        } catch {
          // Malformed Markdown URLs are also checked by rules:check.
        }
      }
    }
  }
  return edges;
}
