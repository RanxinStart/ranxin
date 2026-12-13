import { invoke } from "@tauri-apps/api/core";

/**
 * 引擎插件的前端封装。
 *
 * 后端只做三件事：列出插件、跑探测、按能力名调用。
 * 具体引擎的一切知识（怎么解包、怎么取词、怎么回写）都在插件里，
 * 前端不感知任何引擎差异。契约见 `plugins/sdk` 与
 * `docs/standards/engine-plugin-api.md`。
 */

export interface EnginePluginInfo {
  id: string;
  name: string;
  version: string;
  apiVersion: number;
  description: string;
  /** 覆盖的引擎标识，如 rpgmaker-vxace */
  engines: string[];
  /** 该插件实现的 RPC 能力，如 ["probe", "unpack"] */
  capabilities: string[];
  /**
   * 面向用户的能力 id（如 `translate.file` / `editor.maps`）。
   * UI 只认这个，用来决定入口亮不亮；`capabilities` 是实现细节。
   */
  provides: string[];
  /**
   * 能力通道：
   * - `process`：能力由插件进程通过 NDJSON RPC 提供
   * - `live`：能力由游戏内运行时通道提供（注入脚本后起 HTTP 服务），插件只负责识别
   */
  channel: "live" | "process";
  dir: string;
  exe: string;
}

/** 能力目录项（宿主提供，UI 不硬编码） */
export interface EngineFeature {
  id: string;
  label: string;
  group: string;
}

export interface RejectedPlugin {
  id?: string;
  dir: string;
  reason: string;
}

export interface EnginePluginListResult {
  plugins: EnginePluginInfo[];
  /** 被拒绝加载的插件及原因，用于排查"为什么某个引擎没出现" */
  rejected: RejectedPlugin[];
  /** 能力目录 */
  features: EngineFeature[];
}

export interface EngineProbeReport {
  pluginId: string;
  matched: boolean;
  engineId?: string;
  displayName?: string;
  confidence?: number;
  /** 判定依据，逐条可读 */
  evidence?: string[];
  /** 细分变体，如 rgssad-v3 / fux2pack / loose-scripts */
  variant?: string;
  /** matched 为 false 或能力受限时说明原因 */
  reason?: string;
}

export interface EnginePluginInvokeResult<T = unknown> {
  result: T;
  /** 插件在返回结果前发出的 progress / log 通知 */
  notices: Array<{ method: string; params: Record<string, unknown> }>;
}

export async function listEnginePlugins(): Promise<EnginePluginListResult> {
  return await invoke("engine_plugin_list");
}

/** 解析结果：这个游戏由谁负责、它能做什么 */
export interface EngineResolution {
  matched: boolean;
  gameDir: string;
  engineId?: string;
  displayName?: string;
  variant?: string;
  confidence?: number;
  evidence?: string[];
  /** 命中的提供者（内置或外部插件） */
  provider?: EnginePluginInfo;
  /** 所有插件的判定明细，排查用 */
  reports?: EngineProbeReport[];
  reason?: string;
}

/** 一次调用拿到「谁负责这个游戏 + 它有哪些能力」，UI 据此决定入口可用性 */
export async function resolveEngine(gameDir: string): Promise<EngineResolution> {
  return await invoke("engine_resolve", { gameDir });
}

/**
 * 当前正在运行、且已注入的游戏目录；没连上时返回 null。
 *
 * 放在这里是因为它和"谁来编辑这个游戏"是同一个问题：只要游戏连上了，
 * 提供者一定是内置通道，不需要再去猜目录。
 */
export async function getLiveGameDir(): Promise<string | null> {
  try {
    const res = await invoke<{ gameDir?: string }>("cirno_get_game_path");
    return res?.gameDir || null;
  } catch {
    return null;
  }
}

/**
 * 对游戏目录跑一遍所有插件的探测。
 * 插件抛错不会中断整体流程，该插件的结果会以 matched=false + reason 返回。
 */
export async function probeEngine(gameDir: string): Promise<EngineProbeReport[]> {
  const res = await invoke<{ reports: EngineProbeReport[] }>("engine_plugin_probe", { gameDir });
  return res.reports;
}

/**
 * 调用插件的某个能力。只能调用插件在清单里声明过的能力，否则后端直接拒绝。
 *
 * @param pluginId 插件 id，如 "vxace"
 * @param method   能力名，如 "unpack"
 * @param params   能力参数，如 { gameDir, outDir, filter, limit }
 * @param timeoutMs 可选超时，默认 120s
 */
export async function invokeEnginePlugin<T = unknown>(
  pluginId: string,
  method: string,
  params: Record<string, unknown> = {},
  timeoutMs?: number,
): Promise<EnginePluginInvokeResult<T>> {
  return await invoke("engine_plugin_invoke", { pluginId, method, params, timeoutMs });
}

/** 取词得到的一条文本 */
export interface EventTextItem {
  /** 事件指令码：401/405 对话，102 选项，320/322/323 改名；数据表条目固定为 0 */
  code: number;
  /**
   * 字段名，比指令码更能说明"这条是什么"：
   * `message` / `scroll` / `choice` / `actor_name` / `name` / `description` /
   * `message1..4` / `terms.basic` 等。数据表条目 code 恒为 0，只能看它。
   */
  field: string;
  text: string;
  /** 来源，形如 Data/Map001.rvdata2 */
  source: string;
}

export interface ScriptSegment {
  id: number;
  name: string;
  bytes: number;
  lines: number;
}

export interface CollectSummary {
  mode: "events" | "database" | "all" | "scripts";
  /** 成功解析的文件数 */
  files?: number;
  filesTotal?: number;
  total: number;
  unique?: number;
  byCode?: Record<string, number>;
  /** 按字段分布，数据表取词主要看这个 */
  byField?: Record<string, number>;
  byFile?: Array<{ file: string; count: number }>;
  /** 结果落盘路径（传了 outDir 才有） */
  output?: string | null;
  /** scripts 模式：实际导出成 .rb 的段数 */
  written?: number;
  failed?: string[];
  sample?: EventTextItem[];
  scripts?: ScriptSegment[];
  /**
   * 去重后的原文清单（保持首次出现顺序）。只有传 `includeTexts: true` 才有。
   *
   * UI 用它当"游戏侧 key 集合"算翻译命中率；大工程 6 万条以上，
   * 所以默认不返回，别让命令行调用每次都背几 MB 回来。
   */
  texts?: string[];
}

/**
 * 从游戏归档里取词，**全程只读**，不写游戏目录。
 *
 * @param gameDir 游戏目录（含 Game.rgss3a 的那一层）
 * @param opts.mode `all`（默认）事件正文 + 数据表；`events` 只抽事件正文；
 *   `database` 只抽数据表；`scripts` 只看脚本段清单
 * @param opts.outDir 可选工作目录。传了会把结果写成
 *   `collected.jsonl`（events/database/all）或 `Scripts/*.rb`（scripts）
 * @param opts.includeSystemNames 是否收变量名/开关名。默认 false ——
 *   那是开发者内部命名，玩家基本看不到
 * @param opts.includeTexts 是否把去重原文清单一起返回（算命中率要用）
 */
export async function collectEngineText(
  gameDir: string,
  pluginId = "vxace",
  opts: {
    mode?: "events" | "database" | "all" | "scripts";
    outDir?: string;
    limit?: number;
    includeSystemNames?: boolean;
    includeTexts?: boolean;
  } = {},
): Promise<CollectSummary> {
  const res = await invokeEnginePlugin<CollectSummary>(
    pluginId,
    "collect",
    {
      gameDir,
      mode: opts.mode ?? "all",
      outDir: opts.outDir,
      limit: opts.limit ?? 0,
      includeSystemNames: opts.includeSystemNames ?? false,
      includeTexts: opts.includeTexts ?? false,
    },
    300_000,
  );
  return res.result;
}

// ── 补丁工件 / 安装 ────────────────────────────────────────────────

export interface ApplyPlan {
  /** 需要从工作目录复制进游戏目录的文件 */
  copy: Array<{ from: string; to: string }>;
  /** 需要修改的 ini 项；没有 ini 改动时为 null（多数非 RGSS 引擎） */
  ini: { file: string; key: string; from: string | null; to: string } | null;
  /** 还原时要做的三件事 */
  restore: string[];
  /** 本方案依赖但未在运行时验证的前提 */
  assumption: string;
}

export interface ApplySummary {
  /** `Cirno.rvdata2`：原脚本 + 翻译加载器 */
  artifact: string;
  trsFile: string;
  loaderFile: string;
  originalSegments: number;
  segments: number;
  loaderBytes: number;
  artifactBytes: number;
  entries: number;
  filter: {
    input: number;
    kept: number;
    emptyValue: number;
    identical: number;
    /** 乱码被剔除的条数 —— MTool 的 trsNdata 常有 80% 命中这里 */
    garbled: number;
    tooLong: number;
  };
  /** 实际生效的字体替换；空串表示**没有改**游戏字体 */
  font: string;
  /** 建议字体值，供 UI 一键填写（游戏自己配了字体时不该覆盖） */
  fontSuggestion: string;
  /** 译文明显变长的条目统计。只提醒，不截断 */
  overflow?: {
    flagged: number;
    minWidth: number;
    ratio: number;
    samples: Array<{ key: string; originalWidth: number; translatedWidth: number }>;
  };
  plan: ApplyPlan;
}

/**
 * 生成翻译补丁工件，**不写游戏目录**。
 *
 * @param trsPath 扁平 JSON `{"原文": "译文"}` 的路径（推荐，大表走文件）
 * @param entries 也可以直接内联传对象，与 trsPath 二选一
 * @param fontName 替换字体。**默认不改** —— 实测游戏会自己设
 *   `Font.default_name`（如 `["MINGLAN"]` + `default_size = 18`），覆盖它等于改掉
 *   汉化组调好的观感。只有「日文原版 + 自己翻中文」导致方块字时才传这个，
 *   可用 `ApplySummary.fontSuggestion` 里的建议值
 */
export async function applyEnginePatch(
  gameDir: string,
  outDir: string,
  src: { trsPath?: string; entries?: Record<string, string>; fontName?: string[] | null },
  pluginId = "vxace",
): Promise<ApplySummary> {
  const res = await invokeEnginePlugin<ApplySummary>(
    pluginId,
    "apply",
    { gameDir, outDir, ...src },
    300_000,
  );
  return res.result;
}

export interface InstallReport {
  installed: boolean;
  files: string[];
  iniKey: string;
  originalValue: string | null;
  patchedValue: string;
  backup: string | null;
  manifest: string;
  warnings: string[];
}

export interface RestoreReport {
  restored: boolean;
  iniRestored: boolean;
  removed: string[];
  warnings: string[];
}

export interface InstallState {
  installed: boolean;
  manifest: {
    version: number;
    installedAt: number;
    gameDir: string;
    files: string[];
    iniKey: string;
    originalValue: string | null;
    patchedValue: string;
    iniBackup: string | null;
  } | null;
  files: Array<{ path: string; exists: boolean }>;
  iniBackupExists: boolean;
}

/**
 * 安装补丁：把工件复制进游戏目录，并把 `Game.ini` 的 `Scripts=` 指过去。
 *
 * **这是唯一会修改游戏目录的操作**，但完全可逆：先写清单、备份原始 ini，
 * 还原时逐字节恢复。已安装状态会拒绝重复安装。
 */
export async function installEnginePatch(
  gameDir: string,
  artifact: string,
  trsFile: string,
  scriptValue = "Data\\Cirno.rvdata2",
): Promise<InstallReport> {
  return await invoke("engine_plugin_install", { gameDir, artifact, trsFile, scriptValue });
}

/**
 * 通用安装：直接消费 `applyEnginePatch()` 返回的 `plan`。
 * 非 RGSS 引擎（krkr / wolf / rm2k / srpg / bakin / renpy）都走这条。
 * 宿主按计划复制文件、备份被覆盖项、改 ini，并保证一键还原。
 */
export async function installEnginePlan(
  gameDir: string,
  plan: ApplyPlan,
): Promise<InstallReport> {
  return await invoke("engine_plugin_install_plan", { gameDir, plan });
}

/** 还原补丁。幂等：没有安装记录时返回 `restored: false` 而不是报错。 */
export async function restoreEnginePatch(gameDir: string): Promise<RestoreReport> {
  return await invoke("engine_plugin_restore", { gameDir });
}

/** 查询安装状态，UI 用它决定显示"安装"还是"还原"。 */
export async function getEngineInstallState(gameDir: string): Promise<InstallState> {
  return await invoke("engine_plugin_install_state", { gameDir });
}
