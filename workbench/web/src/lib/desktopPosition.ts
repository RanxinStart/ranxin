export const desktopPositions = [
  { value: "top", label: "居上" },
  { value: "center", label: "居中" },
  { value: "bottom", label: "居下" },
] as const;

export type DesktopPosition = (typeof desktopPositions)[number]["value"];

export function normalizeDesktopPosition(value: unknown): DesktopPosition {
  return value === "top" || value === "bottom" ? value : "center";
}
