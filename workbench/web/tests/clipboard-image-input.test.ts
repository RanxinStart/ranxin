import { expect, test } from "bun:test";
import { clipboardEventImages, readClipboardImages } from "../src/lib/clipboardImageInput";

const png = new File(["png"], "image.png", { type: "image/png" });
const jpg = new File(["jpg"], "image.jpg", { type: "image/jpeg" });
const text = new File(["text"], "copy.txt", { type: "text/plain" });
const paste = (items: unknown[], files: File[] = []) =>
  ({ clipboardData: { items, files } }) as unknown as ClipboardEvent;

test("从文件项读取所有图片，不重复读取同一剪贴板文件列表", () => {
  const items = [png, text, jpg].map((file) => ({ kind: "file", getAsFile: () => file }));
  expect(clipboardEventImages(paste(items, [png, jpg]))).toEqual([png, jpg]);
});

test("兼容仅提供 file list 的浏览器，文本、网页或空内容不被识别为图片", () => {
  expect(clipboardEventImages(paste([{ kind: "string", type: "text/html" }], [text]))).toEqual([]);
  expect(clipboardEventImages(paste([], [png, text]))).toEqual([png]);
  expect(clipboardEventImages({ clipboardData: null } as ClipboardEvent)).toEqual([]);
});

test("主动导入优先保留原 PNG 字节，忽略文本，多个图片保留各自文件名与类型", async () => {
  const calls: string[] = [];
  const item = (types: string[]) =>
    ({
      types,
      getType: async (mime: string) => {
        calls.push(mime);
        return new Blob([mime], { type: mime });
      },
    }) as ClipboardItem;
  const files = await readClipboardImages({
    read: async () => [
      item(["text/plain"]),
      item(["image/jpeg", "image/png"]),
      item(["image/jpeg"]),
    ],
  });
  expect(calls).toEqual(["image/png", "image/jpeg"]);
  expect(files.map((file) => file.name.match(/-\d+\.\w+$/)?.[0])).toEqual(["-1.png", "-2.jpg"]);
  expect(await files[0]?.text()).toBe("image/png");
});

test("权限拒绝不中断页面，调用方可以提示使用按键", async () => {
  const notAllowed = new DOMException("blocked", "NotAllowedError");
  await expect(
    readClipboardImages({
      read: async () => {
        throw notAllowed;
      },
    }),
  ).rejects.toBe(notAllowed);
});
