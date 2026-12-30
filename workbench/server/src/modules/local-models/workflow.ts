import {
  describeModelWorkflow,
  type WorkflowFormat,
  type WorkflowOutput,
} from "../../../../shared/local-models.ts";
import dictionary from "./data/wd-tags-zh.json" with { type: "json" };

const groups = ["rating", "general", "characters"] as const;
const groupNames = { rating: "内容分级", general: "普通标签", characters: "角色" } as const;
type Group = (typeof groups)[number];
type LocalizedScore = { tag: string; label: string; score: number };
type ChineseResult = Record<Group, LocalizedScore[]>;
const chinese = new Map(Object.entries(dictionary));

function localize(result: unknown): ChineseResult {
  const data = result as Partial<Record<Group, { tag: string; score: number }[]>> | undefined;
  const translated: ChineseResult = { rating: [], general: [], characters: [] };
  for (const group of groups) {
    if (!Array.isArray(data?.[group])) throw new Error("WD 标签结果缺少分类");
    translated[group] = data[group].map(({ tag, score }) => {
      const label = chinese.get(tag);
      if (!label) throw new Error(`WD 中文词典缺少标签 ${tag}`);
      return { tag, label, score };
    });
  }
  return translated;
}

function csvCell(text: string) {
  const safe = /^[\s\uFEFF]*[=+@-]|^[\r\t\n]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

function represent(result: unknown, format: WorkflowFormat): WorkflowOutput {
  if (format === "json") {
    return {
      text: JSON.stringify(result ?? null, null, 2),
      extension: "json",
      mime: "application/json",
    };
  }
  if (format === "text")
    return {
      text:
        (result as { translation?: string; response?: string }).translation ??
        (result as { response: string }).response,
      extension: "txt",
      mime: "text/plain",
    };
  const labels = result as ChineseResult;
  if (format === "tags") {
    const plain = [...new Set([...labels.general, ...labels.characters].map(({ label }) => label))];
    return { text: plain.join("、"), extension: "txt", mime: "text/plain" };
  }
  const lines = groups.flatMap((group) =>
    labels[group].map(
      ({ tag, label, score }) => `${csvCell(label)},${csvCell(tag)},${score},${groupNames[group]}`,
    ),
  );
  return {
    text: ["中文标签,原始标签,置信度,分类", ...lines].join("\r\n"),
    extension: "csv",
    mime: "text/csv",
  };
}

export function createModelWorkflow(
  id: string,
  inputTypes: readonly string[],
  chineseTags: boolean,
  canvasEnabled = id === "moss-image-sft",
) {
  return {
    definition: describeModelWorkflow(id, inputTypes, chineseTags, canvasEnabled),
    complete: chineseTags ? localize : (value: unknown) => value,
    represent,
  };
}
