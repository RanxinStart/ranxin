export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 继续走选区复制回退。
    }
  }
  if (typeof document === "undefined") return false;
  const area = window.document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.insetInlineStart = "-9999px";
  area.style.opacity = "0";
  window.document.body.appendChild(area);
  try {
    area.focus();
    area.select();
    return window.document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
  }
}
