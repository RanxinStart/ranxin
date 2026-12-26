import { describe, expect, test } from "bun:test";
import { isContextMenuKey } from "@/components/base/contextMenu";

function key(key: string, flags: Partial<Parameters<typeof isContextMenuKey>[0]> = {}) {
  return isContextMenuKey({
    key,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    isComposing: false,
    ...flags,
  });
}
describe("AppContextMenu keyboard shortcut", () => {
  test("recognizes the contextual key and Shift+F10", () => {
    expect(key("ContextMenu")).toBe(true);
    expect(key("F10", { shiftKey: true })).toBe(true);
  });
  test("keeps ordinary shortcuts and IME composition untouched", () => {
    expect(key("F10")).toBe(false);
    expect(key("F10", { shiftKey: true, ctrlKey: true })).toBe(false);
    expect(key("ContextMenu", { altKey: true })).toBe(false);
    expect(key("ContextMenu", { metaKey: true })).toBe(false);
    expect(key("ContextMenu", { isComposing: true })).toBe(false);
    expect(key("Enter")).toBe(false);
  });
});
