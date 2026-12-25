import type { ReleaseDto, TagDto } from "@/types/skill";

export interface TagSlice {
  id: string;
  label: string;
  count: number;
  ratio: number;
}

export interface TagSummary {
  slices: TagSlice[];
  untagged: number;
  uniqueTags: number;
  taggedSkills: number;
}

export function filterReleases(
  releases: ReleaseDto[],
  query: string,
  tags: string[],
): ReleaseDto[] {
  const keyword = query.trim().toLowerCase();
  return releases.filter(
    (release) =>
      (!keyword ||
        release.name.toLowerCase().includes(keyword) ||
        release.description.toLowerCase().includes(keyword)) &&
      tags.every((tag) => release.tags.includes(tag)),
  );
}

export function summarizeTags(releases: ReleaseDto[], options: TagDto[]): TagSummary {
  const counts = new Map<string, number>();
  let taggedSkills = 0;
  let untagged = 0;
  for (const release of releases) {
    const known = new Set(release.tags);
    if (known.size) taggedSkills += 1;
    else untagged += 1;
    for (const id of known) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const labels = new Map(options.map((option) => [option.id, option.label]));
  const all = [...counts.entries()]
    .map(([id, count]) => ({
      id,
      label: labels.get(id) ?? id,
      count,
      ratio: count / Math.max(1, releases.length),
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "zh-CN"));
  return {
    slices: all,
    untagged,
    uniqueTags: all.length,
    taggedSkills,
  };
}

export function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || "—";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function shortSha(sha: string): string {
  return sha.length > 12 ? `${sha.slice(0, 10)}…` : sha;
}
