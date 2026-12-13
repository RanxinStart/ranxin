/**
 * 隐私模式（单例状态）
 *
 * 用途：开启后所有「返回游戏图片」的入口固定返回同一张占位图，
 * 不读取原始图片文件。只影响显示，不改动磁盘上的任何文件。
 *
 * 为什么单独做状态而不是每次读配置：
 * - `getImageURL` 在列表渲染时被高频调用，每次读配置文件太重；
 * - 开关切换后必须立刻生效，界面上的图片不能还停留在旧 URL；
 * - 缓存 key 也要带上这个状态（见 GameItemOperation），否则切回关闭模式时
 *   会命中隐私模式期间缓存的占位图。
 */
import { ref } from "vue";
import systemConfig from "@/utils/class/SystemConfig/SystemConfig";

const privacyMode = ref(false);
/** 缓存 key 用的代际号：每次切换递增，让旧缓存自动失效 */
export const privacyEpoch = ref(0);

let initialized = false;

/** 从配置加载一次（启动时调用；重复调用安全） */
export async function initPrivacyMode(): Promise<boolean> {
  try {
    privacyMode.value = !!(await systemConfig.getConfig("privacyMode"));
    initialized = true;
  } catch (e) {
    console.error("读取隐私模式配置失败:", e);
  }
  return privacyMode.value;
}

/** 同步读取，供图片入口使用（避免每次 I/O） */
export function isPrivacyMode(): boolean {
  if (!initialized) {
    // 兜底：极端情况下配置还没加载就开始渲染图片，异步补一次
    void initPrivacyMode();
  }
  return privacyMode.value;
}

/** 切换并持久化；失败时回滚内存状态，避免界面与配置不一致 */
export async function setPrivacyMode(value: boolean): Promise<boolean> {
  const before = privacyMode.value;
  privacyMode.value = value;
  privacyEpoch.value += 1;
  const ok = await systemConfig.setConfig("privacyMode", value);
  if (!ok) privacyMode.value = before;
  return ok;
}

export function usePrivacyMode() {
  return { privacyMode, privacyEpoch, initPrivacyMode, isPrivacyMode, setPrivacyMode };
}
