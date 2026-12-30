type SaveFilePicker = (options: { suggestedName: string }) => Promise<FileSystemFileHandle>;
type DownloadResult = "saved" | "requested" | "cancelled";

export const downloadMessage: Record<DownloadResult, string> = {
  saved: "已保存文件",
  requested: "已交给浏览器下载",
  cancelled: "已取消保存",
};

function safeName(filename: string) {
  // 保留原文件名和扩展名，只处理不能作为本机文件名的字符。
  const name = filename
    .replace(/[/\\:*?"<>|]/g, "_")
    .replace(/ +$/u, "")
    .replace(/\.+$/u, "");
  return /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
    ? "_" + name
    : name || "download";
}

/** 仅保存调用方提供的原始数据，不接收磁盘路径，也不在后台落盘。 */
export async function downloadFile(
  filename: string,
  data: Blob | (() => Promise<Blob>),
): Promise<DownloadResult> {
  const suggestedName = safeName(filename);
  const picker = (window as Window & { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;
  const read = () => (typeof data === "function" ? data() : data);
  let handle: FileSystemFileHandle | undefined;
  if (picker) {
    try {
      // 必须在按钮的用户手势中打开选择器，不能在这里之前等待 fetch。
      handle = await picker.call(window, { suggestedName });
    } catch (error) {
      if (!(error instanceof DOMException)) throw error;
      if (error.name === "AbortError") return "cancelled";
      if (error.name !== "NotSupportedError") throw error;
    }
  }
  if (handle) {
    const bytes = await read();
    const stream = await handle.createWritable();
    try {
      await stream.write(bytes);
      await stream.close();
    } catch (error) {
      await stream.abort().catch(() => {});
      throw error;
    }
    return "saved";
  }

  // 浏览器不提供选择器时使用本页 Blob 下载，不导航到文件路由。
  const bytes = typeof data === "function" ? await data() : data;
  const url = URL.createObjectURL(bytes);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = suggestedName;
  anchor.hidden = true;
  document.body.append(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    // 浏览器异步接受下载请求，不能点击后立即撤销地址。
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  return "requested";
}
