// 游戏编辑器数据模型类型定义
// 所有数据交互的 TypeScript 类型都集中在此

// ─── 连接状态 ────────────────────────────────────────────────────────────────
export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

// ─── 玩家位置 ────────────────────────────────────────────────────────────────
export interface PlayerInfo {
  mapId: number
  x: number
  y: number
  direction: number
  through: boolean
  mapName?: string
}

// ─── 角色 ────────────────────────────────────────────────────────────────────
export interface ActorInfo {
  id: number
  name: string
  nickname: string
  className: string
  classId: number
  level: number
  exp: number
  hp: number
  mhp: number
  mp: number
  mmp: number
  tp: number
  mtp: number
  params: {
    mhp: number
    mmp: number
    atk: number
    def: number
    mat: number
    mdf: number
    agi: number
    luk: number
  }
  paramPlus?: {
    mhp: number
    mmp: number
    atk: number
    def: number
    mat: number
    mdf: number
    agi: number
    luk: number
  }
  profile: string
}

// ─── 物品 ────────────────────────────────────────────────────────────────────
export interface ItemInfo {
  id: number
  name: string
  description: string
  iconIndex: number
  price: number
  count: number
  kind: 'item' | 'weapon' | 'armor'
  itype?: number // 道具类型（消耗品/不能使用等）
}

// ─── 地图 ────────────────────────────────────────────────────────────────────
export interface MapInfo {
  id: number
  name: string
}

export interface MapGrid {
  id: number
  width: number
  height: number
  data: number[]
  events: { id: number; x: number; y: number; name: string }[]
}

export interface BlockedCell {
  x: number
  y: number
}

// ─── 变量 / 开关 ──────────────────────────────────────────────────────────────
export interface VariableInfo {
  id: number
  name: string
  value: number
}

export interface SwitchInfo {
  id: number
  name: string
  value: boolean
}

// ─── 计时器 ──────────────────────────────────────────────────────────────────
export interface TimerInfo {
  id: number
  seconds: number
  working: boolean
  visible: boolean
}

// ─── 系统信息 ────────────────────────────────────────────────────────────────
export interface SystemInfo {
  gameTitle: string
  version: 'MV' | 'MZ' | 'Unknown'
  volumes: { bgm: number; bgs: number; me: number; se: number }
  subtitlesEnabled: boolean
  saveslotCount: number
}

// ─── 技能 / 装备 / 状态 ───────────────────────────────────────────────────────
export interface SkillInfo {
  id: number
  name: string
  description: string
  iconIndex: number
  mpCost: number
  tpCost: number
}

export interface EquipSlot {
  slot: 'weapon' | 'shield' | 'head' | 'body' | 'accessory'
  itemId: number
  name: string
  iconIndex: number
}

export interface StateInfo {
  id: number
  name: string
  iconIndex: number
  priority: number
  turns: number
}

// ─── 数据库条目（全量） ──────────────────────────────────────────────────────
export interface DataItem {
  id: number
  name: string
  description: string
  iconIndex: number
  price: number
  itype: number
}

export interface DataWeapon {
  id: number
  name: string
  description: string
  iconIndex: number
  price: number
  params: {
    mhp: number
    mmp: number
    atk: number
    def: number
    mat: number
    mdf: number
    agi: number
    luk: number
  }
}

export interface DataArmor {
  id: number
  name: string
  description: string
  iconIndex: number
  price: number
  atype: number
  params: {
    mhp: number
    mmp: number
    atk: number
    def: number
    mat: number
    mdf: number
    agi: number
    luk: number
  }
}

export interface DataSkill {
  id: number
  name: string
  description: string
  iconIndex: number
  mpCost: number
  tpCost: number
  scope: number
}

// ─── 操作日志 ────────────────────────────────────────────────────────────────
export type LogLevel = 'INFO' | 'WARN' | 'ERROR'

export interface OperationLog {
  time: string
  level: LogLevel
  action: string
  target: string
  result: 'success' | 'fail' | string
}

// ─── 翻译 ────────────────────────────────────────────────────────────────────

/** 翻译文本导出/导入格式：扁平键值对 { "path": "原文", ... } */
export type TranslationMap = Record<string, string>

/** 文本处理规则类型 */
export type TextRuleType = 'replace' | 'regex' | 'uppercase' | 'lowercase' | 'trim'

/** 文本处理规则 */
export interface TextProcessingRule {
  type: TextRuleType
  /** replace: 被替换的字符串 */
  from?: string
  /** replace/regex: 替换为的字符串 */
  replacement?: string
  /** regex: 正则表达式 */
  pattern?: string
  /** regex: 标志位，默认 'g' */
  flags?: string
}

/** 中间件处理结果 */
export interface TextProcessResult {
  processed: string
  original: string
}

/** 翻译导入结果 */
export interface TranslationImportResult {
  applied: number
  total: number
}

// ─── 翻译分级 / MTool 互操作 ─────────────────────────────────────────────────

/** 文本分级：P0 剧情对话 / P1 道具技能状态 / P2 敌人敌群 */
export type PriorityLevel = 'P0' | 'P1' | 'P2'

/** /translate/export/detail 的返回结构（带分级，供 UI 展示与筛选） */
export interface TranslationExportDetail {
  /** 原文 → 译文（导出模板，值恒为空串） */
  text: TranslationMap
  /** 原文 → 分级 */
  priority: Record<string, PriorityLevel>
  /** 各级条数 */
  counts: Record<PriorityLevel, number>
  total: number
}

/** MTool 文件种类（用于 UI 展示与分支处理） */
export type MtoolFileKind =
  | 'trsNdata'
  | 'trsDataJson'
  | 'trsDataBin'
  | 'manualTransFile'
  | 'plainMap'
  | 'unknown'

/** MTool 导入摘要（UI 统计面板） */
export interface MtoolImportSummary {
  fileName: string
  kind: MtoolFileKind
  /** 文件内条目数 */
  total: number
  /** 文件内译文含乱码的条目数 */
  garbledInFile: number
}

/** 实时文本捕获日志条目（hook Game_Message.prototype.add） */
export interface CaptureLogEntry {
  /** ISO 时间戳 */
  time: string
  /** 原文（游戏输出的原始文本） */
  original: string
  /** 处理后文本（应用中间件规则后的结果，无规则时为空） */
  processed: string
  /** 使用的规则数量 */
  rulesCount: number
  /** 错误信息（正常处理时为 null） */
  error: string | null
}

/** 捕获配置 */
export interface CaptureConfig {
  liveReplace: boolean
  logCount: number
}

// ─── 事件 ────────────────────────────────────────────────────────────────────

/** 事件触发器类型 */
export type EventTrigger = 0 | 1 | 2 | 3 | 4
// 0: Action Button | 1: Player Touch | 2: Event Touch | 3: Autorun | 4: Parallel

/** 触发器显示名 */
export const TRIGGER_LABELS: Record<number, string> = {
  0: '动作按钮',
  1: '玩家接触',
  2: '事件接触',
  3: '自动执行',
  4: '并行处理',
}

/** 事件页条件信息 */
export interface EventPageCondition {
  switchValid: boolean
  switchId: number
  selfSwitchValid: boolean
  selfSwitchCh: string
}

/** 事件页信息 */
export interface EventPageInfo {
  trigger: EventTrigger
  priority: number
  moveType: number
  conditions: EventPageCondition
}

/** 当前地图事件信息（含运行时状态） */
export interface EventInfo {
  id: number
  name: string
  x: number
  y: number
  pages: EventPageInfo[]
  pageCount: number
  /** 运行时当前页号（0-based，-1 表示未加载运行时） */
  pageIndex?: number
  /** 运行时触发器 */
  trigger?: number
  /** 运行时是否启用（未被擦除） */
  enabled?: boolean
  /** 运行时实际坐标 */
  rtX?: number
  rtY?: number
}

/** 公共事件信息 */
export interface CommonEventInfo {
  id: number
  name: string
  /** 0=无 | 1=自动执行(开关) | 2=并行(开关) */
  trigger: number
  switchId: number
  cmdCount: number
}

/** 自开关状态（A/B/C/D） */
export type SelfSwitchMap = Record<'A' | 'B' | 'C' | 'D', boolean>

// ─── 快捷键 + 截图 ───────────────────────────────────────────────────────────
export interface ShortcutConfig {
  through: string
  screenshot: string
  speed: string
  win: string
  lose: string
  autoDialog: string
}

/** 加速模式：hold=长按（按住加速）| toggle=切换（按一下开/关） */
export type SpeedMode = 'hold' | 'toggle'

export interface SpeedConfig {
  mult: number
  mode: SpeedMode
}

export interface SpeedStatus {
  active: boolean
  mult: number
  mode: SpeedMode
}

/** 自动对话状态/配置（间隔单位：秒，默认 5） */
export interface AutoDialogStatus {
  on: boolean
  interval: number
}

export interface ScreenshotEntry {
  time: string
  dataUrl: string
  path: string | null
  saved: boolean
}
