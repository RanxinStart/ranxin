import { expect, test } from "bun:test";
import { copyText } from "../src/lib/copyText";

// 不读写真实系统剪贴板。检查点击路径、失败回退、监听器善后与过时操作。
test("foreground copy writes only the requested text and needs no clipboard permission", async () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, "document");
  const nav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  let copied = "";
  let command = true;
  const doc = Object.assign(new EventTarget(), {
    execCommand: () => {
      if (!command) return false;
      const event = Object.assign(new Event("copy", { cancelable: true }), {
        clipboardData: {
          setData: (type: string, value: string) => {
            expect(type).toBe("text/plain");
            copied = value;
          },
        },
      });
      doc.dispatchEvent(event);
      return true;
    },
  });
  const writes: string[] = [];
  Object.defineProperty(globalThis, "document", { configurable: true, value: doc });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        writeText: async (v: string) => {
          writes.push(v);
          if (v === "拒绝") throw Error("denied");
        },
      },
    },
  });
  try {
    expect(await copyText("确认复制")).toBe(true);
    expect(copied).toBe("确认复制");
    expect(writes).toEqual([]);
    copied = "";
    doc.execCommand();
    expect(copied).toBe("");
    command = false;
    expect(await copyText("回退")).toBe(true);
    expect(await copyText("拒绝")).toBe(false);
    expect(await copyText("过时", () => false)).toBe(false);
    expect(writes).toEqual(["回退", "拒绝"]);
  } finally {
    if (prior) Object.defineProperty(globalThis, "document", prior);
    else Reflect.deleteProperty(globalThis, "document");
    if (nav) Object.defineProperty(globalThis, "navigator", nav);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
});
