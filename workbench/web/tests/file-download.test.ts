import { expect, test } from "bun:test";
import { downloadFile } from "../src/lib/fileDownload";

async function withWindow<T>(value: object, fn: () => Promise<T>) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  try {
    Object.defineProperty(globalThis, "window", { value, configurable: true });
    return await fn();
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
}

test("asks where to save first, then preserves the original blob and filename", async () => {
  const order: string[] = [];
  const raw = new Blob([new Uint8Array([1, 0, 255, 43])], { type: "image/webp" });
  const picker = {
    async showSaveFilePicker({ suggestedName }: { suggestedName: string }) {
      expect(this).toBe(picker);
      expect(suggestedName).toBe("原图 测试.webp");
      order.push("pick");
      return {
        async createWritable() {
          return {
            async write(blob: Blob) {
              expect(blob).toBe(raw);
              expect(new Uint8Array(await blob.arrayBuffer())).toEqual(
                new Uint8Array([1, 0, 255, 43]),
              );
              order.push("write");
            },
            async close() {
              order.push("close");
            },
          };
        },
      };
    },
  };
  const loading = () => {
    order.push("read");
    return Promise.resolve(raw);
  };
  expect(await withWindow(picker, () => downloadFile("原图 测试.webp", loading))).toBe("saved");
  expect(order).toEqual(["pick", "read", "write", "close"]);
});

test("user cancellation neither loads the source nor performs a browser download", async () => {
  const picker = {
    async showSaveFilePicker() {
      throw new DOMException("cancelled", "AbortError");
    },
  };
  const unexpected = async () => {
    throw Error("should not read");
  };
  expect(await withWindow(picker, () => downloadFile("no.png", unexpected))).toBe("cancelled");
});

test("a failed write is aborted and never reported as saved", async () => {
  let aborted = false;
  let closed = false;
  const picker = {
    async showSaveFilePicker({ suggestedName }: { suggestedName: string }) {
      expect(suggestedName).toBe("_CON.csv");
      return {
        async createWritable() {
          return {
            async write() {
              throw Error("write failed");
            },
            async abort() {
              aborted = true;
            },
            async close() {
              closed = true;
            },
          };
        },
      };
    },
  };
  await expect(
    withWindow(picker, () => downloadFile("CON.csv", new Blob(["标记"]))),
  ).rejects.toThrow("write failed");
  expect(aborted).toBe(true);
  expect(closed).toBe(false);
});
