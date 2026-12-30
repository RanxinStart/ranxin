import { posix } from "node:path";
import type { RuleReadEdgeDto } from "./model.ts";

type Document = { id: string; source: string };

export function ruleReadGraph(
  documents: readonly Document[],
  read: (source: string) => string,
): RuleReadEdgeDto[] {
  const registered = new Map(
    documents.map((document) => [document.source.replaceAll("\\", "/"), document.id]),
  );
  const edges: RuleReadEdgeDto[] = [];
  for (const document of documents) {
    const source = document.source.replaceAll("\\", "/");
    let fence: string | undefined;
    let heading = "";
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
      // Table rows in AGENTS.md pair the reading entry with its trigger.
      const tableContext = /^\s*\|\s*([^|]+)\|/.exec(line)?.[1]?.trim();
      const prose = line.replace(/(`+).*?\1/g, "");
      for (const match of prose.matchAll(
        /(!?)\[([^\]\r\n]+)\]\((<[^>\r\n]+>|[^\s)]+)(?:\s+"[^"]*")?\)/g,
      )) {
        const [, image, label, destination] = match;
        if (image || !destination || !label) continue;
        const link = destination.replace(/^<|>$/g, "");
        if (/^(?:[a-z][a-z0-9+.-]*:|[/\\#])/i.test(link)) continue;
        const [path = "", fragment = ""] = link.split("#", 2);
        try {
          const target = registered.get(
            posix.join(posix.dirname(source), decodeURIComponent(path.split("?")[0] ?? "")),
          );
          if (!target || target === document.id) continue;
          const anchor = decodeURIComponent(fragment);
          const context = tableContext || heading;
          const key = JSON.stringify([target, anchor, context, label]);
          if (seen.has(key)) continue;
          seen.add(key);
          edges.push({ from: document.id, to: target, label, anchor, context });
        } catch {
          // Malformed Markdown URLs are also checked by rules:check.
        }
      }
    }
  }
  return edges;
}
