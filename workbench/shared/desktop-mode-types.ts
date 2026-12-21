export type DesktopMode = "built" | "live";

export type DesktopModeState = {
  running: DesktopMode;
  selected: DesktopMode;
};

export function isDesktopMode(value: unknown): value is DesktopMode {
  return value === "built" || value === "live";
}
