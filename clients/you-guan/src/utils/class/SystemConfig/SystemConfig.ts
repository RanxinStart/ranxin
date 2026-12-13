import { join, resourceDir } from "@tauri-apps/api/path";
import { CONFIG_FILE_NAME } from "@/constants/fileName";
import {
  readTextFile,
  writeTextFile,
  exists,
  create,
} from "@tauri-apps/plugin-fs";
import { open } from "@tauri-apps/plugin-dialog";
import { addPermission } from "@rust/fs";
import { createDefaultSystemConfig, SystemConfigModel } from "./model";

/**
 * 系统配置管理类
 * 单例模式，用于管理应用配置
 */
class SystemConfig {
  private static instance: SystemConfig;
  private configPath: string | null = null;

  /**
   * 私有构造函数，防止外部实例化
   */
  private constructor() {}

  /**
   * 获取单例实例
   */
  public static getInstance(): SystemConfig {
    if (!SystemConfig.instance) {
      SystemConfig.instance = new SystemConfig();
    }
    return SystemConfig.instance;
  }

  /**
   * 获取配置文件路径
   */
  private async getConfigPath(): Promise<string> {
    if (!this.configPath) {
      const dir = await resourceDir();
      this.configPath = await join(dir, CONFIG_FILE_NAME);
    }
    return this.configPath;
  }

  /**
   * 初始化配置文件，如果不存在则创建默认配置
   */
  public async ensureConfig(): Promise<boolean> {
    try {
      const configPath = await this.getConfigPath();
      const configExists = await exists(configPath);
      if (!configExists) {
        // 配置文件不存在，创建默认配置
        await create(configPath);
        await writeTextFile(
          configPath,
          JSON.stringify(createDefaultSystemConfig(), null, 2),
        );
        console.log("配置文件已初始化");
      }
      return true;
    } catch (error) {
      console.error("初始化配置失败:", error);
      return false;
    }
  }

  /**
   * 获取配置
   * @param name 配置项名称，可选
   * @returns 配置项值或整个配置对象
   */
  public async getConfig(): Promise<SystemConfigModel>;
  public async getConfig<T extends keyof SystemConfigModel>(
    name: T,
  ): Promise<SystemConfigModel[T]>;
  public async getConfig(name?: keyof SystemConfigModel) {
    try {
      // 确保配置文件存在
      await this.ensureConfig();

      const configPath = await this.getConfigPath();
      const config = await readTextFile(configPath);
      const parseConfig: SystemConfigModel = JSON.parse(config);
      return name ? parseConfig[name] : parseConfig;
    } catch (error) {
      console.error("读取配置失败:", error);
      throw error;
    }
  }

  /**
   * 设置配置
   * @param name 配置项名称
   * @param value 配置项值
   * @returns 是否设置成功
   */
  public async setConfig<T extends keyof SystemConfigModel>(
    name: T,
    value: SystemConfigModel[T],
  ): Promise<boolean> {
    try {
      // 确保配置文件存在
      await this.ensureConfig();

      const configPath = await this.getConfigPath();
      const config = await readTextFile(configPath);
      const parseConfig: SystemConfigModel = JSON.parse(config);
      parseConfig[name] = value;
      await writeTextFile(configPath, JSON.stringify(parseConfig, null, 2));
      return true;
    } catch (error) {
      console.error("设置配置失败:", error);
      return false;
    }
  }

  /**
   * 选择Game文件夹路径
   * @returns 是否选择成功
   */
  public async chooseGameFolder(): Promise<boolean> {
    const folder = await open({
      title: "选择存放游戏的文件夹",
      directory: true,
      multiple: false,
    });

    if (folder && typeof folder === "string") {
      await addPermission(folder);
      return await this.setConfig("gameFolder", folder);
    }
    return false;
  }

  /**
   * 通用选择文件
   * @param title 选择对话框标题
   * @param configKey 配置项名称，用于存储选择的文件路径
   * @returns 选择的文件路径；未选择时抛出错误
   */
  public async chooseFile({
    title = "选择文件",
    configKey,
  }: {
    title?: string;
    configKey: keyof SystemConfigModel;
  }): Promise<string> {
    const file = await open({
      title,
      directory: false,
      multiple: false,
    });

    if (file && typeof file === "string") {
      await addPermission(file);
      await this.setConfig(configKey, file);
    } else {
      throw "未选择文件或选择的文件路径无效";
    }
    return file;
  }
}

// 导出单例实例
const systemConfig = SystemConfig.getInstance();
export default systemConfig;
