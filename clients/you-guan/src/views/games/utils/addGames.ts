import dayjs from "dayjs";
import { open } from "@tauri-apps/plugin-dialog";
import {
  readDir,
  readTextFile,
  create,
  mkdir,
  writeTextFile,
  rename,
} from "@tauri-apps/plugin-fs";
import type { DirEntry } from "@tauri-apps/plugin-fs";
import systemConfig from "@/utils/class/SystemConfig/SystemConfig";
import { join } from "@tauri-apps/api/path";
// import { ensureDir } from "@/utils/fs";
import { GameOrigin, getDefaultOrigin } from "@/model/GameOrigin";
import { addPermission, copyDir } from "@rust/fs";
import { isStandardDir } from ".";

/**
 * @name 创建标准目录结构
 * @param folder 游戏文件夹路径
 * @param options.importGamePath 源游戏路径（拷贝模式下用于复制到 Game/，标记模式下仅记录）
 * @param options.addMode 添加方式："copy"=拷贝，"link"=标记
 */
async function createStandardDir(
  folder: string,
  options?: {
    importGamePath?: string;
    origin?: Partial<GameOrigin>;
    addMode?: "copy" | "link";
  },
) {
  const addMode = options?.addMode ?? "copy";
  await mkdir(folder);
  /** Assets文件夹处理 */
  await mkdir(await join(folder, "Assets"));
  /** Game文件夹处理 */
  if (addMode === "link") {
    // 标记模式：不拷贝源游戏，Game/ 不创建（gamePath 将指向 sourcePath）
    // 仅在 origin.systemInfo 中记录 sourcePath
    // 把源游戏目录加入 Tauri fs_scope 白名单，否则后续注入/恢复 index.html 会被拒绝
    if (options?.importGamePath) {
      await addPermission(options.importGamePath);
    }
  } else if (options?.importGamePath) {
    // 检查是否存在exe文件
    const exists = await readDir(options.importGamePath);
    // 包含exe直接复制到Game文件夹
    const NO_IF_COPY = true;
    if (NO_IF_COPY || (await existExe(exists))) {
      await copyDir(options.importGamePath, folder);
      const name = options.importGamePath.split(/[\\/]/).pop();
      if (name) {
        await rename(await join(folder, name), await join(folder, "Game"));
      }
    } else {
      // 不包含exe则创建Game文件夹,将文件放到Before内
      await mkdir(await join(folder, "Game"));
      await copyDir(options.importGamePath, folder);
      const name = options.importGamePath.split(/[\\/]/).pop();
      if (name) {
        await rename(await join(folder, name), await join(folder, "Before"));
      }
    }
  } else {
    await mkdir(await join(folder, "Game"));
  }
  /** Save文件夹处理 */
  await mkdir(await join(folder, "Save"));
  /** origin文件处理 */
  await create(await join(folder, "origin.json"));
  // 添加默认游戏描述
  const origin = getDefaultOrigin();
  if (options?.origin) {
    Object.entries(options.origin).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        (origin as any)[key] = value;
      }
    });
  }
  // 标记模式：写入 addMode 和 sourcePath 到 systemInfo
  if (addMode === "link" && options?.importGamePath) {
    origin.systemInfo.addMode = "link";
    origin.systemInfo.sourcePath = options.importGamePath;
    console.log(`[addGames] 标记模式记录: addMode=link, sourcePath=${options.importGamePath}`);
  } else {
    console.log(`[addGames] addMode=${addMode}, importGamePath=${options?.importGamePath || "(空)"}, 未写入标记模式字段`);
  }
  await writeTextFile(
    await join(folder, "origin.json"),
    JSON.stringify(origin, null, 2),
  );
}

/**
 * @name 复制标准结构游戏目录
 * @param gameDirPath 源游戏目录（已是标准结构：含 Assets/Game/Save/origin.json）
 * @param folder 目标库目录
 * @param addMode 添加方式
 * @description 源目录是标准结构时走此分支。标记模式下需覆写 origin.json 的 addMode/sourcePath，
 * 否则会沿用源 origin.json 里的旧 addMode（默认 "copy"），导致标记模式失效。
 */
async function copyGameToStandardDir(
  gameDirPath: string,
  folder: string,
  addMode: "copy" | "link" = "copy",
) {
  await addPermission(gameDirPath);
  if (addMode === "link") {
    // 标记模式：不复制 Game/ 目录（省空间），仅复制 Assets/Save/origin.json 等元数据
    // Game/ 内容直接指向源目录
    await mkdir(folder);
    await mkdir(await join(folder, "Assets"));
    await mkdir(await join(folder, "Save"));
    // 读取源 origin.json 并覆写 addMode/sourcePath
    const srcOriginPath = await join(gameDirPath, "origin.json");
    let origin = getDefaultOrigin();
    try {
      const content = await readTextFile(srcOriginPath);
      origin = { ...origin, ...JSON.parse(content) };
    } catch {
      // 源目录无 origin.json，用默认值
    }
    origin.systemInfo.addMode = "link";
    origin.systemInfo.sourcePath = gameDirPath;
    await create(await join(folder, "origin.json"));
    await writeTextFile(
      await join(folder, "origin.json"),
      JSON.stringify(origin, null, 2),
    );
    console.log(`[addGames] 标准结构标记模式记录: sourcePath=${gameDirPath}`);
  } else {
    // 拷贝模式：整体复制
    await copyDir(gameDirPath, folder);
  }
}

/**
 * @name 获取Game文件夹路径
 * @returns Game文件夹路径
 */
async function getGameFolder() {
  return new Promise<string>(async (resolve, reject) => {
    const gameFolder = await systemConfig.getConfig("gameFolder");
    if (gameFolder) {
      resolve(gameFolder);
    } else {
      const success = await systemConfig.chooseGameFolder();
      if (success) {
        resolve(await systemConfig.getConfig("gameFolder"));
      } else {
        reject("无法设置有效的Game文件夹路径");
      }
    }
  });
}

/**
 * @name 生成游戏文件夹名称
 * @description 生成唯一的游戏文件夹名称
 * @returns 游戏文件夹名称
 */
function genFolderName() {
  const timestamp = dayjs().valueOf();
  return `UT${timestamp}`;
}

/**
 * @name 添加游戏
 * @description 添加游戏到Game文件夹
 * @returns 是否添加成功
 */
export async function addGames(folders?: string[]) {
  const gameFolder = await getGameFolder();
  const selectedFolders = await (() => {
    if (folders) {
      return folders;
    }
    return open({
      title: "选择游戏文件夹",
      directory: true,
      multiple: true,
    });
  })();
  const resultAndPromise: Array<{
    folderPath: string;
    promise: Promise<void>;
  }> = [];
  if (selectedFolders) {
    try {
      // 读取添加游戏方式（标记模式下不复制源游戏，仅记录路径）
      const addGameMode = (await systemConfig.getConfig("addGameMode")) ?? "copy";
      // 处理用户选择的游戏文件夹
      for (const selectedFolder of selectedFolders) {
        let folderPath = "";
        let promise: Promise<void>;
        try {
          const exists = await readDir(selectedFolder);
          // 检查是否为标准结构
          if (isStandardDir(exists)) {
            const name = selectedFolder.split(/[\\/]/).pop();
            folderPath = await join(gameFolder, name!);
            promise = copyGameToStandardDir(selectedFolder, gameFolder, addGameMode);
            console.log(`已${addGameMode === "link" ? "标记" : "复制"}游戏目录: ${selectedFolder} (模式: ${addGameMode})`);
          } else {
            // 创建新的游戏目录
            folderPath = await join(gameFolder, genFolderName());
            promise = createStandardDir(folderPath, {
              importGamePath: selectedFolder,
              addMode: addGameMode,
              origin: {
                name: selectedFolder.split(/[\\/]/).pop(),
                originName: selectedFolder.split(/[\\/]/).pop(),
              },
            });
            console.log(`已创建游戏目录: ${folderPath} (模式: ${addGameMode})`);
            console.log(exists);
          }
          resultAndPromise.push({ folderPath, promise });
        } catch (error) {
          console.error(`读取文件夹 ${selectedFolder} 失败:`, error);
        }
      }

      return resultAndPromise;
    } catch (error) {
      console.error("添加游戏失败:", error);
      return false;
    }
  }
  return false;
}

export async function existExe(entry: DirEntry[]) {
  return entry.some(
    (entryItem) => entryItem.isFile && entryItem.name.endsWith(".exe"),
  );
}

// async function seekGameDirPath(path: string, dirs: DirEntry[]) {
//   // 遍历游戏文件夹，查找包含游戏目录
//   for (const dir of dirs) {
//     if (dir.isDirectory) {
//       const gameDirPath = await join(path, dir.name);
//       const exists = await readDir(gameDirPath);
//       if (isStandardDir(exists)) {
//         return gameDirPath;
//       }
//     }
//   }
//   return null;
// }

export default addGames;
