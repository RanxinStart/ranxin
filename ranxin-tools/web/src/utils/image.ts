/**
 * 图片上传前压缩转换为 WebP 格式
 */

/**
 * 将图片文件转换为 WebP 格式
 * @param file 原始图片文件
 * @param quality 压缩质量，默认 0.85
 * @returns 转换后的 WebP Blob、新文件名和内容 hash
 */
export async function convertToWebP(
  file: File,
  quality = 0.85,
): Promise<{ blob: Blob; filename: string; hash: string }> {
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

  // 计算 SHA-256 hash（基于 WebP blob 内容，跨浏览器一致）
  const hash = await computeSHA256(blob)

  // 替换扩展名为 .webp
  const baseName = file.name.replace(/\.[^.]+$/, '')
  return { blob, filename: `${baseName}.webp`, hash }
}

/**
 * 计算 Blob 内容的 SHA-256 hash（十六进制字符串）
 */
export async function computeSHA256(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}
