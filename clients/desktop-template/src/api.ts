import { invoke, isTauri } from "@tauri-apps/api/core";
import type { RuntimeInfoDto } from "@/types/runtime";

export function isDesktop() {
  return isTauri();
}

export async function readRuntimeInfo(): Promise<RuntimeInfoDto> {
  if (!isDesktop()) throw new Error("桌面功能需要在客户端中使用");
  const data = await invoke<unknown>("runtime_info");
  if (
    !data ||
    typeof data !== "object" ||
    !("version" in data) ||
    typeof data.version !== "string" ||
    !("platform" in data) ||
    typeof data.platform !== "string" ||
    !("architecture" in data) ||
    typeof data.architecture !== "string"
  ) {
    throw new Error("客户端返回的运行信息格式不正确");
  }
  return { version: data.version, platform: data.platform, architecture: data.architecture };
}
