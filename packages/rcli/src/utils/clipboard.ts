import { execFileSync } from "node:child_process";

function transfer(input?: string) {
  const read = input === undefined;
  const powershell =
    "[Console]::InputEncoding=[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); " +
    (read
      ? "[Console]::Write((Get-Clipboard -Raw))"
      : "Set-Clipboard -Value ([Console]::In.ReadToEnd())");
  const commands =
    process.platform === "win32"
      ? [["powershell", "-NoProfile", "-NonInteractive", "-Command", powershell]]
      : process.platform === "darwin"
        ? [[read ? "pbpaste" : "pbcopy"]]
        : read
          ? [
              ["wl-paste", "--no-newline"],
              ["xclip", "-selection", "clipboard", "-o"],
              ["xsel", "--clipboard", "-o"],
            ]
          : [["wl-copy"], ["xclip", "-selection", "clipboard"], ["xsel", "--clipboard"]];
  for (const [program, ...args] of commands) {
    try {
      return execFileSync(program, args, {
        input,
        encoding: "utf8",
        stdio: "pipe",
        timeout: 10000,
        maxBuffer: 16 * 1024 * 1024,
      });
    } catch {
      // Try the next backend without printing clipboard contents or child process output.
    }
  }
  throw new Error("剪切板不可用，请检查系统剪切板工具与桌面会话");
}

export default {
  readSync: () => transfer(),
  writeSync: (text: string) => {
    transfer(text);
  },
};
