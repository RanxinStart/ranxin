import systemConfig from "@/utils/class/SystemConfig/SystemConfig";
import { readDir } from "@tauri-apps/plugin-fs";
import { join } from "@tauri-apps/api/path";
import { GameItem } from "../class/GameItem";

export async function getGameItem(folderPath: string) {
  return GameItem.create({ folderPath })
    .then((item) => ({ status: "fulfilled", value: item }))
    .catch((error) => ({ status: "rejected", reason: error }));
}

export async function getGameList() {
  const gameFolder = await systemConfig.getConfig("gameFolder");
  if (!gameFolder) throw new Error("游戏文件夹未配置");

  const dirs = await readDir(gameFolder);

  // 使用 Promise.allSettled 并行处理所有游戏项
  const gameListAsync = dirs.map(async (dir) => {
    const folder = await join(gameFolder, dir.name);
    return getGameItem(folder);
  });

  const results = await Promise.all(gameListAsync);

  return results
    .filter(
      (item): item is PromiseFulfilledResult<GameItem> =>
        item.status === "fulfilled",
    )
    .map((item) => item.value);
}
