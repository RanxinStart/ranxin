import { getImageURL, saveImage } from "@/utils/fs";
import { isPrivacyMode, privacyEpoch } from "@/utils/privacy";
import type { GameItem } from "./GameItem";
import { removeDir, seekGameExeList, addPermission, clearDir } from "@/rust/fs";
import { GameOrigin } from "@/model/GameOrigin";
import { mergeWith } from "lodash-es";
import { exists, readDir, writeTextFile } from "@tauri-apps/plugin-fs";
import { usePopupRadioGroup } from "@/popup/Popup/RadioGroup";
import { join, dirname, basename } from "@tauri-apps/api/path";
import dayjs from "dayjs";
import { usePromise } from "@/hooks/usePromise";
import GameItemStart from "./GameItemStart";
import { LifecycleState } from "@/utils/design/Lifecycle";
export type TLoaderImage = {
  promise: Promise<string>;
  path: string;
};
type DeepPartial<T> = {
  [P in keyof T]?: DeepPartial<T[P]>;
};
export default class GameItemOperation {
  private gameItem: GameItem;

  constructor(gameItem: GameItem) {
    this.gameItem = gameItem;
  }

  // 启动游戏
  async startGame(): Promise<{ running: Promise<void> }> {
    const isRunning = usePromise();
    const gameProcess = new GameItemStart(this.gameItem);
    gameProcess.onStateChange((event) => {
      // console.log("🚀 ~ GameItemOperation ~ startGame ~ event:", event);
      if (event.state === LifecycleState.STOPPED) {
        this.gameItem.running.value = false;
        isRunning.resolve(true);
      } else if (event.state === LifecycleState.ERROR) {
        this.gameItem.running.value = false;
        isRunning.resolve(false);
      }
    });
    this.gameItem.running.value = true;
    gameProcess.start();
    return {
      running: isRunning.promise,
    };
  }

  // 选择游戏启动程序
  async handleSelectExe() {
    const exeList = await seekGameExeList(
      this.gameItem.origin.systemInfo.gamePath || "",
    );
    const result: any = await usePopupRadioGroup({
      options: exeList.map((item) => ({
        key: item,
        label: item,
      })),
      selected: this.gameItem.origin.systemData.program || "",
    });
    if (result?.dir) {
      // 标记模式下，新选的 exe 所在目录可能未在 fs_scope 白名单内
      // （运行时权限重启后丢失，或 exe 在源游戏子目录下），这里补上权限
      const addMode = this.gameItem.origin?.systemInfo?.addMode ?? "copy";
      if (addMode === "link") {
        const exeDir = await dirname(result.dir).catch(() => "");
        if (exeDir) await addPermission(exeDir).catch(() => {});
      }
      this.updateGameOrigin({
        systemData: {
          program: result.dir,
          extraProgram: this.gameItem.origin.systemData.extraProgram || "",
        },
      });
    }
  }

  // 删除游戏项
  async deleteGameItem() {
    if (!this.gameItem.folderPath) {
      throw new Error("游戏项初始化中，无法删除");
    }
    await removeDir(this.gameItem.folderPath);
  }

  // 解析游戏本体目录：拷贝模式为库内 Game/，标记模式指向源游戏目录
  private async getGameFilesPath(): Promise<string> {
    const info = this.gameItem.origin.systemInfo;
    if ((info.addMode ?? "copy") === "link" && info.sourcePath) {
      return info.sourcePath;
    }
    if (!this.gameItem.folderPath) {
      throw new Error("游戏文件夹路径不存在");
    }
    return await join(this.gameItem.folderPath, "Game");
  }

  // 仅删除游戏本体（清空 Game/ 内容），保留 Assets 封面与 origin.json 等元数据
  // 标记模式下 Game/ 实际是源游戏目录，禁止通过此入口删除
  async deleteGameFiles() {
    if ((this.gameItem.origin.systemInfo.addMode ?? "copy") === "link") {
      throw new Error("标记模式游戏不支持删除游戏文件，请到源目录操作");
    }
    await clearDir(await this.getGameFilesPath());
    this.gameItem.filesDeleted.value = true;
  }

  // 检测游戏本体是否缺失（目录不存在或为空），用于详情页启动卡展示「已被删除」
  async refreshGameFilesDeleted(): Promise<boolean> {
    let deleted = false;
    try {
      const gamePath = await this.getGameFilesPath();
      deleted = !(await exists(gamePath)) || (await readDir(gamePath)).length === 0;
    } catch {
      // 权限不足等异常不判定为已删除
      deleted = false;
    }
    this.gameItem.filesDeleted.value = deleted;
    return deleted;
  }

  // 更新游戏信息
  async updateGameOrigin(origin: DeepPartial<GameOrigin>) {
    // 深度合并；数组字段直接替换（避免 lodash merge 按索引合并导致残留）
    mergeWith(this.gameItem.origin, origin, (_objValue, srcValue) => {
      if (Array.isArray(srcValue)) return srcValue;
    });
    // 更新文件
    const originPath = this.gameItem.origin.systemInfo.originPath;
    const formattedOrigin = JSON.stringify(this.gameItem.origin, null, 2);
    if (originPath) {
      await writeTextFile(originPath, formattedOrigin);
    }
  }

  imageCache = new Map<string, Promise<string>>();
  // 缓存 key 必须区分「压缩快照」与「原图」：
  // 外层列表封面用 snapshot=true，详情页预览用原图，仅按路径缓存会导致首张预览命中压缩图
  private getImageCacheKey(path: string, snapshot: boolean) {
    // 隐私模式切换后缓存必须失效，否则会拿到切换前的真实图片 / 占位图
    return `${isPrivacyMode() ? "private" : "origin"}|e${privacyEpoch.value}:${snapshot ? "snapshot" : "full"}:${path}`;
  }
  // 获取图片
  async getGameImages(
    limit: number = 20,
    snapshot = false,
  ): Promise<TLoaderImage[]> {
    const assetsPath = this.gameItem.origin.systemInfo.assetsPath;
    const items = await readDir(assetsPath);
    const imageFiles = items
      .filter((item) =>
        /.+\.(jpg|jpeg|png|gif|webp|bmp|svg|tiff|tif)$/i.test(item.name),
      )
      .map((item) => ({ name: item.name, path: join(assetsPath, item.name) }));

    // 清理无效的置顶标记，保持标记与实际文件一致（防止标记和图片不一致）
    const validNames = new Set(imageFiles.map((f) => f.name));
    const pinnedRaw = this.gameItem.origin.systemData.pinnedImages ?? [];
    const pinned = pinnedRaw.filter((n) => validNames.has(n));
    if (pinned.length !== pinnedRaw.length) {
      this.updateGameOrigin({ systemData: { pinnedImages: pinned } });
    }

    // 排序：置顶的按 pinned 顺序排前，其余按原文件顺序排后
    const pinnedOrder = new Map(pinned.map((name, idx) => [name, idx]));
    const sorted = [...imageFiles].sort((a, b) => {
      const ai = pinnedOrder.get(a.name);
      const bi = pinnedOrder.get(b.name);
      if (ai !== undefined && bi !== undefined) return ai - bi;
      if (ai !== undefined) return -1;
      if (bi !== undefined) return 1;
      return 0;
    });

    const imagePaths = await Promise.all(sorted.slice(0, limit).map((f) => f.path));

    return imagePaths.map((path) => {
      const cacheKey = this.getImageCacheKey(path, snapshot);
      if (this.imageCache.has(cacheKey)) {
        return {
          promise: this.imageCache.get(cacheKey)!,
          path,
        };
      }
      const promise = getImageURL(path, snapshot);
      this.imageCache.set(cacheKey, promise);
      return {
        promise,
        path,
      };
    });
  }

  // 置顶图片（unshift 到开头，最近置顶的显示最前）
  async pinImage(path: string) {
    const name = await basename(path);
    const pinned = this.gameItem.origin.systemData.pinnedImages ?? [];
    if (!pinned.includes(name)) {
      this.updateGameOrigin({ systemData: { pinnedImages: [name, ...pinned] } });
    }
  }

  // 取消置顶
  async unpinImage(path: string) {
    const name = await basename(path);
    const pinned = this.gameItem.origin.systemData.pinnedImages ?? [];
    this.updateGameOrigin({
      systemData: { pinnedImages: pinned.filter((n) => n !== name) },
    });
  }

  // 判断图片是否已置顶
  async isImagePinned(path: string): Promise<boolean> {
    const name = await basename(path);
    return (this.gameItem.origin.systemData.pinnedImages ?? []).includes(name);
  }

  // 保存图片
  async saveGameImages(imageBase64: string) {
    const imageName = `image-${dayjs().format("YYMMDD-HHmmss")}.png`;
    const assetsPath = this.gameItem.origin.systemInfo.assetsPath;
    return await saveImage({
      path: assetsPath,
      fileName: imageName,
      base64: imageBase64,
    });
  }
}
