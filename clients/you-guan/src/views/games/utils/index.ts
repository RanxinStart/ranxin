import { DirEntry } from "@tauri-apps/plugin-fs";

/**
 * @name 检查是否为标准结构(程序运行必要结构)
 * @param dirs 目录列表
 * @returns 是否为标准结构
 * @description 标准结构如下
 * 1. 包含Assets文件夹 @存放图片
 * 2. 包含Game文件夹 @存放游戏本体
 * 3. 包含Save文件夹 @存放游戏存档
 * 4. 包含origin.json文件 @游戏描述
 */
export function isStandardDir(dirs: DirEntry[]) {
  let isAssets = false;
  let isGame = false;
  let isSave = false;
  let isOrigin = false;
  dirs.forEach((dir) => {
    if (dir.name === "Assets" && dir.isDirectory) {
      isAssets = true;
    }
    if (dir.name === "Game" && dir.isDirectory) {
      isGame = true;
    }
    if (dir.name === "Save" && dir.isDirectory) {
      isSave = true;
    }
    if (dir.name === "origin.json" && dir.isFile) {
      isOrigin = true;
    }
  });
  return isAssets && isGame && isSave && isOrigin;
}
