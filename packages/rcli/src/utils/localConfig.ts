import fs from "fs-extra";
import path from "path";
import DEFAULT_CONFIG from "@/../rcli.config";
import { deepWatch } from "./watch";

// 配置文件路径
const CONFIG_FILE = path.join(
  process.env.HOME || process.env.USERPROFILE || "",
  DEFAULT_CONFIG.cacheConfigFile || ".rcli/rcli.config.json"
);

/**
 * 读取配置文件
 * @returns 配置对象
 */
function readConfig(): typeof DEFAULT_CONFIG.defaultCache {
  if (fs.existsSync(CONFIG_FILE)) {
    return fs.readJsonSync(CONFIG_FILE);
  }
  return DEFAULT_CONFIG.defaultCache || {};
}

/**
 * 写入配置文件
 * @param config 配置对象
 */
function writeConfig(config: typeof DEFAULT_CONFIG.defaultCache): void {
  fs.ensureDirSync(path.dirname(CONFIG_FILE));
  fs.writeJsonSync(CONFIG_FILE, config, { spaces: 2 });
}

export type TModuleKey = keyof typeof DEFAULT_CONFIG.defaultCache;
export type TModuleConfig<T extends TModuleKey> =
  (typeof DEFAULT_CONFIG.defaultCache)[T];
/**
 * 使用本地配置
 * @param module 模块名称，只返回和修改该模块的配置
 * @returns 配置代理对象，支持直接读取和修改
 */
export function useLocalConfig<T extends TModuleKey>(
  module: T
): TModuleConfig<T> {
  // 读取当前配置
  let config = readConfig();

  // 确保模块配置存在
  if (!config[module]) {
    config[module] = DEFAULT_CONFIG.defaultCache[module] || {};
    writeConfig(config);
  }

  // 创建模块配置的代理
  const moduleProxy = deepWatch(config[module], () => {
    // 当属性修改时，保存整个配置
    writeConfig(config);
  });
  return moduleProxy as TModuleConfig<T>;
}

/**
 * 获取配置文件路径
 * @returns 配置文件完整路径
 */
export function getConfigPath(): string {
  return CONFIG_FILE;
}
