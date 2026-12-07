/** 部位取图来源：1 = 图1（中性），2 = 图2（强调） */
export type Source = 1 | 2;

export interface RolePart {
  readonly id: string;
  readonly name: string;
  readonly def: Source;
  readonly ph: string;
}

export interface RoleGroup {
  readonly id: string;
  readonly name: string;
  readonly hint: string;
  readonly parts: readonly RolePart[];
}

export interface RoleComposerState {
  choices: Record<string, Source>;
  notes: Record<string, string>;
  extra: string;
  template: string;
}

export interface PresetDef {
  readonly label: string;
  readonly tip: string;
  readonly all?: Source;
  readonly groups1?: readonly string[];
  readonly groups2?: readonly string[];
  readonly parts1?: readonly string[];
  readonly parts2?: readonly string[];
  readonly invert?: boolean;
}

export interface PresetRow {
  readonly tag: string;
  readonly names: readonly string[];
}

export interface SceneValueDef {
  id: string;
  name: string;
  desc?: string;
}

export interface SceneCategoryDef {
  id: string;
  name: string;
  /** 创建顺序，决定提示词里的行序 */
  order: number;
  values: SceneValueDef[];
}

/** 旧版兼容：categoryId -> valueId，同一分类只保留一个值 */
export type SceneSlots = Record<string, string>;

/** 桌面节点图里的一个具体值实例；同一分类允许多个实例 */
export interface SceneNodeInstance {
  id: string;
  categoryId: string;
  valueId: string;
}

export interface SceneComposerState {
  categories: SceneCategoryDef[];
  slots: SceneSlots;
  instances: SceneNodeInstance[];
}

export interface ValueDragPayload {
  categoryId: string;
  valueId: string;
}

export interface SlotDragPayload {
  categoryId: string;
}

/** 场景构建各窗口共享的操作集合，由 useSceneComposer 提供 */
export interface SceneActions {
  addValue: (categoryId: string, name: string) => void;
  renameValue: (categoryId: string, valueId: string, name: string) => void;
  setValueDesc: (categoryId: string, valueId: string, content: string) => void;
  removeValue: (categoryId: string, valueId: string) => Promise<void>;
  placeValue: (categoryId: string, valueId: string) => void;
  clearSlot: (categoryId: string) => void;
  startValueDrag: (event: DragEvent, payload: ValueDragPayload) => void;
  startSlotDrag: (event: DragEvent, payload: SlotDragPayload) => void;
}

export const GRAPH_NODE_WIDTH = 300;
export const GRAPH_NODE_HEIGHT = 230;
export const GRAPH_PORT_OFFSET_Y = 58;

export interface SceneGraphPosition {
  x: number;
  y: number;
}

export interface SceneGraphLink {
  from: string;
  to: string;
}

/** 效果器类型：对节点链中已拼接的文本做变换 */
export type SceneEffectKind =
  | "no-wrap"
  | "dedupe-lines"
  | "merge-spaces"
  | "yaml-array-to-json"
  | "remove-spaces";

/** 节点图里的一个效果器实例，与值节点共用连线与拓扑顺序 */
export interface SceneEffectInstance {
  id: string;
  kind: SceneEffectKind;
}

export interface SceneGraphState {
  positions: Record<string, SceneGraphPosition>;
  links: SceneGraphLink[];
  effects: SceneEffectInstance[];
}

export const SCENE_EFFECTS: Record<
  SceneEffectKind,
  { name: string; description: string; color: string }
> = {
  "no-wrap": {
    name: "场景文字不换行",
    description: "把每个分类值内部的换行改为空格，分类之间仍分行",
    color: "#8b5cf6",
  },
  "dedupe-lines": {
    name: "去除重复行",
    description: "逐行去重并删除空行，保留首次出现顺序",
    color: "#0ea5e9",
  },
  "merge-spaces": {
    name: "合并相邻空格",
    description: "把连续的空格合并为一个，保留换行与分类分隔",
    color: "#14b8a6",
  },
  "yaml-array-to-json": {
    name: "YAML 数组转 JSON 数组",
    description: "把值内连续的 - 列表项合并为 [a,b,c]，其余行保持不变",
    color: "#f59e0b",
  },
  "remove-spaces": {
    name: "去除空格",
    description: "删除值内所有空格与制表符，保留换行",
    color: "#ef4444",
  },
};

export interface SceneTemplate {
  id: string;
  name: string;
  savedAt: string;
  state: SceneComposerState;
  graph: SceneGraphState;
}

export interface ComposerWorkspacePayload {
  role: RoleComposerState;
  scene: SceneComposerState;
  graph: SceneGraphState;
  templates: SceneTemplate[];
}

export type GraphNodeView = {
  id: string;
  pos: { x: number; y: number };
} & (
  | {
      kind: "value";
      categoryName: string;
      valueName: string;
      content: string;
    }
  | {
      kind: "effect";
      effectKind: SceneEffectKind;
      effectName: string;
      effectDescription: string;
      color: string;
    }
);

export interface GraphLinkView {
  from: string;
  to: string;
  d: string;
}

export type HighlightSegmentType = "plain" | "head" | "src1" | "src2" | "list";

export interface HighlightSegment {
  type: HighlightSegmentType;
  text: string;
}
