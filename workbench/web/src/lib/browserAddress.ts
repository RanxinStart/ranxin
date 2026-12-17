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

type Edges = Pick<DOMRect, "left" | "top" | "right" | "bottom">;
type BrowserRect = [number, number, number, number];

// 子视图保持内窗内容的完整尺寸；移出客户区的部分由 Windows 隐藏，不改变网页排版。
export function browserRect(
  box: Edges,
  width: number,
  height: number,
  scale: number,
  top = 0,
): BrowserRect | undefined {
  if (box.right <= 0 || box.left >= width || box.bottom <= top || box.top >= height) return;
  const x = Math.ceil(box.left * scale);
  const y = Math.ceil(box.top * scale);
  const w = Math.floor((box.right - box.left) * scale);
  const h = Math.floor((box.bottom - box.top) * scale);
  if (w > 0 && h > 0) return [x, y, w, h];
}

// 只在实际交叠的浮层处让出绘制和命中区域，不能拿整个底部条带去截短网页。
export function browserMask([x, y, w, h]: BrowserRect, box: Edges, scale: number, radius: number) {
  const left = Math.floor(box.left * scale) - x;
  const top = Math.floor(box.top * scale) - y;
  const right = Math.ceil(box.right * scale) - x;
  const bottom = Math.ceil(box.bottom * scale) - y;
  if (left >= w || top >= h || right <= 0 || bottom <= 0) return [];
  return [[left, top, right, bottom, Math.max(0, Math.round(radius * scale))]];
}
