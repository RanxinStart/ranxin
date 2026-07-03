/**
 * 图片上传前压缩转换为 WebP 格式
 */

/**
 * 将图片文件转换为 WebP 格式
 * @param file 原始图片文件
 * @param quality 压缩质量，默认 0.85
 * @returns 转换后的 WebP Blob 和新文件名
 */
export async function convertToWebP(
  file: File,
  quality = 0.85,
): Promise<{ blob: Blob; filename: string }> {
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bitmap, 0, 0)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('toBlob 返回 null'))),
      'image/webp',
      quality,
    )
  })

  // 替换扩展名为 .webp
  const baseName = file.name.replace(/\.[^.]+$/, '')
  return { blob, filename: `${baseName}.webp` }
}
