export function browserAddress(raw: string) {
  const value = raw.trim();
  if (!value || value.length > 8192 || /\s/.test(value)) return;
  const local = /^(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/?#]|$)/i.test(value);
  const prefix = local ? "http://" : "https://";
  const candidate =
    /^[a-z][a-z\d+.-]*:/i.test(value) &&
    !/^(?:localhost|[^/:]+\.[^/:]+):\d+(?:[/?#]|$)/i.test(value)
      ? value
      : prefix + value;
  try {
    const url = new URL(candidate);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password
    )
      return;
    return url;
  } catch {
    return;
  }
}

// 最近站点只存来源，不记查询参数、路径或登录回调。
export function browserSites(saved: readonly unknown[], limit = 10) {
  return [
    ...new Set(
      saved.flatMap((value) => {
        if (typeof value !== "string") return [];
        const url = browserAddress(value);
        return url?.origin === value ? [value] : [];
      }),
    ),
  ].slice(0, limit);
}

// WebView2 使用客户区物理像素；向内取整，避免覆盖边缘缩放手柄。
export function browserRect(
  box: Pick<DOMRect, "left" | "top" | "right" | "bottom">,
  width: number,
  height: number,
  scale: number,
  top = 0,
) {
  const x = Math.ceil(Math.max(0, box.left) * scale);
  const y = Math.ceil(Math.max(0, top, box.top) * scale);
  const w = Math.floor(Math.min(width, box.right) * scale) - x;
  const h = Math.floor(Math.min(height, box.bottom) * scale) - y;
  if (w > 0 && h > 0) return [x, y, w, h];
}
