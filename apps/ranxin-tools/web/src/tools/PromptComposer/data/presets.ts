import type { PresetDef, PresetRow, Source } from "../types";
import { ALL_ROLE_PARTS, ROLE_GROUPS, STYLE_PARTS } from "./roleParts";

/** all 为基准值；groups2 / parts2 取图2；groups1 / parts1 取图1；invert 表示整体反选 */
export const PRESETS: Readonly<Record<string, PresetDef>> = {
  /* 单项：只动一处或一组 */
  style: {
    label: "画风迁移",
    all: 1,
    parts2: STYLE_PARTS,
    tip: "线条、上色、光影、细节 4 项换成图2的画法，其余全部沿用图1",
  },
  outfit: {
    label: "换装",
    all: 1,
    groups2: ["outfit"],
    parts2: STYLE_PARTS,
    tip: "上装到下装整套 9 项取图2，画法一并切换",
  },
  head: {
    label: "换头",
    all: 1,
    groups2: ["head"],
    parts2: STYLE_PARTS,
    tip: "发型、脸型、五官、妆容共 10 项取图2，画法一并切换",
  },
  face: {
    label: "换脸",
    all: 1,
    parts2: ["faceShape", "eyes", "brows", "noseMouth", "skin", "makeup"],
    tip: "只换五官、肤质与妆容 6 项，发型发色仍是图1，保留图1画法",
  },
  hair: {
    label: "换发型",
    all: 1,
    parts2: ["hairStyle", "hairColor"],
    tip: "只换发型与发色 2 项，其余不动，保留图1画法",
  },
  pose: {
    label: "换姿态",
    all: 1,
    groups2: ["body"],
    parts2: STYLE_PARTS,
    tip: "体型、姿势、手势、朝向、景别共 5 项取图2，画法一并切换",
  },
  bodyType: {
    label: "换体型",
    all: 1,
    parts2: ["body"],
    tip: "只换身高与头身比，姿势、手势、景别沿用图1",
  },
  hand: { label: "换手部", all: 1, parts2: ["hands"], tip: "只换手型与手势，保留图1画法" },
  scene: {
    label: "换场景",
    all: 1,
    parts2: ["background", "props", ...STYLE_PARTS],
    tip: "背景与道具取图2，画法一并切换，人物本身保持图1",
  },
  palette: {
    label: "换配色",
    all: 1,
    parts2: ["palette", "pattern"],
    tip: "只换服装配色与纹样，画法保留图1，相当于给图1重新上色",
  },

  /* 组合：多组一起换 */
  outfitHead: {
    label: "换装+换头",
    all: 1,
    groups2: ["head", "outfit"],
    parts2: STYLE_PARTS,
    tip: "头部 10 项 + 服装 9 项取自图2，只剩身体与背景留在图1",
  },
  headPose: {
    label: "换头+姿态",
    all: 1,
    groups2: ["head", "body"],
    parts2: STYLE_PARTS,
    tip: "头部 10 项 + 身体 5 项取自图2，服装仍穿图1的，画法一并切换",
  },
  outfitPose: {
    label: "换装+姿态",
    all: 1,
    groups2: ["outfit", "body"],
    parts2: STYLE_PARTS,
    tip: "服装 9 项 + 身体 5 项取自图2，脸与发型留在图1，画法一并切换",
  },
  outfitScene: {
    label: "换装+换景",
    all: 1,
    groups2: ["outfit"],
    parts2: ["background", "props", ...STYLE_PARTS],
    tip: "服装、背景、道具取图2，头部与体型留在图1，画法一并切换",
  },
  threeSet: {
    label: "换装+换头+姿态",
    all: 1,
    groups2: ["head", "outfit", "body"],
    parts2: STYLE_PARTS,
    tip: "除背景与道具外全部取自图2，等于在同一个场景里换个人",
  },
  keepFace: {
    label: "保留头部",
    all: 2,
    groups1: ["head"],
    tip: "头部 10 项留在图1，服装、姿态、背景、道具、画法全取图2",
  },

  /* 整体 */
  all1: { label: "全取图1", all: 1, tip: "30 项全部沿用图1，等于不做迁移" },
  all2: { label: "全取图2", all: 2, tip: "30 项全部取自图2，等于整套换成另一个人" },
  invert: { label: "反选", invert: true, tip: "把当前每一项的图1 / 图2 互换" },
};

export const PRESET_ROWS: readonly PresetRow[] = [
  {
    tag: "单项",
    names: [
      "style",
      "outfit",
      "head",
      "face",
      "hair",
      "pose",
      "bodyType",
      "hand",
      "scene",
      "palette",
    ],
  },
  {
    tag: "组合",
    names: ["outfitHead", "headPose", "outfitPose", "outfitScene", "threeSet", "keepFace"],
  },
  { tag: "整体", names: ["all1", "all2", "invert"] },
];

const presetMapCache = new Map<string, Record<string, Source>>();

/** 方案对应的 30 项取值；反选方案无静态映射，返回 null */
export function presetMap(name: string): Record<string, Source> | null {
  const preset = PRESETS[name];
  if (!preset || preset.invert) return null;
  const cached = presetMapCache.get(name);
  if (cached) return cached;

  const groups2 = preset.groups2 ?? [];
  const groups1 = preset.groups1 ?? [];
  const parts2 = preset.parts2 ?? [];
  const parts1 = preset.parts1 ?? [];
  const map: Record<string, Source> = {};

  for (const group of ROLE_GROUPS) {
    const groupValue: Source = groups2.includes(group.id)
      ? 2
      : groups1.includes(group.id)
        ? 1
        : preset.all === 2
          ? 2
          : 1;
    for (const part of group.parts) {
      let value: Source = groupValue;
      if (parts2.includes(part.id)) value = 2;
      if (parts1.includes(part.id)) value = 1;
      map[part.id] = value;
    }
  }

  presetMapCache.set(name, map);
  return map;
}

export function presetCount(name: string): string {
  const map = presetMap(name);
  if (!map) return "";
  const c1 = ALL_ROLE_PARTS.reduce((sum, part) => sum + (map[part.id] === 2 ? 0 : 1), 0);
  return `图1 ${c1} · 图2 ${ALL_ROLE_PARTS.length - c1}`;
}

/** 逐项比对 30 个值，反查当前生效的方案 */
export function matchingPreset(choices: Record<string, Source>): string | null {
  for (const row of PRESET_ROWS) {
    for (const name of row.names) {
      const map = presetMap(name);
      if (!map) continue;
      const same = ALL_ROLE_PARTS.every(
        (part) => (choices[part.id] === 2 ? 2 : 1) === map[part.id],
      );
      if (same) return name;
    }
  }
  return null;
}
