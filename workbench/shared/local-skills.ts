export type LocalSkill = {
  name: string;
  directory: string;
  folder: string;
  description: string | null;
  onlineVersion?: string;
  onlineTags?: string[];
};

// 仅接收线上目录的标签 ID，不从技能用途或本地文件猜测标签。
export function readOnlineSkillTags(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length > 32) return undefined;
  const tags = new Set<string>();
  for (const tag of value) {
    if (typeof tag !== "string" || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(tag)) return undefined;
    tags.add(tag);
  }
  return [...tags];
}

export function skillDescriptionSummary(description: string | null | undefined) {
  const text = (description ?? "").replace(/\s+/gu, " ").trim();
  const chars = Array.from(text);
  if (chars.length <= 160) return { text, shortened: false };
  // 只截取原文，优先保留完整句；不推测技能没有声明的能力。
  const head = chars.slice(0, 160).join("");
  const sentence = Math.max(head.lastIndexOf("。"), head.lastIndexOf("！"), head.lastIndexOf("？"), head.lastIndexOf(". "));
  const boundary = head.lastIndexOf(" ");
  const excerpt = sentence >= 55 ? head.slice(0, sentence + 1) : boundary >= 120 ? head.slice(0, boundary) : head;
  return { text: excerpt.trimEnd() + "…", shortened: true };
}

export type SkillSyncOutcome = "copied" | "updated" | "unchanged" | "skipped" | "failed";
export type SkillSyncState = {
  status: "idle" | "running" | "complete" | "failed";
  total: number;
  processed: number;
  copied: number;
  updated: number;
  unchanged: number;
  skipped: number;
  failed: number;
  current?: string;
  notice?: string;
  items: { name: string; version: string; outcome: SkillSyncOutcome; reason?: string }[];
};
