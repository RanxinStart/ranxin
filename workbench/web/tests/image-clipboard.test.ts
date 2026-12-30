import { expect, test } from "bun:test";
import { copyImagePixels } from "../src/lib/imageClipboard";

function image(width = 1200, height = 900) {
  return {
    isConnected: true,
    naturalWidth: width,
    naturalHeight: height,
    width: 200,
    height: 150,
  } as HTMLImageElement;
}

async function withClipboard(
  verify: (fixture: ReturnType<typeof clipboardFixture>) => Promise<void>,
  options: Parameters<typeof clipboardFixture>[0] = {},
) {
  const fixture = clipboardFixture(options);
  const overrides = {
    ClipboardItem: fixture.ClipboardItem,
    navigator: fixture.navigator,
    document: fixture.document,
  };
  const descriptors = Object.keys(overrides).map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
  );
  try {
    for (const [key, value] of Object.entries(overrides))
      Object.defineProperty(globalThis, key, { value, configurable: true });
    await verify(fixture);
  } finally {
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

function clipboardFixture({
  supported = true,
  deny = false,
  encode = true,
}: {
  supported?: boolean;
  deny?: boolean;
  encode?: boolean;
} = {}) {
  const events: string[] = [];
  const draws: { source: HTMLImageElement; width: number; height: number }[] = [];
  const writes: Blob[] = [];
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      drawImage(source: HTMLImageElement) {
        draws.push({ source, width: canvas.width, height: canvas.height });
      },
    }),
    toBlob(complete: (blob: Blob | null) => void, type: string) {
      setTimeout(() => {
        events.push("encoded");
        complete(encode ? new Blob(["test PNG"], { type }) : null);
      }, 0);
    },
  };
  class TestClipboardItem {
    constructor(readonly data: Record<string, Promise<Blob>>) {}
  }

  return {
    canvas,
    draws,
    writes,
    events,
    ClipboardItem: TestClipboardItem,
    document: { createElement: () => canvas },
    navigator: {
      clipboard: supported
        ? {
            async write(items: TestClipboardItem[]) {
              events.push("write");
              if (deny) throw Error("Denied");
              const png = await items[0]?.data["image/png"];
              if (png) writes.push(png);
            },
          }
        : undefined,
    },
  };
}

test("copies natural pixels, queues one PNG write before encoding and releases the canvas", async () => {
  await withClipboard(async ({ canvas, draws, writes, events }) => {
    const original = image();
    expect(await copyImagePixels(original)).toEqual({ message: "已复制图片", failed: false });
    expect(draws).toEqual([{ source: original, width: 1200, height: 900 }]);
    expect(events).toEqual(["write", "encoded"]);
    expect(writes.map((blob) => blob.type)).toEqual(["image/png"]);
    expect(canvas).toMatchObject({ width: 0, height: 0 });
  });
});

test("unloaded, detached and oversized images never write the clipboard", async () => {
  await withClipboard(async ({ draws, writes }) => {
    const detached = { ...image(), isConnected: false } as HTMLImageElement;
    for (const input of [undefined, image(0, 0), detached])
      expect(await copyImagePixels(input)).toMatchObject({
        message: "图片尚未加载完成",
        failed: true,
      });
    for (const input of [image(16385, 100), image(9000, 9000)])
      expect(await copyImagePixels(input)).toMatchObject({
        message: "图片过大，无法复制",
        failed: true,
      });
    expect(draws).toEqual([]);
    expect(writes).toEqual([]);
  });
});

test("unsupported clipboard is reported without decoding the image", async () => {
  await withClipboard(
    async ({ draws }) => {
      expect(await copyImagePixels(image())).toMatchObject({
        message: "当前环境不支持复制图片",
        failed: true,
      });
      expect(draws).toEqual([]);
    },
    { supported: false },
  );
});

test("a browser denial or a PNG encode error is reported rather than claiming success", async () => {
  for (const options of [{ deny: true }, { encode: false }, { deny: true, encode: false }]) {
    await withClipboard(async ({ writes, canvas }) => {
      expect(await copyImagePixels(image())).toEqual({
        message: "复制图片失败，请重试",
        failed: true,
      });
      expect(writes).toEqual([]);
      expect(canvas).toMatchObject({ width: 0, height: 0 });
    }, options);
  }
});
