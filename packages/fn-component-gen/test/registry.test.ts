import { expect, test, describe, beforeEach, spyOn } from "bun:test";
import { ref } from "vue";
import {
  DEFAULT_VIEW_ID,
  addPopupComponent,
  forEachPopup,
  getPopupComponent,
  getPopupMap,
  isViewRegistered,
  onChangePopupComponent,
  registerView,
  removePopupComponent,
  settleViewPopups,
  unregisterView,
  type PopupEntry,
} from "../src/utils/popupComponent";

function entry(tag: string): PopupEntry {
  let settled = false;
  return {
    visible: ref(false),
    confirm: () => { settled = true; },
    close: () => { settled = true; },
    mountComponent: { name: tag, setup: () => null },
  };
}

describe("view registry", () => {
  beforeEach(() => {
    for (const id of ["default", "win-a", "win-b"]) {
      settleViewPopups(id, "reset");
      unregisterView(id);
    }
  });

  test("默认 id 常量与调用侧对齐", () => {
    expect(DEFAULT_VIEW_ID).toBe("default");
  });

  test("未注册的 viewId 查表为 false", () => {
    expect(isViewRegistered("win-a")).toBe(false);
  });

  test("注册后为 true，卸载后为 false", () => {
    registerView("win-a");
    expect(isViewRegistered("win-a")).toBe(true);
    unregisterView("win-a");
    expect(isViewRegistered("win-a")).toBe(false);
  });

  test("重复注册 warn 并返回 false", () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    registerView("win-a");
    expect(registerView("win-a")).toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  test("弹窗按 viewId 分组，互不串台", () => {
    registerView("win-a");
    registerView("win-b");
    const a = Symbol("a");
    const b = Symbol("b");
    addPopupComponent("win-a", a, entry("A"));
    addPopupComponent("win-b", b, entry("B"));
    expect(getPopupMap("win-a").size).toBe(1);
    expect(getPopupMap("win-b").size).toBe(1);
    expect(getPopupComponent(a)).toBeDefined();
    expect(getPopupComponent(b)).toBeDefined();
    expect(getPopupMap("win-a").has(b)).toBe(false);
  });

  test("订阅只收到自己 viewId 的变化，off 后不再收到", () => {
    registerView("win-a");
    registerView("win-b");
    const seen: string[] = [];
    const off = onChangePopupComponent((_map, id) => seen.push(id), "win-a");
    addPopupComponent("win-a", Symbol("a"), entry("A"));
    addPopupComponent("win-b", Symbol("b"), entry("B"));
    expect(seen).toEqual(["win-a"]);
    off();
    addPopupComponent("win-a", Symbol("a2"), entry("A2"));
    expect(seen).toEqual(["win-a"]);
  });

  test("卸载结算：close 被调用、弹窗清空、不影响其它容器", () => {
    registerView("win-a");
    registerView("win-b");
    let closed = 0;
    const a = Symbol("a");
    const b = Symbol("b");
    const ea = entry("A");
    ea.close = () => { closed += 1; };
    addPopupComponent("win-a", a, ea);
    addPopupComponent("win-b", b, entry("B"));
    settleViewPopups("win-a", "view-unmounted");
    expect(closed).toBe(1);
    expect(getPopupMap("win-a").size).toBe(0);
    expect(getPopupMap("win-b").size).toBe(1);
  });

  test("移除弹窗通知订阅者", () => {
    registerView("win-a");
    const k = Symbol("k");
    const seen: number[] = [];
    onChangePopupComponent((map) => seen.push(map.size), "win-a");
    addPopupComponent("win-a", k, entry("K"));
    removePopupComponent("win-a", k);
    expect(seen).toEqual([1, 0]);
  });

  test("forEachPopup 遍历所有容器", () => {
    registerView("win-a");
    registerView("win-b");
    addPopupComponent("win-a", Symbol("a"), entry("A"));
    addPopupComponent("win-b", Symbol("b"), entry("B"));
    let count = 0;
    forEachPopup(() => { count += 1; });
    expect(count).toBe(2);
  });
});
