export function createDefaultSystemConfig() {
  return {
    // 游戏文件夹路径
    gameFolder: "",
    // Cheat Engine 可执行文件路径
    ceProgram: "",
    // 添加游戏方式：copy=拷贝模式（复制源游戏到库内），link=标记模式（仅记录源路径，不复制）
    addGameMode: "copy" as "copy" | "link",
    // 隐私模式：开启后所有游戏图片改为返回占位图，不读取原图
    privacyMode: false,
  };
}

// 数据类型
export type SystemConfigModel = ReturnType<typeof createDefaultSystemConfig>;
