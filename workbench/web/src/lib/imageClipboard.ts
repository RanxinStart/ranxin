export type ImageClipboardFeedback = { message: string; failed: boolean };

// 复制已经解码的原始像素，不受查看器的缩放、遮挡和比较分割线影响。
export async function copyImagePixels(
  image: HTMLImageElement | undefined,
): Promise<ImageClipboardFeedback> {
  if (!image?.isConnected || !image.naturalWidth || !image.naturalHeight)
    return { message: "图片尚未加载完成", failed: true };
  if (!navigator.clipboard?.write || typeof ClipboardItem !== "function")
    return { message: "当前环境不支持复制图片", failed: true };

  const { naturalWidth: width, naturalHeight: height } = image;
  if (width * height > 64 * 1024 * 1024 || Math.max(width, height) > 16384)
    return { message: "图片过大，无法复制", failed: true };

  let canvas: HTMLCanvasElement | undefined;
  try {
    canvas = document.createElement("canvas");
    const surface = canvas;
    surface.width = width;
    surface.height = height;
    const context = surface.getContext("2d");
    if (!context) throw Error("无法读取图片像素");
    context.drawImage(image, 0, 0);

    // 保留点击授权：不要等 PNG 编码完成才调用 write。PNG 保留透明度。
    const png = new Promise<Blob>((resolve, reject) => {
      surface.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(Error("图片编码失败"));
      }, "image/png");
    }).finally(() => {
      surface.width = 0;
      surface.height = 0;
    });
    // 即使平台在读取 PNG 前就拒绝写入，也要处理编码拒绝。
    void png.catch(() => {});
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    return { message: "已复制图片", failed: false };
  } catch {
    return { message: "复制图片失败，请重试", failed: true };
  } finally {
    // 编码失败路径也释放画布；toBlob 在调用时已经获取位图快照。
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
