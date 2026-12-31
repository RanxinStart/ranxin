// 仅同步明确的界面偏好，格式与 VueUse 的 Web Storage 序列化保持一致。
const appPaths = new Set([
  "/overview",
  "/services",
  "/baselines",
  "/git",
  "/jobs",
  "/studio",
  "/rules",
  "/registry",
  "/map",
  "/health",
  "/browser",
  "/images",
  "/yande",
  "/video",
  "/text",
  "/settings",
  "/local-models",
  "/resource-monitor",
  "/skill-library",
  "/automation",
  "/component-lab",
  "/reference-cases",
]);

function pins(value: string): boolean {
  try {
    const paths: unknown = JSON.parse(value);
    return Array.isArray(paths) && paths.length <= appPaths.size &&
      paths.every((path) => appPaths.has(path)) && new Set(paths).size === paths.length &&
      JSON.stringify(paths) === value;
  } catch {
    return false;
  }
}

export const windowGeometryKey = "ranxin:v5:window-geometry:1";
export type WindowGeometry = Record<string, [x: number, y: number, w: number, h: number]>;
const projectLimit = 64;
const isProject = (key: string) => /^p:[a-f0-9]{8}$/.test(key);

function geometryId(id: string) {
  if (id === "/registry") return "/overview";
  if (appPaths.has(id) && id !== "/studio") return id;
  if (/^\/html\/[a-f0-9]{32}$/.test(id)) return "/html";
  if (!/^\/projects\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && !/^\/services\/manage\/[a-z0-9-]{1,64}$/.test(id)) return;
  // 二级应用只保留稳定的布局标识，不把项目路径、资源地址或会话写到用户设置。
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return "p:" + (hash >>> 0).toString(16).padStart(8, "0");
}

function validBox(box: unknown): box is WindowGeometry[string] {
  return Array.isArray(box) && box.length === 4 &&
    box.every((n) => Number.isInteger(n) && Math.abs(n) <= 65535) &&
    box[1] >= 0 && box[2] > 0 && box[3] > 0;
}

function geometry(value: string): boolean {
  try {
    const data: unknown = JSON.parse(value);
    if (!data || typeof data !== "object" || Array.isArray(data)) return false;
    return Object.keys(data).filter(isProject).length <= projectLimit &&
      Object.entries(data).every(([key, box]) =>
        (isProject(key) || key === "/html" || (appPaths.has(key) && key !== "/studio")) &&
        validBox(box)) && JSON.stringify(data) === value;
  } catch {
    return false;
  }
}

export function savedWindowBox(saved: WindowGeometry, id: string) {
  const key = geometryId(id);
  const box = key && (saved[key] ?? (key === "/overview" ? saved["/registry"] : undefined));
  if (!box) return;
  const [x, y, w, h] = box;
  return { x, y, w, h };
}

export function rememberWindowBox(
  saved: WindowGeometry,
  { id, x, y, w, h }: { id: string; x: number; y: number; w: number; h: number },
) {
  const key = geometryId(id);
  const box = [x, Math.max(0, y), w, h].map(Math.round);
  if (!key || !validBox(box)) return;
  if (key === "/overview") delete saved["/registry"];
  delete saved[key];
  saved[key] = box;
  const projects = Object.keys(saved).filter(isProject);
  const oldest = projects[0];
  if (oldest && projects.length > projectLimit) delete saved[oldest];
}

const oneOf = (...allowed: string[]) => (value: string) => allowed.includes(value);
const flag = oneOf("true", "false");
export const desktopPortraitIds = ["silver", "reader"] as const;
export type DesktopPortraitId = (typeof desktopPortraitIds)[number];
export const workfeedScriptsKey = "ranxin:v5:workfeed:scripts:1";
function scriptShortcuts(value: string) {
  if (value === "default") return true;
  try {
    const ids: unknown = JSON.parse(value);
    return Array.isArray(ids) && ids.length <= 6 &&
      ids.every((id) => typeof id === "string" && /^s-[0-9a-f]{12}$/.test(id)) &&
      new Set(ids).size === ids.length && JSON.stringify(ids) === value;
  } catch {
    return false;
  }
}

function projectStars(value: string) {
  try {
    const paths: unknown = JSON.parse(value);
    return Array.isArray(paths) && paths.length <= 128 && new Set(paths).size === paths.length &&
      paths.every((path) => typeof path === "string" && path.length <= 160 &&
        !/^[\\/]|[:\\\x00-\x1f]/.test(path) &&
        (path === "." || path.split("/").every((part) => part && part !== ".." && part !== ".")));
  } catch { return false; }
}

function yandeSave(value: string) {
  try {
    const item: unknown = JSON.parse(value);
    if (!item || typeof item !== "object" || Array.isArray(item) || Object.keys(item).length !== 8) return false;
    const data = item as Record<string, unknown>;
    return typeof data.shortcut === "string" && ["Alt", "Control", "Shift"].includes(data.shortcut) &&
      typeof data.format === "string" && ["original", "webp", "jpeg", "png"].includes(data.format) &&
      typeof data.quality === "number" && data.quality >= 0 && data.quality <= 100 &&
      typeof data.keepSmaller === "boolean" &&
      (["pattern", "regex", "replacement", "flags"] as const).every((key) =>
        typeof data[key] === "string" && data[key].length <= (key === "flags" ? 16 : 512));
  } catch { return false; }
}

export const modelModeKey = "ranxin:local-models:mode:1";
export const localModelFolderKey = "ranxin:local-models:folder:1";

const validators = {
  [modelModeKey]: oneOf("background","balanced","full"),
  [localModelFolderKey]: (value: string) => value === "" || (
    !/[\x00-\x1f]/.test(value) &&
    /^(?:[a-z]:[\\/]|\/(?!\/))/i.test(value)
  ),
  "ranxin:stars": projectStars,
  "ranxin:yande:save:v1": yandeSave,
  [workfeedScriptsKey]: scriptShortcuts,
  [windowGeometryKey]: geometry,
  "ranxin:theme": oneOf("light", "dark", "auto"),
  "ranxin:v5:desktop:pins:1": pins,
  "ranxin:v5:dock:pins:1": pins,
  "ranxin:v5:desktop:position:1": oneOf("top", "center", "bottom"),
  "ranxin:v5:desktop:illustration": flag,
  "ranxin:v5:desktop:portrait:1": oneOf(...desktopPortraitIds),
  "ranxin:v5:git:split": flag,
  "ranxin:v5:git:tree": flag,
  "ranxin:v5:overview:grid": flag,
  "ranxin:v5:services:density": oneOf("36", "44", "56"),
  "ranxin:v5:studio:sort:1": oneOf("updatedAt", "createdAt"),
};

export type PreferenceKey = keyof typeof validators;
export type Preferences = Partial<Record<PreferenceKey, string>>;
export type PreferencePatch = Partial<Record<PreferenceKey, string | null>>;
export const preferenceKeys: readonly PreferenceKey[] = Object.keys(validators) as PreferenceKey[];

export function isPreferenceKey(key: string): key is PreferenceKey {
  return Object.hasOwn(validators, key);
}

export function isPreferenceValue(key: string, value: unknown): value is string {
  return (
    isPreferenceKey(key) &&
    typeof value === "string" &&
    value.length <= (key === windowGeometryKey || key === "ranxin:stars" ? 4096 : key === "ranxin:yande:save:v1" ? 2048 : 512) &&
    validators[key](value)
  );
}
