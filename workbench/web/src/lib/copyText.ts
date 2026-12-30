// 优先使用前台用户手势的 copy 事件，不读剪贴板、不改变焦点或现有选区。
export async function copyText(text: string, isCurrent = () => true): Promise<boolean> {
  if (!text || !isCurrent()) return false;
  let handled = false;
  function onCopy(event: ClipboardEvent) {
    if (!event.clipboardData || !isCurrent()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    event.clipboardData.setData("text/plain", text);
    handled = true;
  }
  document.addEventListener("copy", onCopy, true);
  try {
    if (document.execCommand("copy") && handled) return true;
  } catch {
    // 未实现前台复制命令的 WebView 可使用标准写入接口；不查询或申请读权限。
  } finally {
    document.removeEventListener("copy", onCopy, true);
  }
  if (!isCurrent()) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
