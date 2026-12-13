import { execSync } from "child_process";
import os from "os";

/**
 * 不依赖外部库的剪切板操作工具
 * 通过调用系统命令实现跨平台的剪切板功能
 */
export const clipboard = {
  /**
   * 将文本写入剪切板
   * @param text 要写入的文本
   */
  writeSync(text: string): void {
    const platform = os.platform();

    try {
      if (platform === "win32") {
        // Windows 平台，使用 powershell 避免普通终端中的中文或特殊字符乱码
        execSync('powershell -NoProfile -command "$input | Set-Clipboard"', {
          input: text,
          encoding: "utf8",
        });
      } else if (platform === "darwin") {
        // macOS 平台
        execSync("pbcopy", { input: text, encoding: "utf8" });
      } else {
        // Linux 平台，依次尝试 wl-copy (Wayland), xclip, xsel
        try {
          execSync("wl-copy", { input: text, encoding: "utf8" });
        } catch {
          try {
            execSync("xclip -selection clipboard", {
              input: text,
              encoding: "utf8",
            });
          } catch {
            try {
              execSync("xsel --clipboard", { input: text, encoding: "utf8" });
            } catch (error) {
              throw new Error("Linux平台需要安装 wl-clipboard, xclip 或 xsel 命令");
            }
          }
        }
      }
    } catch (error) {
      console.error("写入剪切板失败:", error);
      throw error;
    }
  },

  /**
   * 从剪切板读取文本
   * @returns 剪切板中的文本
   */
  readSync(): string {
    const platform = os.platform();

    try {
      if (platform === "win32") {
        // Windows 平台
        return execSync("powershell -NoProfile Get-Clipboard", {
          encoding: "utf8",
        }).trim();
      } else if (platform === "darwin") {
        // macOS 平台
        return execSync("pbpaste", { encoding: "utf8" }).trim();
      } else {
        // Linux 平台，依次尝试 wl-paste, xclip, xsel
        try {
          return execSync("wl-paste", { encoding: "utf8" }).trim();
        } catch {
          try {
            return execSync("xclip -selection clipboard -o", {
              encoding: "utf8",
            }).trim();
          } catch {
            try {
              return execSync("xsel --clipboard", { encoding: "utf8" }).trim();
            } catch (error) {
              throw new Error("Linux平台需要安装 wl-clipboard, xclip 或 xsel 命令");
            }
          }
        }
      }
    } catch (error) {
      console.error("读取剪切板失败:", error);
      throw error;
    }
  },
};

export default clipboard;
