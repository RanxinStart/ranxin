import { ref } from "vue";
import { useToast } from "./useToast";

/**
 * DOM 元素截图导出（浏览器原生 API，无三方依赖）
 *
 * 原理：SVG <foreignObject> + canvas
 *   1. 克隆目标 DOM，递归内联所有计算样式，彻底清除 backdrop-filter / filter
 *   2. 包装到 SVG <foreignObject>，序列化为 SVG data URL（不用 Blob URL，避免 canvas 污染）
 *   3. 加载到 Image，绘制到 canvas（2x 高清）
 *   4. canvas.toBlob 导出 PNG 下载
 *
 * 关键：必须用 data URL 而非 Blob URL，否则部分浏览器会触发
 *      SecurityError: Tainted canvases may not be exported
 */
export function useElementScreenshot() {
  const isExporting = ref(false);
  const toast = useToast();

  async function captureElements(
    els: HTMLElement[],
    opts: { filename?: string; copyToClipboard?: boolean } = {},
  ): Promise<void> {
    const { filename = "screenshot.png", copyToClipboard = false } = opts;
    if (isExporting.value || els.length === 0) return;
    isExporting.value = true;

    try {
      // 剪贴板模式需要先校验 Clipboard API 可用性
      if (copyToClipboard && !navigator.clipboard?.write) {
        toast.error("当前浏览器不支持剪贴板写入，请改用下载");
        return;
      }

      // 1. 克隆每个元素并内联样式
      const clones: HTMLElement[] = [];
      let totalH = 0;
      let maxW = 0;
      for (const el of els) {
        const rect = el.getBoundingClientRect();
        // 用 scrollWidth 取真实内容宽度，避免 overflow-auto 裁剪表格右侧
        const w = Math.ceil(Math.max(rect.width, el.scrollWidth));
        const h = Math.ceil(Math.max(rect.height, el.scrollHeight));
        if (w === 0 || h === 0) continue;
        const clone = el.cloneNode(true) as HTMLElement;
        inlineAllStyles(el, clone);
        // 顶层克隆：强制可见并进入正常文档流
        // 处理源元素被 opacity:0 / position:absolute / pointer-events:none / -z-10 等方式隐藏的情况
        // （inlineAllStyles 会把这些样式也复制到 clone，导致截图里看不见或布局错乱）
        clone.style.position = "static";
        clone.style.opacity = "1";
        clone.style.zIndex = "auto";
        clone.style.pointerEvents = "auto";
        clone.style.visibility = "visible";
        clone.style.left = "auto";
        clone.style.top = "auto";
        clone.style.right = "auto";
        clone.style.bottom = "auto";
        clone.style.margin = "0 0 24px 0";
        clone.style.width = `${w}px`;
        clones.push(clone);
        totalH += h + 24;
        if (w > maxW) maxW = w;
      }
      if (clones.length === 0) {
        toast.error("元素尺寸为 0，无法截图");
        return;
      }

      // 2. 包装一层 div：设置背景、padding、字体
      //    wrapper 总宽度 = maxW + padding*2，确保 clone（宽 maxW）不会被 padding 挤出
      const wrapper = document.createElement("div");
      wrapper.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
      const isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const bg = isDark ? "#0b1020" : "#ffffff";
      const fg = isDark ? "#f3f4f6" : "#111827";
      const padding = 32;
      const totalW = maxW + padding * 2;
      wrapper.style.cssText = `width:${totalW}px;padding:${padding}px;background:${bg};box-sizing:border-box;color:${fg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;font-size:14px;`;
      for (const c of clones) wrapper.appendChild(c);

      const totalHeight = totalH + padding * 2;

      // 3. 序列化为 SVG foreignObject（用 data URL，避免 Blob URL 跨域污染 canvas）
      const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalHeight}"><foreignObject x="0" y="0" width="100%" height="100%">${new XMLSerializer().serializeToString(wrapper)}</foreignObject></svg>`;

      const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;

      // 4. 加载到 Image
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("SVG 加载失败"));
        img.src = svgDataUrl;
      });

      // 5. 绘制到 canvas（2x 高清）
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = totalW * scale;
      canvas.height = totalHeight * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas 2d context 不可用");
      ctx.scale(scale, scale);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, totalW, totalHeight);
      ctx.drawImage(img, 0, 0);

      // 6. 导出
      if (copyToClipboard) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/png"),
        );
        if (!blob) throw new Error("canvas toBlob 失败");
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success("截图已复制到剪贴板");
      } else {
        await new Promise<void>((resolve) => {
          canvas.toBlob((blob) => {
            if (blob) {
              const link = document.createElement("a");
              link.href = URL.createObjectURL(blob);
              link.download = filename;
              link.click();
              URL.revokeObjectURL(link.href);
            }
            resolve();
          }, "image/png");
        });
        toast.success("截图已下载");
      }
    } catch (e) {
      console.error("[截图导出失败]", e);
      const msg = e instanceof Error ? e.message : "未知错误";
      if (msg.includes("denied") || msg.includes("not allowed")) {
        toast.error("剪贴板权限被拒绝，请改用下载");
      } else {
        toast.error("截图导出失败");
      }
    } finally {
      isExporting.value = false;
    }
  }

  return { isExporting, captureElements };
}

/** 递归把源元素的计算样式内联到目标元素，同时清除所有可能污染 canvas 的样式 */
function inlineAllStyles(src: HTMLElement, dst: HTMLElement) {
  const computed = window.getComputedStyle(src);
  for (let i = 0; i < computed.length; i++) {
    const prop = computed[i];
    const value = computed.getPropertyValue(prop);
    if (value) dst.style.setProperty(prop, value);
  }

  // 清除所有可能污染 canvas 的样式（SVG foreignObject 不支持，且会触发跨域）
  dst.style.backdropFilter = "none";
  dst.style.setProperty("-webkit-backdrop-filter", "none");
  // filter 可能引用外部滤镜资源，清除
  if (dst.style.filter && dst.style.filter !== "none") {
    dst.style.filter = "none";
  }
  // 移除 box-shadow（SVG 渲染不一致）
  dst.style.boxShadow = "none";
  // 移除 transform（避免布局错位）
  dst.style.transform = "none";
  // 强制 overflow: visible，避免 overflow-auto/hidden 裁剪表格右侧内容
  dst.style.overflow = "visible";
  dst.style.overflowX = "visible";
  dst.style.overflowY = "visible";
  // flex 子项不收缩，避免 SVG 渲染时 flex 容器宽度计算偏差导致标题行的"共 X 轮"被挤到下一行
  dst.style.flexShrink = "0";
  // flex 容器不换行
  if (dst.style.display === "flex" || dst.style.display === "inline-flex") {
    dst.style.flexWrap = "nowrap";
  }

  // 所有元素强制不换行：SVG foreignObject 渲染时 flex 子项内的 inline 文字
  // （如"共 X 轮"在 <span> 里）会因宽度被压缩而换行，页面正常但截图异常
  dst.style.whiteSpace = "nowrap";

  // 递归子元素
  const srcChildren = Array.from(src.children) as HTMLElement[];
  const dstChildren = Array.from(dst.children) as HTMLElement[];
  for (let i = 0; i < srcChildren.length; i++) {
    if (dstChildren[i]) inlineAllStyles(srcChildren[i], dstChildren[i]);
  }
}
