import { invoke } from "@tauri-apps/api/core";

/** 启动前拦截的就绪状态 */
export interface BlockStatus {
  /** ready / denied / no-permission / timeout / unsupported */
  state: string;
  message: string;
  pidFile: string;
  /** 状态文件：辅助进程绑上游戏进程后会改写它 */
  readyFile: string;
  /** 取消信号文件：写入即要求辅助进程撤销规则并退出 */
  cancelFile: string;
  /** 结束回执：辅助进程撤销规则后写入，用于确认"已清理" */
  endFile: string;
  recordDir: string;
}

/** 绑定状态：规则建好不等于拦到了游戏进程 */
export interface BindState {
  /** pending / bound / unbound / gone */
  state: string;
  pid?: number | null;
  /** 进程创建时间（Unix 毫秒），用于核对绑定的确实是本局进程 */
  created?: number | null;
}

export interface SessionInfo {
  id: string;
  file: string;
  startedAt: string;
  records: number;
  dropped: number;
}

/** 全局汇总里的一局（跨所有游戏） */
export interface GlobalSession {
  id: string;
  file: string;
  startedAt: string;
  /** 游戏 exe 全路径 */
  game: string;
  /** exe 文件名，列表里显示这个 */
  gameName: string;
  records: number;
  denied: number;
  dropped: number;
}

export interface NetRecord {
  t: string;
  event: string;
  proto: string;
  remote: string;
  port: number;
  app: string;
  result: string;
  domain?: string | null;
  source?: string | null;
  confidence?: string | null;
  /** 归因标签，读时填充，不落盘 */
  usage?: string | null;
}

/**
 * 拉起辅助进程并等规则就绪。
 *
 * 必须在启动游戏**之前** await 它：只有 state 为 ready 才代表规则已生效，
 * 否则首包会漏掉。失败不代表不能启动，调用方应提示用户选择无拦截启动。
 */
export async function netBlockBegin(
  exe: string,
  usePidFile: boolean,
): Promise<BlockStatus> {
  return invoke<BlockStatus>("net_block_begin", { exe, usePidFile });
}

/**
 * 查规则到底绑上游戏进程没有。
 *
 * 启动游戏后延迟几秒调用一次。`unbound` 表示规则只覆盖了配置里的 exe，
 * 实际联网的可能是启动器起的另一个进程——这一局不会被拦，必须告知用户。
 */
export async function netBlockBindState(
  readyFile: string,
): Promise<BindState> {
  return await invoke("net_block_bind_state", { readyFile });
}

/**
 * 显式取消一次拦截会话（撤销规则）。
 *
 * 用户选择「取消启动」时调用。不调用也会在柚罐退出时回收，
 * 但期间规则一直挂着，所以取消启动必须主动收尾。
 */
export interface EndStatus {
  /** confirmed：已收到回执；timeout：6 秒内无回执；no-helper：没有回执路径 */
  state: string;
  detail: string;
}

/**
 * 取消拦截并确认规则已撤销。
 *
 * 只写信号文件说明不了问题：写成功只代表请求发出去了。
 * 返回值里的 `state` 是"是否真的清理干净"的唯一依据，超时必须告诉用户。
 */
export async function netBlockEnd(
  cancelFile: string,
  endFile: string,
): Promise<EndStatus> {
  return await invoke("net_block_end", { cancelFile, endFile });
}

export async function netActivitySessions(gameExe: string): Promise<SessionInfo[]> {
  return invoke<SessionInfo[]>("net_activity_sessions", { gameExe });
}

export async function netActivityRecords(
  file: string,
  offset: number,
  limit = 100,
): Promise<NetRecord[]> {
  return invoke<NetRecord[]>("net_activity_records", { file, offset, limit });
}

export async function netActivityClear(gameExe: string): Promise<number> {
  return invoke<number>("net_activity_clear", { gameExe });
}

/**
 * 全部游戏的会话汇总（新到旧）。
 *
 * 汇总页不限定当前游戏，因此单独走这条命令，而不是对每个游戏各调一次
 * `netActivitySessions`——那会把扫描次数放大到游戏数量。
 */
export async function netActivityOverview(
  limit = 200,
): Promise<GlobalSession[]> {
  return invoke<GlobalSession[]>("net_activity_overview", { limit });
}

/** 清空全部游戏的历史记录；`.ctl` 里的握手文件不受影响 */
export async function netActivityClearAll(): Promise<number> {
  return invoke<number>("net_activity_clear_all");
}
