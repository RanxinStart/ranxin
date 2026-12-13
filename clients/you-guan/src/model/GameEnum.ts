export type Tag = string;

export type GameTypeKey =
  | "RPG"
  | "ACT"
  | "ACT2D"
  | "FPP"
  | "TPP"
  | "VIEW3D"
  | "SIM"
  | "GAL"
  | "STR"
  | "NONE";

export const GAME_TYPE_MAP = new Map<GameTypeKey, string>([
  ["RPG", "平面RPG"],
  ["ACT", "横版ACT"],
  ["ACT2D", "平面ACT"],
  ["FPP", "第一人称"],
  ["TPP", "第三人称"],
  ["VIEW3D", "3D视角"],
  ["SIM", "交互模拟"],
  ["GAL", "视觉小说"],
  ["STR", "策略经营"],
  ["NONE", "暂定"],
]);

export type VoiceKey = "NONE" | "SE" | "ONOMATOPOETIC" | "FULL";

export const VOICE_MAP = new Map<VoiceKey, string>([
  ["NONE", "无"],
  ["SE", "音效"],
  ["ONOMATOPOETIC", "拟声"],
  ["FULL", "全台词"],
]);
