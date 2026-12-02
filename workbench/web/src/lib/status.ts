import type { ArtifactStatus } from "@/types/workbench";

export const STATUS_LABELS: Record<ArtifactStatus, string> = {
  draft: "草稿",
  selected: "已选用",
  archived: "已归档",
  discarded: "废稿",
};

export const STATUS_CLASSES: Record<ArtifactStatus, string> = {
  draft: "bg-paper-deep text-ink-soft",
  selected: "bg-accent-soft text-accent",
  archived: "bg-[#e9e3d5] text-[#6f5c34]",
  discarded: "bg-[#f0e2de] text-[#8d4b3a]",
};

export const STATUS_OPTIONS = (Object.keys(STATUS_LABELS) as ArtifactStatus[]).map((value) => ({
  value,
  label: STATUS_LABELS[value],
}));
