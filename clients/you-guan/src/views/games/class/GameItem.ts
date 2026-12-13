import { GameOrigin, getDefaultOrigin } from "@/model/GameOrigin";
import { join } from "@tauri-apps/api/path";
import { readTextFile } from "@tauri-apps/plugin-fs";
import GameItemOperation from "./GameItemOperation";
import GameItemInfo from "./GameItemInfo";
import { defaultsDeep } from "lodash-es";

type TCreateGameItemProps = Omit<IGameItemProps, "origin">;

interface IGameItemProps {
  initPromise?: Promise<any>;
  folderPath?: string;
  origin: GameOrigin;
}

enum EInitState {
  NOT_INITIALIZED = "NOT_INITIALIZED",
  INITIALIZING = "INITIALIZING",
  INITIALIZED = "INITIALIZED",
  FAILED = "FAILED",
}

export class GameItem {
  public origin: IGameItemProps["origin"];
  public folderPath?: IGameItemProps["folderPath"];
  // 新增的初始化Promise
  public initPromise?: IGameItemProps["initPromise"];
  private initState: EInitState = EInitState.NOT_INITIALIZED;
  // 是否符合关键词搜索
  public isKeyword = reactive({
    value: false,
  });
  // 游戏进程运行状态（跨组件持久，避免详情页关闭后状态丢失）
  // 用 reactive({ value }) 而非 ref：GameItem 实例会被放入 ref 数组触发深度响应式化，
  // ref 会被自动解包成原始值导致 .value 访问失败，reactive 对象则保持不变
  public running = reactive({ value: false });
  // 游戏本体文件是否已被删除（仅清空 Game/ 内容后置真，详情页启动卡据此显示"已被删除"）
  public filesDeleted = reactive({ value: false });

  private _operation?: GameItemOperation; // 延迟初始化
  private _info?: GameItemInfo; // 延迟初始化

  // 私有构造
  // private constructor(props: Required<Omit<IGameItemProps, "initPromise">>)
  // private constructor(props: Required<Omit<IGameItemProps, "folderPath">>)
  private constructor(props: IGameItemProps) {
    this.initPromise = props.initPromise;
    this.folderPath = props.folderPath;
    this.origin = reactive(props.origin);

    // 初始化完成后，将 initPromise 设置为 true
    if (this.initPromise instanceof Promise) {
      this.initState = EInitState.INITIALIZING;
      this.initPromise
        .then(() => (this.initState = EInitState.INITIALIZED))
        .catch(() => (this.initState = EInitState.FAILED));
    } else {
      this.initState = EInitState.INITIALIZED;
    }

    // this._info = new GameItemInfo(this);
  }

  // 操作组件的getter（懒加载）
  get operation(): GameItemOperation {
    this.ensureLoaded();
    if (!this._operation) {
      this._operation = new GameItemOperation(this);
    }
    return this._operation;
  }

  // 信息组件的getter（懒加载）
  get info(): GameItemInfo {
    this.ensureLoaded();
    if (!this._info) {
      this._info = new GameItemInfo(this);
    }
    return this._info;
  }

  // 静态工厂：异步创建
  static async create(props?: TCreateGameItemProps): Promise<GameItem> {
    try {
      if (props?.initPromise instanceof Promise) {
        return new GameItem({
          folderPath: props.folderPath,
          initPromise: props.initPromise,
          origin: getDefaultOrigin(),
        });
      }
      if (!props?.folderPath) {
        throw new Error("创建游戏项失败: 缺少文件夹路径/或初始化Promise");
      }
      const originData = await GameItem.readOriginFile(props.folderPath);
      const gameItem = new GameItem({
        folderPath: props.folderPath,
        origin: originData,
      });
      gameItem.fixData();
      return gameItem;
    } catch (error) {
      console.info("🚀 ~ GameItem ~ create ~ error:", error);
      throw new Error(
        `创建游戏项失败: ${error instanceof Error ? error.message : "未知错误"}`,
      );
    }
  }

  // 载入配置
  async reloadOrigin(props?: TCreateGameItemProps) {
    this.folderPath = props?.folderPath || this.folderPath;
    if (!this.folderPath) {
      throw new Error("重新加载游戏项失败: 缺少文件夹路径");
    }
    const originData = await GameItem.readOriginFile(this.folderPath);
    this.origin = reactive(originData);
    this._operation = new GameItemOperation(this);
    this._info = new GameItemInfo(this);
  }

  // 职责单一：只读取和验证文件
  private static async readOriginFile(folderPath: string): Promise<GameOrigin> {
    const originPath = await join(folderPath, "origin.json");

    try {
      const content = await readTextFile(originPath);
      const parsed = JSON.parse(content);

      // 类型断言：确保符合GameOrigin接口
      return parsed as GameOrigin;
    } catch (error) {
      if (error instanceof Error && error.message.includes("不存在")) {
        throw new Error(`origin.json文件不存在: ${originPath}`);
      }
      throw error;
    }
  }

  // 数据修复
  fixData() {
    this.operation.updateGameOrigin(
      defaultsDeep({}, this.origin, getDefaultOrigin()),
    );
  }

  // 修改isKeyword
  setIsKeyword(isKeyword: boolean) {
    this.isKeyword.value = isKeyword;
  }

  // 是否加载完成
  ensureLoaded() {
    switch (this.initState) {
      case EInitState.NOT_INITIALIZED:
        throw new Error("游戏项未初始化...");
      case EInitState.INITIALIZED:
        return;
      case EInitState.INITIALIZING:
        throw new Error("游戏项正在初始化中...");
      case EInitState.FAILED:
        throw new Error(`初始化失败`);
    }
  }
}
