import { join } from "@tauri-apps/api/path";
import type { GameItem } from "./GameItem";
export default class GameItemInfo {
  private gameItem: GameItem;

  constructor(gameItem: GameItem) {
    this.gameItem = gameItem;
    this.initSystemInfo();
  }

  private async initSystemInfo() {
    this.gameItem.ensureLoaded();
    if (!this.gameItem.folderPath) {
      throw new Error("游戏项初始化中，无法获取文件夹路径");
    }
    const folderName = this.gameItem.folderPath.split("/").pop() || "";

    // 标记模式（link）下，gamePath 指向源游戏目录，使后续启动/注入/搜索 exe 逻辑无感知差异
    const addMode = this.gameItem.origin?.systemInfo?.addMode ?? "copy";
    const sourcePath = this.gameItem.origin?.systemInfo?.sourcePath || "";
    const gamePath =
      addMode === "link" && sourcePath
        ? sourcePath
        : await join(this.gameItem.folderPath, "./Game");

    this.gameItem.operation.updateGameOrigin({
      systemInfo: {
        folderName: folderName,
        folderPath: this.gameItem.folderPath,
        assetsPath: await join(this.gameItem.folderPath, "./Assets"),
        gamePath,
        originPath: await join(this.gameItem.folderPath, "./origin.json"),
      },
    });
  }
}
