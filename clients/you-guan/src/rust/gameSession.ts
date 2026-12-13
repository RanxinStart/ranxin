// 游戏启动生命周期（宿主侧实现：src-tauri/src/tools/game_session.rs）
//
//   detect  → engine_resolve（已有，前端不用重复调）
//   prepare → 插件给「怎么注入」，宿主落盘 + 备份 + 清单
//   attach  → 按清单里的通道类型建连（live 直连游戏内 HTTP / process 走文件桥代理）
//   detach  → 按清单还原
//
// 这一层刻意不暴露「通道类型」给调用方判断：类型是宿主按安装记录选的，
// 前端只问「活着吗」「连上了吗」。
import { invoke } from "@tauri-apps/api/core";

export interface PrepareResult {
  prepared: boolean;
  /** 已经装过，本次什么都没做 */
  alreadyInstalled?: boolean;
  /** 这个引擎的补丁必须用户手动启用（例如要替换归档） */
  needsUserAction?: boolean;
  pluginId?: string;
  channel?: ChannelKind;
  /** 插件的准备模式，仅用于日志 */
  mode?: string;
  reason?: string;
  /** 安装成功后清掉的旧机制残留文件 */
  removed?: string[];
}

export type ChannelKind = "live" | "process" | "none";

export interface ChannelProbe {
  alive: boolean;
  channel: ChannelKind;
  port?: number;
  reason?: string;
}

export interface ChannelConnection {
  channel: ChannelKind;
  port: number;
}

/**
 * 启动前准备。
 *
 * @param assets 需要落到游戏目录的脚本内容（键是文件名）。由调用方提供内容，
 *   插件只决定「放到哪、怎么打补丁」。
 */
export async function prepareGame(
  gameDir: string,
  assets: Record<string, string> = {},
): Promise<PrepareResult> {
  return invoke<PrepareResult>("game_session_prepare", { gameDir, assets });
}

/** 退出后撤销。只还原由宿主托管的补丁，手动安装的不会被动。 */
export async function detachGame(
  gameDir: string,
): Promise<{ restored: boolean; reason?: string }> {
  return invoke<{ restored: boolean; reason?: string }>("game_session_detach", {
    gameDir,
  });
}

/** 通道是否可用。短超时，不改连接状态。 */
export async function probeGameChannel(gameDir: string): Promise<ChannelProbe> {
  return invoke<ChannelProbe>("game_channel_probe", { gameDir });
}

/** 建立通道，返回端口；之后统一走 `cirno_connect`。 */
export async function connectGameChannel(
  gameDir: string,
): Promise<ChannelConnection> {
  return invoke<ChannelConnection>("game_channel_connect", { gameDir });
}
