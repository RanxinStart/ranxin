import type { TagSlice } from "@/lib/skillAnalytics";
import type { ReleaseDto } from "@/types/skill";

const TAG_COLORS: Record<string, string> = {
  development: "#4f46e5",
  testing: "#059669",
  operations: "#ea580c",
  data: "#0891b2",
  writing: "#7c3aed",
  research: "#2563eb",
  design: "#db2777",
  productivity: "#0d9488",
  automation: "#d97706",
  "agent-tools": "#9333ea",
};

const FALLBACK_COLORS = ["#4f46e5", "#0891b2", "#7c3aed", "#2563eb", "#0d9488"];

export function skillAccentColor(tags: string[]): string {
  for (const tag of tags) {
    const mapped = TAG_COLORS[tag];
    if (mapped) return mapped;
  }
  const first = tags[0] ?? "";
  if (!first) return "#64748b";
  let hash = 0;
  for (let index = 0; index < first.length; index += 1) {
    hash = (hash * 31 + first.charCodeAt(index)) >>> 0;
  }
  return FALLBACK_COLORS[hash % FALLBACK_COLORS.length] ?? "#4f46e5";
}

export interface ConstellationNode {
  id: string;
  label: string;
  count: number;
  x: number;
  y: number;
  r: number;
  width: number;
  height: number;
}

export interface CooccurrenceLink {
  source: string;
  target: string;
  count: number;
}

const SLOT_ORDER: ReadonlyArray<[number, number, number]> = [
  [210, 123, 0],
  [210, 40, 4],
  [354, 123, -5],
  [210, 206, -3],
  [66, 123, 6],
  [348, 40, -6],
  [72, 206, 5],
  [72, 40, -4],
  [350, 206, 6],
];

export function buildTagConstellation(slices: TagSlice[], maxNodes = 9): ConstellationNode[] {
  const maxCount = Math.max(1, ...slices.map((slice) => slice.count));
  return slices.slice(0, Math.min(9, maxNodes)).map((slice, index) => {
    const [slotX, slotY, jitterX] = SLOT_ORDER[index] ?? [210, 123, 0];
    const r = 25 + Math.sqrt(slice.count / maxCount) * 9;
    return {
      id: slice.id,
      label: slice.label,
      count: slice.count,
      x: slotX + jitterX,
      y: slotY,
      r: Math.round(r * 10) / 10,
      width: r * 2,
      height: r * 2,
    };
  });
}

export function buildCooccurrenceLinks(
  releases: ReleaseDto[],
  slices: TagSlice[],
  maxLinks = 12,
): CooccurrenceLink[] {
  const topIds = slices.slice(0, 9).map((slice) => slice.id);
  const links = new Map<string, CooccurrenceLink>();
  for (const release of releases) {
    const present = topIds.filter((id) => release.tags.includes(id)).sort();
    for (const source of present) {
      for (const target of present) {
        if (source >= target) continue;
        const key = `${source}|${target}`;
        const existing = links.get(key);
        links.set(key, {
          source,
          target,
          count: (existing?.count ?? 0) + 1,
        });
      }
    }
  }
  return [...links.values()]
    .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source))
    .slice(0, maxLinks);
}
