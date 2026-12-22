import { nextTick, type Ref, ref, watch } from "vue";
import { getAuthToken, requestWriteLogin, sessionVersion } from "../../../auth/useAuth";
import { apiClient } from "../../../composables/useApi";
import { useToast } from "../../../composables/useToast";
import { ALL_ROLE_PARTS, DEFAULT_TEMPLATE } from "../data/roleParts";
import type {
  ComposerWorkspacePayload,
  RoleComposerState,
  SceneCategoryDef,
  SceneComposerState,
  SceneEffectKind,
  SceneGraphState,
  SceneTemplate,
  Source,
} from "../types";

export const WORKSPACE_API = "/prompt-composer/workspace";

function defaultRoleState(): RoleComposerState {
  const choices: Record<string, Source> = {};
  for (const part of ALL_ROLE_PARTS) choices[part.id] = part.def;
  return { choices, notes: {}, extra: "", template: DEFAULT_TEMPLATE };
}

function emptyScene(): SceneComposerState {
  return { categories: [], slots: {}, instances: [] };
}

function emptyGraph(): SceneGraphState {
  return { positions: {}, links: [], effects: [] };
}

function normalizeRole(raw: unknown): RoleComposerState {
  const fallback = defaultRoleState();
  if (!raw || typeof raw !== "object") return fallback;
  const value = raw as Partial<RoleComposerState>;
  const choices = { ...fallback.choices };
  if (value.choices && typeof value.choices === "object") {
    for (const [id, src] of Object.entries(value.choices)) {
      if (src === 1 || src === 2) choices[id] = src;
    }
  }
  const notes: Record<string, string> = {};
  if (value.notes && typeof value.notes === "object") {
    for (const [id, note] of Object.entries(value.notes)) {
      if (typeof note === "string") notes[id] = note;
    }
  }
  return {
    choices,
    notes,
    extra: typeof value.extra === "string" ? value.extra : "",
    template:
      typeof value.template === "string" && value.template ? value.template : DEFAULT_TEMPLATE,
  };
}

function normalizeScene(raw: unknown): SceneComposerState {
  if (!raw || typeof raw !== "object") return emptyScene();
  const value = raw as Partial<SceneComposerState>;
  const categories: SceneCategoryDef[] = [];
  if (Array.isArray(value.categories)) {
    for (const item of value.categories) {
      if (!item || typeof item.id !== "string") continue;
      categories.push({
        id: item.id,
        name: typeof item.name === "string" ? item.name : "未命名分类",
        order: typeof item.order === "number" ? item.order : categories.length,
        values: Array.isArray(item.values)
          ? item.values
              .filter(
                (entry): entry is NonNullable<typeof entry> =>
                  !!entry && typeof entry.id === "string",
              )
              .map((entry) => ({
                id: entry.id,
                name: typeof entry.name === "string" ? entry.name : "未命名标题",
                desc: typeof entry.desc === "string" ? entry.desc : "",
              }))
          : [],
      });
    }
  }
  const instances = Array.isArray(value.instances)
    ? value.instances.filter(
        (item): item is NonNullable<typeof item> =>
          !!item &&
          typeof item.id === "string" &&
          typeof item.categoryId === "string" &&
          typeof item.valueId === "string",
      )
    : [];
  const slots: Record<string, string> = {};
  for (const instance of instances) slots[instance.categoryId] = instance.valueId;
  return { categories, slots, instances };
}

function normalizeGraph(raw: unknown): SceneGraphState {
  if (!raw || typeof raw !== "object") return emptyGraph();
  const value = raw as Partial<SceneGraphState>;
  const positions: SceneGraphState["positions"] = {};
  if (value.positions && typeof value.positions === "object") {
    for (const [id, pos] of Object.entries(value.positions)) {
      if (pos && typeof pos.x === "number" && typeof pos.y === "number")
        positions[id] = { x: pos.x, y: pos.y };
    }
  }
  const links = Array.isArray(value.links)
    ? value.links.filter(
        (link): link is NonNullable<typeof link> =>
          !!link && typeof link.from === "string" && typeof link.to === "string",
      )
    : [];
  // 效果器类型由前端解释，存储层只保存字符串；这里不从服务端数据里过滤未知 kind，
  // 以免旧前端丢掉新版新增的效果器节点。
  const effects = Array.isArray(value.effects)
    ? value.effects.filter(
        (item): item is NonNullable<typeof item> =>
          !!item && typeof item.id === "string" && typeof item.kind === "string",
      )
    : [];
  return {
    positions,
    links,
    effects: effects.map((item) => ({ id: item.id, kind: item.kind as SceneEffectKind })),
  };
}

function normalizeTemplates(raw: unknown): SceneTemplate[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): SceneTemplate[] => {
    if (!item || typeof item !== "object") return [];
    const value = item as Partial<SceneTemplate>;
    if (typeof value.id !== "string" || typeof value.name !== "string") return [];
    return [
      {
        id: value.id,
        name: value.name,
        savedAt: typeof value.savedAt === "string" ? value.savedAt : new Date().toISOString(),
        state: normalizeScene(value.state),
        graph: normalizeGraph(value.graph),
      },
    ];
  });
}

/** 模块级单例：桌面多个窗口共享同一份工作区，避免各自维护 localStorage */
const roleState = ref<RoleComposerState>(defaultRoleState());
const sceneState = ref<SceneComposerState>(emptyScene());
const graphState = ref<SceneGraphState>(emptyGraph());
const templateState = ref<SceneTemplate[]>([]);
const loading = ref(false);
const saving = ref(false);
const error = ref("");

let loadPromise: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pending = false;
let hydrating = false;
let ready = false;
let lastSaved = "";
export const manualSaveNeeded = ref(false);

export function useComposerWorkspaceStore() {
  return { roleState, sceneState, graphState, templateState, loading, saving, error };
}

export function ensureWorkspaceLoaded(): Promise<void> {
  if (!loadPromise) loadPromise = loadWorkspace();
  return loadPromise;
}

export async function loadWorkspace(): Promise<void> {
  const toast = useToast();
  loading.value = true;
  error.value = "";
  ready = false;
  hydrating = true;
  try {
    const payload = (await apiClient.get(WORKSPACE_API)) as ComposerWorkspacePayload;
    roleState.value = normalizeRole(payload.role);
    sceneState.value = normalizeScene(payload.scene);
    graphState.value = normalizeGraph(payload.graph);
    templateState.value = normalizeTemplates(payload.templates);
    // 等派生 watch 完成后记录实读快照；挂载、读取失败均不触发保存。
    await nextTick();
    lastSaved = JSON.stringify(snapshot());
    manualSaveNeeded.value = false;
    ready = true;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "读取构建台数据失败";
    toast.error("读取构建台数据失败，请刷新重试");
  } finally {
    hydrating = false;
    loading.value = false;
  }
}

function snapshot(): ComposerWorkspacePayload {
  return JSON.parse(
    JSON.stringify({
      role: roleState.value,
      scene: sceneState.value,
      graph: graphState.value,
      templates: templateState.value,
    }),
  ) as ComposerWorkspacePayload;
}

export async function saveWorkspaceExplicitly(): Promise<void> {
  if (!getAuthToken()) {
    requestWriteLogin();
    return;
  }
  await saveWorkspace(true);
}

async function saveWorkspace(explicit = false): Promise<void> {
  if (!ready || hydrating) return;
  if (!getAuthToken() || (manualSaveNeeded.value && !explicit)) return;
  if (saving.value) {
    pending = true;
    return;
  }
  const payload = snapshot();
  const serialized = JSON.stringify(payload);
  if (serialized === lastSaved) {
    manualSaveNeeded.value = false;
    return;
  }
  const session = sessionVersion.value;
  saving.value = true;
  error.value = "";
  try {
    await apiClient.put(WORKSPACE_API, payload, {
      toolsBackgroundWrite: !explicit,
      toolsSessionVersion: session,
    });
    lastSaved = serialized;
    if (session === sessionVersion.value) manualSaveNeeded.value = false;
  } catch (cause) {
    manualSaveNeeded.value = true;
    error.value = cause instanceof Error ? cause.message : "保存构建台数据失败";
    if (getAuthToken()) useToast().error(error.value);
  } finally {
    saving.value = false;
    const changedWhileSaving = pending || JSON.stringify(snapshot()) !== lastSaved;
    if (changedWhileSaving && session === sessionVersion.value && !manualSaveNeeded.value)
      scheduleSave();
    pending = false;
  }
}

function scheduleSave(): void {
  if (hydrating || !ready) return;
  if (saveTimer) clearTimeout(saveTimer);
  if (!getAuthToken()) {
    manualSaveNeeded.value = true;
    return;
  }
  if (manualSaveNeeded.value) return;
  if (saving.value) {
    pending = true;
    return;
  }
  const session = sessionVersion.value;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (session === sessionVersion.value) void saveWorkspace();
  }, 400);
}

watch(
  sessionVersion,
  () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    pending = false;
    if (ready && JSON.stringify(snapshot()) !== lastSaved) manualSaveNeeded.value = true;
  },
  { flush: "sync" },
);
watch([roleState, sceneState, graphState, templateState], scheduleSave, {
  deep: true,
  flush: "sync",
});

export function useSharedRoleState(): Ref<RoleComposerState> {
  void ensureWorkspaceLoaded();
  return roleState;
}

export function useSharedSceneState(): Ref<SceneComposerState> {
  void ensureWorkspaceLoaded();
  return sceneState;
}

export function useSharedGraphState(): Ref<SceneGraphState> {
  void ensureWorkspaceLoaded();
  return graphState;
}

export function useSharedTemplateState(): Ref<SceneTemplate[]> {
  void ensureWorkspaceLoaded();
  return templateState;
}
