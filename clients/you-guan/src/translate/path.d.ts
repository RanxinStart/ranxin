/**
 * @since 2.0.0
 */
declare enum BaseDirectory {
  /**
   * @see {@link audioDir} 了解更多信息。
   */
  Audio = 1,
  /**
   * @see {@link cacheDir} 了解更多信息。
   */
  Cache = 2,
  /**
   * @see {@link configDir} 了解更多信息。
   */
  Config = 3,
  /**
   * @see {@link dataDir} 了解更多信息。
   */
  Data = 4,
  /**
   * @see {@link localDataDir} 了解更多信息。
   */
  LocalData = 5,
  /**
   * @see {@link documentDir} 了解更多信息。
   */
  Document = 6,
  /**
   * @see {@link downloadDir} 了解更多信息。
   */
  Download = 7,
  /**
   * @see {@link pictureDir} 了解更多信息。
   */
  Picture = 8,
  /**
   * @see {@link publicDir} 了解更多信息。
   */
  Public = 9,
  /**
   * @see {@link videoDir} 了解更多信息。
   */
  Video = 10,
  /**
   * @see {@link resourceDir} 了解更多信息。
   */
  Resource = 11,
  /**
   * @see {@link tempDir} 了解更多信息。
   */
  Temp = 12,
  /**
   * @see {@link appConfigDir} 了解更多信息。
   */
  AppConfig = 13,
  /**
   * @see {@link appDataDir} 了解更多信息。
   */
  AppData = 14,
  /**
   * @see {@link appLocalDataDir} 了解更多信息。
   */
  AppLocalData = 15,
  /**
   * @see {@link appCacheDir} 了解更多信息。
   */
  AppCache = 16,
  /**
   * @see {@link appLogDir} 了解更多信息。
   */
  AppLog = 17,
  /**
   * @see {@link desktopDir} 了解更多信息。
   */
  Desktop = 18,
  /**
   * @see {@link executableDir} 了解更多信息。
   */
  Executable = 19,
  /**
   * @see {@link fontDir} 了解更多信息。
   */
  Font = 20,
  /**
   * @see {@link homeDir} 了解更多信息。
   */
  Home = 21,
  /**
   * @see {@link runtimeDir} 了解更多信息。
   */
  Runtime = 22,
  /**
   * @see {@link templateDir} 了解更多信息。
   */
  Template = 23,
}
/**
 * 返回应用配置文件的建议目录路径。
 * 解析为 `${configDir}/${bundleIdentifier}`，其中 `bundleIdentifier` 是在 `tauri.conf.json` 中配置的 [`identifier`](https://v2.tauri.app/reference/config/#identifier) 值。
 * @example
 * ```typescript
 * import { appConfigDir } from '@tauri-apps/api/path';
 * const appConfigDirPath = await appConfigDir();
 * ```
 *
 * @since 1.2.0
 */
declare function appConfigDir(): Promise<string>;
/**
 * 返回应用数据文件的建议目录路径。
 * 解析为 `${dataDir}/${bundleIdentifier}`，其中 `bundleIdentifier` 是在 `tauri.conf.json` 中配置的 [`identifier`](https://v2.tauri.app/reference/config/#identifier) 值。
 * @example
 * ```typescript
 * import { appDataDir } from '@tauri-apps/api/path';
 * const appDataDirPath = await appDataDir();
 * ```
 *
 * @since 1.2.0
 */
declare function appDataDir(): Promise<string>;
/**
 * 返回应用本地数据文件的建议目录路径。
 * 解析为 `${localDataDir}/${bundleIdentifier}`，其中 `bundleIdentifier` 是在 `tauri.conf.json` 中配置的 [`identifier`](https://v2.tauri.app/reference/config/#identifier) 值。
 * @example
 * ```typescript
 * import { appLocalDataDir } from '@tauri-apps/api/path';
 * const appLocalDataDirPath = await appLocalDataDir();
 * ```
 *
 * @since 1.2.0
 */
declare function appLocalDataDir(): Promise<string>;
/**
 * 返回应用缓存文件的建议目录路径。
 * 解析为 `${cacheDir}/${bundleIdentifier}`，其中 `bundleIdentifier` 是在 `tauri.conf.json` 中配置的 [`identifier`](https://v2.tauri.app/reference/config/#identifier) 值。
 * @example
 * ```typescript
 * import { appCacheDir } from '@tauri-apps/api/path';
 * const appCacheDirPath = await appCacheDir();
 * ```
 *
 * @since 1.2.0
 */
declare function appCacheDir(): Promise<string>;
/**
 * 返回用户的音频目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 [`xdg-user-dirs`](https://www.freedesktop.org/wiki/Software/xdg-user-dirs/) 的 `XDG_MUSIC_DIR`。
 * - **macOS:** 解析为 `$HOME/Music`。
 * - **Windows:** 解析为 `{FOLDERID_Music}`。
 * @example
 * ```typescript
 * import { audioDir } from '@tauri-apps/api/path';
 * const audioDirPath = await audioDir();
 * ```
 *
 * @since 1.0.0
 */
declare function audioDir(): Promise<string>;
/**
 * 返回用户的缓存目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 `$XDG_CACHE_HOME` 或 `$HOME/.cache`。
 * - **macOS:** 解析为 `$HOME/Library/Caches`。
 * - **Windows:** 解析为 `{FOLDERID_LocalAppData}`。
 * @example
 * ```typescript
 * import { cacheDir } from '@tauri-apps/api/path';
 * const cacheDirPath = await cacheDir();
 * ```
 *
 * @since 1.0.0
 */
declare function cacheDir(): Promise<string>;
/**
 * 返回用户的配置目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 `$XDG_CONFIG_HOME` 或 `$HOME/.config`。
 * - **macOS:** 解析为 `$HOME/Library/Application Support`。
 * - **Windows:** 解析为 `{FOLDERID_RoamingAppData}`。
 * @example
 * ```typescript
 * import { configDir } from '@tauri-apps/api/path';
 * const configDirPath = await configDir();
 * ```
 *
 * @since 1.0.0
 */
declare function configDir(): Promise<string>;
/**
 * 返回用户的数据目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 `$XDG_DATA_HOME` 或 `$HOME/.local/share`。
 * - **macOS:** 解析为 `$HOME/Library/Application Support`。
 * - **Windows:** 解析为 `{FOLDERID_RoamingAppData}`。
 * @example
 * ```typescript
 * import { dataDir } from '@tauri-apps/api/path';
 * const dataDirPath = await dataDir();
 * ```
 *
 * @since 1.0.0
 */
declare function dataDir(): Promise<string>;
/**
 * 返回用户的桌面目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 [`xdg-user-dirs`](https://www.freedesktop.org/wiki/Software/xdg-user-dirs/) 的 `XDG_DESKTOP_DIR`。
 * - **macOS:** 解析为 `$HOME/Desktop`。
 * - **Windows:** 解析为 `{FOLDERID_Desktop}`。
 * @example
 * ```typescript
 * import { desktopDir } from '@tauri-apps/api/path';
 * const desktopPath = await desktopDir();
 * ```
 *
 * @since 1.0.0
 */
declare function desktopDir(): Promise<string>;
/**
 * 返回用户的文档目录路径。
 * @example
 * ```typescript
 * import { documentDir } from '@tauri-apps/api/path';
 * const documentDirPath = await documentDir();
 * ```
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 [`xdg-user-dirs`](https://www.freedesktop.org/wiki/Software/xdg-user-dirs/) 的 `XDG_DOCUMENTS_DIR`。
 * - **macOS:** 解析为 `$HOME/Documents`。
 * - **Windows:** 解析为 `{FOLDERID_Documents}`。
 *
 * @since 1.0.0
 */
declare function documentDir(): Promise<string>;
/**
 * 返回用户的下载目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 [`xdg-user-dirs`](https://www.freedesktop.org/wiki/Software/xdg-user-dirs/) 的 `XDG_DOWNLOAD_DIR`。
 * - **macOS:** 解析为 `$HOME/Downloads`。
 * - **Windows:** 解析为 `{FOLDERID_Downloads}`。
 * @example
 * ```typescript
 * import { downloadDir } from '@tauri-apps/api/path';
 * const downloadDirPath = await downloadDir();
 * ```
 *
 * @since 1.0.0
 */
declare function downloadDir(): Promise<string>;
/**
 * 返回用户的可执行文件目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 `$XDG_BIN_HOME/../bin` 或 `$XDG_DATA_HOME/../bin` 或 `$HOME/.local/bin`。
 * - **macOS:** 不支持。
 * - **Windows:** 不支持。
 * @example
 * ```typescript
 * import { executableDir } from '@tauri-apps/api/path';
 * const executableDirPath = await executableDir();
 * ```
 *
 * @since 1.0.0
 */
declare function executableDir(): Promise<string>;
/**
 * 返回用户的字体目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 `$XDG_DATA_HOME/fonts` 或 `$HOME/.local/share/fonts`。
 * - **macOS:** 解析为 `$HOME/Library/Fonts`。
 * - **Windows:** 不支持。
 * @example
 * ```typescript
 * import { fontDir } from '@tauri-apps/api/path';
 * const fontDirPath = await fontDir();
 * ```
 *
 * @since 1.0.0
 */
declare function fontDir(): Promise<string>;
/**
 * 返回用户的主目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 `$HOME`。
 * - **macOS:** 解析为 `$HOME`。
 * - **Windows:** 解析为 `{FOLDERID_Profile}`。
 * @example
 * ```typescript
 * import { homeDir } from '@tauri-apps/api/path';
 * const homeDirPath = await homeDir();
 * ```
 *
 * @since 1.0.0
 */
declare function homeDir(): Promise<string>;
/**
 * 返回用户的本地数据目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 `$XDG_DATA_HOME` 或 `$HOME/.local/share`。
 * - **macOS:** 解析为 `$HOME/Library/Application Support`。
 * - **Windows:** 解析为 `{FOLDERID_LocalAppData}`。
 * @example
 * ```typescript
 * import { localDataDir } from '@tauri-apps/api/path';
 * const localDataDirPath = await localDataDir();
 * ```
 *
 * @since 1.0.0
 */
declare function localDataDir(): Promise<string>;
/**
 * 返回用户的图片目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 [`xdg-user-dirs`](https://www.freedesktop.org/wiki/Software/xdg-user-dirs/) 的 `XDG_PICTURES_DIR`。
 * - **macOS:** 解析为 `$HOME/Pictures`。
 * - **Windows:** 解析为 `{FOLDERID_Pictures}`。
 * @example
 * ```typescript
 * import { pictureDir } from '@tauri-apps/api/path';
 * const pictureDirPath = await pictureDir();
 * ```
 *
 * @since 1.0.0
 */
declare function pictureDir(): Promise<string>;
/**
 * 返回用户的公共目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 [`xdg-user-dirs`](https://www.freedesktop.org/wiki/Software/xdg-user-dirs/) 的 `XDG_PUBLICSHARE_DIR`。
 * - **macOS:** 解析为 `$HOME/Public`。
 * - **Windows:** 解析为 `{FOLDERID_Public}`。
 * @example
 * ```typescript
 * import { publicDir } from '@tauri-apps/api/path';
 * const publicDirPath = await publicDir();
 * ```
 *
 * @since 1.0.0
 */
declare function publicDir(): Promise<string>;
/**
 * 返回应用程序的资源目录路径。
 * 要解析资源路径，请参见 {@linkcode resolveResource}。
 *
 * ## 平台特定
 *
 * 虽然我们提供了此函数解析到的确切路径，
 * 但这不是一个契约，未来可能会发生变化
 *
 * - **Windows:** 解析为主可执行文件所在的目录。
 * - **Linux:** 在 AppImage 中运行时，`APPDIR` 变量将设置为
 *   应用程序的挂载位置，资源目录将是 `${APPDIR}/usr/lib/${exe_name}`。
 *   如果不在 AppImage 中运行，路径为 `/usr/lib/${exe_name}`。
 *   从 `src-tauri/target/(debug|release)/` 运行应用程序时，路径为 `${exe_dir}/../lib/${exe_name}`。
 * - **macOS:** 解析为 `${exe_dir}/../Resources`（在 .app 内部）。
 * - **iOS:** 解析为 `${exe_dir}/assets`。
 * - **Android:** 目前资源存储在 APK 的 assets 中，因此不是正常的文件系统路径，
 *   我们在此返回一个特殊的 URI 前缀 `asset://localhost/`，可与 [文件系统插件](https://tauri.app/plugin/file-system/) 一起使用，
 *
 * @example
 * ```typescript
 * import { resourceDir } from '@tauri-apps/api/path';
 * const resourceDirPath = await resourceDir();
 * ```
 *
 * @since 1.0.0
 */
declare function resourceDir(): Promise<string>;
/**
 * 解析资源文件的路径。
 * @example
 * ```typescript
 * import { resolveResource } from '@tauri-apps/api/path';
 * const resourcePath = await resolveResource('script.sh');
 * ```
 *
 * @param resourcePath 资源的路径。
 * 必须遵循 `tauri.conf.json > bundle > resources` 中定义的相同语法，即保留子文件夹和父目录组件 (`../`)。
 * @returns 资源的完整路径。
 *
 * @since 1.0.0
 */
declare function resolveResource(resourcePath: string): Promise<string>;
/**
 * 返回用户的运行时目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 `$XDG_RUNTIME_DIR`。
 * - **macOS:** 不支持。
 * - **Windows:** 不支持。
 * @example
 * ```typescript
 * import { runtimeDir } from '@tauri-apps/api/path';
 * const runtimeDirPath = await runtimeDir();
 * ```
 *
 * @since 1.0.0
 */
declare function runtimeDir(): Promise<string>;
/**
 * 返回用户的模板目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 [`xdg-user-dirs`](https://www.freedesktop.org/wiki/Software/xdg-user-dirs/) 的 `XDG_TEMPLATES_DIR`。
 * - **macOS:** 不支持。
 * - **Windows:** 解析为 `{FOLDERID_Templates}`。
 * @example
 * ```typescript
 * import { templateDir } from '@tauri-apps/api/path';
 * const templateDirPath = await templateDir();
 * ```
 *
 * @since 1.0.0
 */
declare function templateDir(): Promise<string>;
/**
 * 返回用户的视频目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 [`xdg-user-dirs`](https://www.freedesktop.org/wiki/Software/xdg-user-dirs/) 的 `XDG_VIDEOS_DIR`。
 * - **macOS:** 解析为 `$HOME/Movies`。
 * - **Windows:** 解析为 `{FOLDERID_Videos}`。
 * @example
 * ```typescript
 * import { videoDir } from '@tauri-apps/api/path';
 * const videoDirPath = await videoDir();
 * ```
 *
 * @since 1.0.0
 */
declare function videoDir(): Promise<string>;
/**
 * 返回应用日志文件的建议目录路径。
 *
 * #### 平台特定
 *
 * - **Linux:** 解析为 `${configDir}/${bundleIdentifier}/logs`。
 * - **macOS:** 解析为 `${homeDir}/Library/Logs/{bundleIdentifier}`
 * - **Windows:** 解析为 `${configDir}/${bundleIdentifier}/logs`。
 * @example
 * ```typescript
 * import { appLogDir } from '@tauri-apps/api/path';
 * const appLogDirPath = await appLogDir();
 * ```
 *
 * @since 1.2.0
 */
declare function appLogDir(): Promise<string>;
/**
 * 返回临时目录。
 * @example
 * ```typescript
 * import { tempDir } from '@tauri-apps/api/path';
 * const temp = await tempDir();
 * ```
 *
 * @since 2.0.0
 */
declare function tempDir(): Promise<string>;
/**
 * 返回特定于平台的路径段分隔符：
 * - Windows 上为 `\`
 * - POSIX 上为 `/`
 *
 * @since 2.0.0
 */
declare function sep(): string;
/**
 * 返回特定于平台的路径段分隔符：
 * - Windows 上为 `;`
 * - POSIX 上为 `:`
 *
 * @since 2.0.0
 */
declare function delimiter(): string;
/**
 * 将一系列 `paths` 或 `path` 段解析为绝对路径。
 * @example
 * ```typescript
 * import { resolve, appDataDir } from '@tauri-apps/api/path';
 * const appDataDirPath = await appDataDir();
 * const path = await resolve(appDataDirPath, '..', 'users', 'tauri', 'avatar.png');
 * ```
 *
 * @since 1.0.0
 */
declare function resolve(...paths: string[]): Promise<string>;
/**
 * 规范化给定的 `path`，解析 `'..'` 和 `'.'` 段并解析符号链接。
 * @example
 * ```typescript
 * import { normalize, appDataDir } from '@tauri-apps/api/path';
 * const appDataDirPath = await appDataDir();
 * const path = await normalize(`${appDataDirPath}/../users/tauri/avatar.png`);
 * ```
 *
 * @since 1.0.0
 */
declare function normalize(path: string): Promise<string>;
/**
 * 使用特定于平台的分隔符作为分隔符将所有给定的 `path` 段连接在一起，然后规范化生成的路径。
 * @example
 * ```typescript
 * import { join, appDataDir } from '@tauri-apps/api/path';
 * const appDataDirPath = await appDataDir();
 * const path = await join(appDataDirPath, 'users', 'tauri', 'avatar.png');
 * ```
 *
 * @since 1.0.0
 */
declare function join(...paths: string[]): Promise<string>;
/**
 * 返回给定 `path` 的父目录。尾部的目录分隔符被忽略。
 * @example
 * ```typescript
 * import { dirname } from '@tauri-apps/api/path';
 * const dir = await dirname('/path/to/somedir/');
 * assert(dir === '/path/to');
 * ```
 *
 * @since 1.0.0
 */
declare function dirname(path: string): Promise<string>;
/**
 * 返回 `path` 的扩展名。
 * @example
 * ```typescript
 * import { extname } from '@tauri-apps/api/path';
 * const ext = await extname('/path/to/file.html');
 * assert(ext === 'html');
 * ```
 *
 * @since 1.0.0
 */
declare function extname(path: string): Promise<string>;
/**
 * 返回 `path` 的最后一部分。尾部的目录分隔符被忽略。
 * @example
 * ```typescript
 * import { basename } from '@tauri-apps/api/path';
 * const base = await basename('path/to/app.conf');
 * assert(base === 'app.conf');
 * ```
 * @param ext 可选的文件扩展名，将从返回的路径中移除。
 *
 * @since 1.0.0
 */
declare function basename(path: string, ext?: string): Promise<string>;
/**
 * 返回路径是否为绝对路径。
 * @example
 * ```typescript
 * import { isAbsolute } from '@tauri-apps/api/path';
 * assert(await isAbsolute('/home/tauri'));
 * ```
 *
 * @since 1.0.0
 */
declare function isAbsolute(path: string): Promise<boolean>;
export {
  BaseDirectory,
  appConfigDir,
  appDataDir,
  appLocalDataDir,
  appCacheDir,
  appLogDir,
  audioDir,
  cacheDir,
  configDir,
  dataDir,
  desktopDir,
  documentDir,
  downloadDir,
  executableDir,
  fontDir,
  homeDir,
  localDataDir,
  pictureDir,
  publicDir,
  resourceDir,
  resolveResource,
  runtimeDir,
  templateDir,
  videoDir,
  sep,
  delimiter,
  resolve,
  normalize,
  join,
  dirname,
  extname,
  basename,
  isAbsolute,
  tempDir,
};
