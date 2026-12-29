import { House } from "@lucide/vue";
import {
  isPreferenceValue,
  rememberWindowBox,
  savedWindowBox,
  type WindowGeometry,
  windowGeometryKey,
} from "@shared/preferences";
import { useDebounceFn, useEventListener, useStorage, useWindowSize } from "@vueuse/core";
import { computed, onMounted, onScopeDispose, provide, ref, watch } from "vue";
import { type RouteLocationRaw, useRoute, useRouter } from "vue-router";
import { errorMessage, fetchMap, fetchProjects } from "@/api";
import { desktopApps, findWindowApp, studioProjectId } from "@/components/desktop/desktopApps";
import { usePreference } from "@/lib/desktopPreferences";
import { forgetMediaWindow } from "@/lib/mediaViewer";
import { canonicalProjectPath } from "@/lib/projectNavigation";
import { forgetTextWindow } from "@/lib/textViewer";
import { forgetPreview, previewByPath } from "@/lib/webTargets";
import { createWindowDispatcher } from "@/lib/windowCommands";
import {
  type Box,
  defaultWindowBox,
  desktopWindows,
  layoutMode,
  normalWindowBox,
  readWindowBox,
  recoverWindowLayout,
  snapWindowPatch,
  WORKSPACE_STATUS_HEIGHT,
} from "@/lib/windowLayout";
import type { ProjectMap } from "@/types/map";
import { provideStudioTitles } from "./useStudioTitles";
import { provideWindowCommands } from "./useWindowCommands";
import { trackLaunchers } from "./windowMotion";

export const apps = [{ path: "/", label: "个人桌面", icon: House }, ...desktopApps];
export type Mode = "free" | "full" | "left" | "right";
export interface Frame {
  id: string;
  path: string;
  mode: Mode;
  beforeMaximize?: Exclude<Mode, "full">;
  beforeSnap?: Box;
  x: number;
  y: number;
  w: number;
  h: number;
  minimized: boolean;
}
const scoped = new Set([
  "/baselines",
  "/services",
  "/git",
  "/map",
  "/health",
  "/jobs",
  "/overview",
]);
export const validDir = (dir: unknown) =>
  typeof dir === "string" && /^[\w-]+(?:\/[\w-]+)*$/.test(dir) ? dir : "";
const safePath = (path: string) => {
  const url = new URL(canonicalProjectPath(path), "http://127.0.0.1");
  // Only workspace identities are persisted. Discard arbitrary editor values and tokens.
  const safe = new URLSearchParams();
  for (const key of [
    "project",
    "service",
    "manual",
    "version",
    "snapshot",
    "node",
    "layer",
    "view",
    "task",
    "base",
    "head",
    "area",
    "filter",
  ]) {
    const value = url.searchParams.get(key);
    if (value && /^[\w./-]{1,160}$/.test(value)) safe.set(key, value);
  }
  return (
    url.pathname +
    (safe.size ? "?" + safe.toString() : "") +
    (/^#[\w-]+$/.test(url.hash) ? url.hash : "")
  );
};
function recover(input: string, geometry: WindowGeometry, screen: { w: number; h: number }) {
  const clean: Frame[] = [];
  try {
    for (const item of JSON.parse(input)) {
      if (
        !item ||
        typeof item.path !== "string" ||
        !/^\/[\w/-]+(?:[?#].*)?$/.test(item.path) ||
        item.path.length > 1024
      )
        continue;
      const path = canonicalProjectPath(item.path);
      const app = findWindowApp(path);
      if (!app) continue;
      const duplicate = clean.findIndex((t) => t.id === app.path);
      if (duplicate >= 0 && app.path !== "/overview") continue;
      const persisted = readWindowBox(item);
      if (!persisted) continue;
      if (duplicate >= 0) clean.splice(duplicate, 1);
      const mode = layoutMode(item.mode);
      const original = savedWindowBox(geometry, app.path) ?? persisted;
      clean.push({
        id: app.path,
        path: safePath(path),
        mode,
        ...recoverWindowLayout(
          mode,
          item.beforeMaximize,
          item.beforeSnap,
          persisted,
          original,
          screen,
        ),
        beforeMaximize:
          item.mode === "full" && item.beforeMaximize !== "full"
            ? item.beforeMaximize === "left" || item.beforeMaximize === "right"
              ? item.beforeMaximize
              : "free"
            : undefined,

        minimized: !!item.minimized,
      });
    }
  } catch {
    return [];
  }
  return clean;
}
export function useWorkspace() {
  const router = useRouter(),
    route = useRoute();
  const { width, height } = useWindowSize();
  const phone = computed(() => width.value < 820);
  const focus = ref(false);
  const map = ref<ProjectMap>(),
    error = ref("");
  const geometry = usePreference<WindowGeometry>(
    windowGeometryKey,
    {},
    {
      flush: "sync",
      serializer: {
        read: (value) => (isPreferenceValue(windowGeometryKey, value) ? JSON.parse(value) : {}),
        write: (value) => JSON.stringify(value),
      },
    },
  );
  const screen = computed(() => ({
    w: width.value,
    h: Math.max(
      200,
      height.value - (phone.value ? 64 : 76) - (focus.value ? 0 : WORKSPACE_STATUS_HEIGHT),
    ),
  }));
  const frames = useStorage<Frame[]>("ranxin:v5:windows:1", [], undefined, {
    serializer: {
      read: (input) => recover(input, geometry.value, screen.value),
      write: (arr) =>
        JSON.stringify(
          arr
            .filter((item) => !previewByPath(item.id))
            .map((item) => ({ ...item, path: safePath(item.path) })),
        ),
    },
    listenToStorageChanges: false,
  });
  // 只记住自由窗口的实际几何；未编辑的贴齐使用独立撤销点。
  const pending = new Map<string, Frame>();
  const saveGeometry = useDebounceFn(() => {
    const next = { ...geometry.value };
    for (const frame of pending.values()) rememberWindowBox(next, frame);
    pending.clear();
    geometry.value = next;
  }, 200);
  useEventListener(window, ["pointerup", "pointercancel", "blur", "pagehide"], saveGeometry.flush);
  onScopeDispose(saveGeometry.flush);
  function changeWindow(frame: Frame, patch: Partial<Frame>) {
    Object.assign(frame, patch);
    if (phone.value || focus.value || frame.mode !== "free") return;
    if (patch.x == null && patch.y == null && patch.w == null && patch.h == null) return;
    pending.set(frame.id, { ...frame });
    void saveGeometry();
  }
  trackLaunchers();
  const closing = ref(new Set<string>());
  const desktopProject = ref("");
  const hiddenByDesktop = ref<string[]>([]);
  // 帧的层叠顺序同时记录最近使用；最小化不改使用顺序。
  const recent = computed(() => frames.value.map((w) => w.id).reverse());
  const active = computed(() => frames.value.filter((w) => !w.minimized).at(-1));
  const nodes = computed(
    () => map.value?.nodes.filter((n) => n.state !== "archived" && validDir(n.dir)) ?? [],
  );
  const activeProject = computed(() =>
    active.value ? validDir(router.resolve(active.value.path).query.project) : desktopProject.value,
  );

  const studioTitles = provideStudioTitles();
  const titleController = new AbortController();
  onScopeDispose(() => titleController.abort());
  // 恢复时最小化的创作窗不挂载详情页，先读取已登记项目名称。
  onMounted(async () => {
    const missing = new Set(
      frames.value
        .map((frame) => studioProjectId(frame.path))
        .filter((id): id is string => Boolean(id && !studioTitles.get(id))),
    );
    if (!missing.size) return;
    try {
      for (const project of await fetchProjects(titleController.signal)) {
        if (missing.has(project.id) && !studioTitles.get(project.id))
          studioTitles.remember(project.id, project.title);
      }
    } catch {
      // 列表暂不可用时仍能切换；详情页正常加载后会补齐名称。
    }
  });
  function windowApp(path: string) {
    const id = studioProjectId(path);
    return findWindowApp(path, id ? studioTitles.get(id) : undefined);
  }
  const tabs = computed(() =>
    frames.value.flatMap((w) => {
      const app = windowApp(w.path);
      return app
        ? [
            {
              id: w.id,
              label: app.label,
              path: w.path,
              icon: app.icon,
              minimized: w.minimized,
              active: w.id === active.value?.id,
            },
          ]
        : [];
    }),
  );
  const last = computed(() => tabs.value.at(-1));
  const projectTitle = (path: string) => {
    const dir = validDir(router.resolve(path).query.project);
    return nodes.value.find((n) => n.dir === dir)?.name || dir;
  };
  function link(path: string, dir = activeProject.value) {
    return scoped.has(path) && dir
      ? router.resolve({ path, query: { project: dir } }).fullPath
      : path;
  }
  function sync(path: string, replace = false) {
    if (route.fullPath !== path) void (replace ? router.replace(path) : router.push(path));
  }
  function raise(id: string) {
    const index = frames.value.findIndex((w) => w.id === id);
    if (index < 0) return;
    const item = frames.value[index];
    if (!item) return;
    closing.value.delete(id);
    hiddenByDesktop.value = [];
    item.minimized = false;
    if (index !== frames.value.length - 1) {
      frames.value.splice(index, 1);
      frames.value.push(item);
    }
  }
  function activate(id: string) {
    if (active.value?.id === id && !closing.value.has(id)) return;
    raise(id);
    sync(active.value?.path ?? "/", true);
  }
  function navigate(path: string) {
    if (path === "/") {
      hideDesktop();
      return;
    }
    const app = findWindowApp(path);
    if (!app) return;
    hiddenByDesktop.value = [];
    const item = frames.value.find((w) => w.id === app.path);
    if (item) {
      item.path = path;
      raise(item.id);
    } else {
      const box = defaultWindowBox(screen.value, frames.value.length);
      frames.value.push({
        id: app.path,
        path,
        mode: "free",
        minimized: false,
        ...box,
        ...savedWindowBox(geometry.value, app.path),
      });
    }
  }
  function open(target: RouteLocationRaw) {
    const path = router.resolve(target).fullPath;
    if (path === route.fullPath) navigate(path);
    else sync(path);
  }
  function dismissStudio() {
    if (route.name === "workbench") sync(active.value?.path ?? "/", true);
  }
  function leave() {
    if (!active.value) focus.value = false;
    sync(active.value?.path ?? "/", true);
  }
  function close(id: string) {
    const item = frames.value.find((w) => w.id === id || w.path === id);
    if (!item || closing.value.has(item.id)) return;
    if (item.minimized || ((phone.value || focus.value) && active.value?.id !== item.id)) {
      finishClose(item.id);
      return;
    }
    closing.value.add(item.id);
  }
  function finishClose(id: string) {
    closing.value.delete(id);
    const item = frames.value.find((w) => w.id === id || w.path === id);
    if (!item) return;
    saveGeometry.flush();
    if (!phone.value && !focus.value && !savedWindowBox(geometry.value, item.id)) {
      const next = { ...geometry.value };
      rememberWindowBox(next, { ...item, ...normalWindowBox(item) });
      geometry.value = next;
    }
    frames.value = frames.value.filter((w) => w !== item);
    forgetMediaWindow(id);
    forgetTextWindow(id);
    forgetPreview(id);
    leave();
  }
  function minimize(id: string) {
    const item = frames.value.find((w) => w.id === id);
    if (item) item.minimized = true;
    leave();
  }
  function hideDesktop() {
    focus.value = false;
    for (const w of frames.value) w.minimized = true;
    sync("/", true);
  }
  function toggleDesktop() {
    if (active.value) {
      hiddenByDesktop.value = desktopWindows(frames.value, closing.value);
      hideDesktop();
      return;
    }
    const restore = new Set(hiddenByDesktop.value);
    hiddenByDesktop.value = [];
    for (const w of frames.value) if (restore.has(w.id)) w.minimized = false;
    sync(frames.value.filter((w) => !w.minimized).at(-1)?.path ?? "/", true);
  }
  function tile() {
    const list = frames.value.filter((w) => !w.minimized);
    if (list.length < 2) return;
    focus.value = false;
    for (const other of list.slice(0, -2)) other.minimized = true;
    const [a, b] = list.slice(-2);
    if (a && b) {
      changeWindow(a, snapWindowPatch(a, "left", screen.value, false));
      changeWindow(b, snapWindowPatch(b, "right", screen.value, false));
    }
  }
  function update(id: string, path: string) {
    const item = frames.value.find((w) => w.id === id);
    if (!item || item.path === path) return;
    item.path = path;
    if (active.value?.id === id && route.name !== "workbench") sync(path);
  }
  function pickDesktop(dir: string) {
    desktopProject.value = validDir(dir);
  }
  function pick(dir: string) {
    pickDesktop(dir);
    if (active.value && scoped.has(active.value.id)) {
      open(link(active.value.id, desktopProject.value));
    }
  }
  async function refresh() {
    try {
      map.value = await fetchMap();
      error.value = "";
    } catch (e) {
      error.value = errorMessage(e);
    }
  }
  // 从文件夹再次点击已打开的项目，恢复原窗口里的版本/快照；显式深链仍优先。
  onScopeDispose(
    router.beforeEach((to, from) => {
      if (from.name !== "workbench" || to.name !== "project" || to.fullPath !== to.path) return;
      const existing = frames.value.find((item) => item.id === to.path);
      if (existing && existing.path !== to.fullPath) return existing.path;
    }),
  );
  // 从桌面启动仅在任务栏保留窗口，不主动打开其内容。
  watch(
    () => route.fullPath,
    () => {
      if (route.path === "/") {
        focus.value = false;
        for (const w of frames.value) w.minimized = true;
      } else navigate(route.fullPath);
    },
    { immediate: true },
  );
  onMounted(refresh);
  provide("v5RefreshMap", refresh);
  provide("v5Map", map);
  provide("v5MapError", error);
  provide("v5Project", desktopProject);
  provide("v5LastTab", last);
  const requestWindow = createWindowDispatcher({
    state(id) {
      const frame = frames.value.find((item) => item.id === id);
      return frame ? { active: active.value?.id === id, minimized: frame.minimized } : undefined;
    },
    open,
    link,
    activate,
    minimize,
    close,
    toggleDesktop,
    tile,
  });
  provideWindowCommands(requestWindow);
  return {
    frames,
    tabs,
    requestWindow,
    windowApp,
    recent,
    active,
    closing,
    finishClose,
    changeWindow,
    phone,
    focus,
    screen,
    nodes,
    map,
    error,
    link,
    projectTitle,
    dismissStudio,
    activeProject,
    desktopProject,
    pickDesktop,
    pick,
    update,
    canScope: computed(() => !active.value || scoped.has(active.value.id)),
  };
}
