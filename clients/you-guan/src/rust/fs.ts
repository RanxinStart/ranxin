import { invoke } from "@tauri-apps/api/core";

export async function addPermission(path: string) {
  await invoke("fs_add_permission", { path });
}

export async function copyDir(src: string, dest: string) {
  await invoke("fs_copy_dir", { src, dest });
}

export async function imageToBase64(path: string): Promise<string> {
  return await invoke("fs_image_to_base64", { path });
}

export async function startProgram(
  path: string,
  args: string[] = [],
  pidFile?: string,
) {
  await invoke("fs_start_program", {
    path,
    args,
    pidFile: pidFile ?? null,
  });
}

/**
 * 以指定区域启动程序。
 *
 * 通过 spawn jp_launcher.exe（内部调用 LocaleEmulator 的 LeCreateProcess）
 * 让子进程在日文 locale 下运行，解决日文游戏在非日文系统下的乱码问题。
 * 仅 Windows 平台有效。
 *
 * @param path 启动程序的完整路径
 * @param args 命令行参数
 * @param localeId Windows 区域 ID（保留参数，实际固定为 0x0411 = 日语）
 */
export async function startProgramWithLocale(
  path: string,
  args: string[] = [],
  localeId: number = 0x0411,
): Promise<void> {
  await invoke("fs_start_program_with_locale", { path, args, localeId });
}

export async function openPath(path: string) {
  await invoke("open_path", { path });
}

export async function seekGameExeList(path: string): Promise<string[]> {
  return await invoke("seek_game_exe_list", { path });
}

export async function removeDir(path: string) {
  await invoke("fs_remove_dir", { path });
}

// 清空目录内容（保留目录本身）
export async function clearDir(path: string) {
  await invoke("fs_clear_dir", { path });
}

export async function removeFile(path: string) {
  await invoke("fs_remove_file", { path });
}

export async function checkWritable(path: string): Promise<boolean> {
  return await invoke("fs_check_writable", { path });
}

export async function getImageSnapshot(path: string): Promise<Uint8Array> {
  return await invoke("fs_get_image_snapshot", { path });
}
