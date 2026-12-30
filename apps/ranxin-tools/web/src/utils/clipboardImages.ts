const imageType = (mime: string) => /^image\/[\w.+-]+$/i.test(mime);

export function clipboardEventImages(event: ClipboardEvent): File[] {
  const data = event.clipboardData;
  if (!data) return [];
  const items = Array.from(data.items)
    .filter((item) => item.kind === "file")
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null && imageType(file.type));
  return items.length ? items : Array.from(data.files).filter((file) => imageType(file.type));
}

/** 仅应由用户点击触发，不读取文本或 HTML。 */
export async function readClipboardImages(
  clipboard: Pick<Clipboard, "read"> | undefined = globalThis.navigator?.clipboard,
): Promise<File[]> {
  if (!clipboard?.read) throw new Error("当前浏览器不支持直接读取，请选中此按钮后按 Ctrl+V。");
  const files: File[] = [];
  const time = Date.now();
  for (const item of await clipboard.read()) {
    const mime = item.types.includes("image/png") ? "image/png" : item.types.find(imageType);
    if (!mime) continue;
    const blob = await item.getType(mime);
    const subtype = mime.slice(6);
    const extension = subtype === "svg+xml" ? "svg" : subtype === "jpeg" ? "jpg" : subtype;
    files.push(
      new File([blob], `clipboard-${time}-${files.length + 1}.${extension}`, { type: mime }),
    );
  }
  return files;
}
