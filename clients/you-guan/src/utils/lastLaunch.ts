/**
 * 「最近启动的游戏」——给引擎能力解析用。
 *
 * 编辑器本身不持有游戏 id：MV/MZ 是连上运行中的游戏后问 `/game/path`，
 * 其它引擎根本没有进程内通道。为了让「启动游戏 → 打开编辑器」这条路
 * 能自动认出引擎，启动时把目录记下来，编辑器在没有实时连接时回落到它。
 *
 * 只存目录和时间戳，不存任何游戏数据。
 */
const KEY = "youguan.lastLaunch.v1";

export interface LastLaunch {
  dir: string;
  at: number;
}

export function rememberLaunchedGame(dir: string, at: number = Date.now()): void {
  if (!dir) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ dir, at }));
  } catch {
    // 存不下不影响启动
  }
}

export function readLaunchedGame(): LastLaunch | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<LastLaunch>;
    if (!v || typeof v.dir !== "string" || !v.dir) return null;
    return { dir: v.dir, at: typeof v.at === "number" ? v.at : 0 };
  } catch {
    return null;
  }
}

export function clearLaunchedGame(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
